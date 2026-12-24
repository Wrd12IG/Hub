/**
 * lib/marketing-plan/sanitize.ts
 *
 * Pulisce un piano o un risultato che arriva dalla rete prima di salvarlo: tiene solo i campi noti, numeri finiti,
 * testi non troppo lunghi. Pura.
 */
import { RESULT_FIELDS, type ActivityResult, type ActivityType, type ChannelId, type MarketingPlan } from './types';

const TYPES: ActivityType[] = ['mese', 'push', 'evento', 'presentazione', 'servizio', 'mezzo'];
const CH: ChannelId[] = ['meta', 'google', 'tiktok', 'linkedin'];

const str = (x: unknown, max = 300): string => (typeof x === 'string' ? x.slice(0, max) : '');
const n = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const nOrNull = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const day = (x: unknown): string | null => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const id = (x: unknown): string => str(x, 80).replace(/[^a-zA-Z0-9_-]/g, '');

export class PlanError extends Error {}

/** Solo foto dell'Hub o di Firebase Storage: niente indirizzi esterni a caso. */
export function imageUrl(x: unknown): string | null {
    if (typeof x !== 'string' || x.length > 1000) return null;
    if (/^\/piani-marketing\/[a-z0-9/_.-]+\.(webp|png|jpe?g)$/i.test(x) && !x.includes('..')) return x;
    if (x.startsWith('https://firebasestorage.googleapis.com/')) return x;
    return null;
}

export function sanitizePlan(raw: any): MarketingPlan {
    if (!raw || typeof raw !== 'object') throw new PlanError('Piano mancante');
    const year = Math.trunc(n(raw.year));
    if (year < 2020 || year > 2100) throw new PlanError('Anno del piano non valido');
    const companies = arr<any>(raw.companies).slice(0, 10).map((c) => ({ id: id(c.id), name: str(c.name, 120), revenue: n(c.revenue), pct: n(c.pct), profit: nOrNull(c.profit) })).filter((c) => c.id);
    if (companies.length === 0) throw new PlanError('Serve almeno un\'azienda');
    const plan: MarketingPlan = {
        year,
        title: str(raw.title, 200),
        companies,
        benchmarkPct: nOrNull(raw.benchmarkPct),
        eventsShare: n(raw.eventsShare),
        voci: arr<any>(raw.voci).slice(0, 20).map((v) => ({ id: id(v.id), label: str(v.label, 120), online: n(v.online), offline: n(v.offline) })).filter((v) => v.id),
        items: arr<any>(raw.items).slice(0, 200).map((i) => ({
            id: id(i.id), label: str(i.label, 120), voce: id(i.voce), category: str(i.category, 120),
            pct: nOrNull(i.pct), basePct: n(i.basePct), channelGroup: id(i.channelGroup),
            companies: arr<unknown>(i.companies).map(id).filter(Boolean).slice(0, 10),
            persona: arr<any>(i.persona).slice(0, 12).map((p) => ({ label: str(p.label, 80), text: str(p.text, 600) })),
            image: imageUrl(i.image),
        })).filter((i) => i.id),
        periods: arr<any>(raw.periods).slice(0, 40).map((p) => ({
            id: id(p.id), label: str(p.label, 60), kind: p.kind === 'push' ? 'push' as const : 'month' as const,
            month: Math.min(12, Math.max(1, Math.trunc(n(p.month)) || 1)), ...(p.kind === 'push' ? {} : { weight: n(p.weight) }),
        })).filter((p) => p.id),
        pushOnline: n(raw.pushOnline),
        pushOffline: n(raw.pushOffline),
        channelGroups: arr<any>(raw.channelGroups).slice(0, 20).map((g) => ({
            id: id(g.id), label: str(g.label, 120), shares: Object.fromEntries(CH.map((c) => [c, n(g.shares?.[c])])) as Record<ChannelId, number>,
        })).filter((g) => g.id),
        serviceTypes: arr<any>(raw.serviceTypes).slice(0, 20).map((s) => ({ id: id(s.id), label: str(s.label, 80), ...(s.rest ? { rest: true } : {}) })).filter((s) => s.id),
        serviceMix: {},
        presentationShare: n(raw.presentationShare),
        events: arr<any>(raw.events).slice(0, 100).map((e) => ({
            id: id(e.id), name: str(e.name, 200), from: day(e.from), to: day(e.to), company: id(e.company), quota: n(e.quota),
            definitivo: nOrNull(e.definitivo), dateStatus: str(e.dateStatus, 80), attendance: str(e.attendance, 80), source: str(e.source, 600),
        })).filter((e) => e.id),
        activities: arr<any>(raw.activities).slice(0, 3000).map((a) => ({
            id: id(a.id), itemId: id(a.itemId), period: a.period ? id(a.period) : null, from: day(a.from), to: day(a.to),
            type: TYPES.includes(a.type) ? a.type : 'mese', text: str(a.text, 400),
            serviceType: a.serviceType ? id(a.serviceType) : null, eventId: a.eventId ? id(a.eventId) : null,
            share: a.share === 'presentation' || a.share === 'rest' ? a.share : null,
            ...(a.medium ? { medium: id(a.medium) } : {}),
            ...(a.type === 'mezzo' ? { medium: a.medium ? id(a.medium) : null, pushPeriods: arr<unknown>(a.pushPeriods).map(id).filter(Boolean).slice(0, 12) } : {}),
        })).filter((a) => a.id && a.itemId),
        ...(raw.note ? { note: str(raw.note, 1000) } : {}),
    };
    const toVerify = arr<unknown>(raw.toVerify).map((t) => str(t, 300)).filter(Boolean).slice(0, 12);
    if (toVerify.length) plan.toVerify = toVerify;
    const sources = arr<any>(raw.sources).map((s) => ({ title: str(s?.title, 160), url: str(s?.url, 600) })).filter((s) => /^https?:\/\//.test(s.url)).slice(0, 30);
    if (sources.length) plan.sources = sources;
    const types = arr<any>(raw.campaignTypes).slice(0, 12).map((t) => ({ id: id(t.id), label: str(t.label, 80) })).filter((t) => t.id);
    if (types.length) {
        plan.campaignTypes = types;
        plan.campaignMix = Object.fromEntries(CH.map((c) => [c, Object.fromEntries(types.map((t) => [t.id, n(raw.campaignMix?.[c]?.[t.id])]))]));
    }
    const media = arr<any>(raw.offlineMedia).slice(0, 20).map((m) => ({ id: id(m.id), label: str(m.label, 80) })).filter((m) => m.id);
    const groups = arr<any>(raw.offlineGroups).slice(0, 20).map((g) => ({ id: id(g.id), label: str(g.label, 80), categories: arr<unknown>(g.categories).map((c) => str(c, 120)).filter(Boolean).slice(0, 20) })).filter((g) => g.id);
    if (media.length && groups.length) {
        plan.offlineMedia = media;
        plan.offlineGroups = groups;
        plan.offlineMix = Object.fromEntries(groups.map((g) => [g.id, Object.fromEntries(media.map((m) => [m.id, n(raw.offlineMix?.[g.id]?.[m.id])]))]));
        const order = arr<unknown>(raw.pushMediaOrder).map(id).filter((m) => media.some((x) => x.id === m));
        if (order.length) plan.pushMediaOrder = Array.from(new Set(order));
        if (raw.pushMediaShare && typeof raw.pushMediaShare === 'object') {
            plan.pushMediaShare = Object.fromEntries(groups.map((g) => [g.id, Object.fromEntries(media.map((m) => [m.id, n(raw.pushMediaShare?.[g.id]?.[m.id])]))]));
        }
    }
    for (let m = 1; m <= 12; m++) {
        const src = raw.serviceMix?.[String(m)] ?? {};
        plan.serviceMix[String(m)] = Object.fromEntries(plan.serviceTypes.filter((s) => !s.rest).map((s) => [s.id, n(src[s.id])]));
    }
    const ids = new Set<string>();
    for (const a of plan.activities) { if (ids.has(a.id)) throw new PlanError(`Attività ripetuta: ${a.id}`); ids.add(a.id); }
    if (raw.activityBudget && typeof raw.activityBudget === 'object') {
        const ab: Record<string, number> = {};
        for (const [k, v] of Object.entries(raw.activityBudget)) if (ids.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9) ab[k] = Math.round(v * 100) / 100;
        if (Object.keys(ab).length) plan.activityBudget = ab;
    }
    if (raw.fixedBudgets && typeof raw.fixedBudgets === 'object') {
        const fb: NonNullable<MarketingPlan['fixedBudgets']> = {};
        const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9;
        for (const [k, v] of Object.entries<any>(raw.fixedBudgets)) {
            if (!ids.has(k) || !v || typeof v !== 'object') continue;
            fb[k] = { online: ok(v.online) ? v.online : 0, offline: ok(v.offline) ? v.offline : 0, channels: Object.fromEntries(CH.filter((c) => ok(v.channels?.[c])).map((c) => [c, v.channels[c]])) };
        }
        if (Object.keys(fb).length) plan.fixedBudgets = fb;
    }
    if (raw.importedFrom) plan.importedFrom = str(raw.importedFrom, 200);
    if (plan.fixedBudgets && raw.fixedBase && typeof raw.fixedBase === 'object') {
        const b = raw.fixedBase;
        const map = (o: any) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 400).map(([k, v]) => [id(k) || k.slice(0, 80), n(v)]));
        const map2 = (o: any) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 200).map(([k, v]) => [k.slice(0, 80), map(v)]));
        plan.fixedBase = {
            eventsShare: n(b.eventsShare), events: map(b.events),
            voci: Object.fromEntries(Object.entries<any>(b.voci ?? {}).slice(0, 40).map(([k, v]) => [k.slice(0, 80), { online: n(v?.online), offline: n(v?.offline) }])),
            items: Object.fromEntries(Object.entries<any>(b.items ?? {}).slice(0, 400).map(([k, v]) => [k.slice(0, 80), { basePct: n(v?.basePct), off: n(v?.off) }])),
            weights: map(b.weights), pushOnline: n(b.pushOnline), pushOffline: n(b.pushOffline),
            channelGroups: map2(b.channelGroups), presentationShare: n(b.presentationShare),
            serviceMix: map2(b.serviceMix), offlineMix: map2(b.offlineMix),
            companies: Object.fromEntries(Object.entries<any>(b.companies ?? {}).slice(0, 20).map(([k, v]) => [k.slice(0, 80), { revenue: n(v?.revenue), pct: n(v?.pct) }])),
        };
    }
    return plan;
}

/** I valori di una riga dei risultati: numeri non negativi o null (per cancellare). */
export function sanitizeResult(raw: any): Partial<ActivityResult> {
    const out: Partial<ActivityResult> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const f of RESULT_FIELDS) {
        if (!(f in raw)) continue;
        const v = raw[f];
        if (v === null || v === '') out[f] = null;
        else if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9) out[f] = f === 'definitivo' ? Math.round(v * 100) / 100 : Math.round(v);
    }
    return out;
}
