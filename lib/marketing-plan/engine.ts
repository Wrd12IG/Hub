/**
 * lib/marketing-plan/engine.ts
 *
 * Il calcolo del piano marketing: dai parametri (lib/marketing-plan/types.ts) al budget di ogni attività, per canale e
 * per azienda. Riproduce le formule del foglio Excel da cui è nato il piano di Sarco 2027, così i numeri combaciano.
 * Puro: niente I/O, si prova con un test.
 *
 * Il percorso del budget:
 *  1. ogni azienda: fatturato × percentuale, arrotondato alle migliaia → budget totale;
 *  2. una quota va agli eventi sul territorio (offline); il resto alle voci (auto nuove, usato, service), online e offline;
 *  3. ogni voce si divide tra i suoi modelli (percentuale scritta a mano, o quella di partenza riproporzionata);
 *  4. il budget di un modello si divide tra i mesi (per peso) e i PUSH (una quota fissa, in parti uguali);
 *  5. il service del mese si divide per tipo (tagliando, gomme…); una presentazione prende una quota del mese;
 *  6. l'online di ogni attività si divide tra i canali secondo il gruppo del modello;
 *  7. ogni evento ha un budget (quota tra gli eventi della sua azienda) diviso tra le attività che lo usano.
 * Il budget di un mese senza attività per quel modello non finisce in nessuna riga: lo si mostra come «non assegnato».
 */
import { CHANNELS, type ActivityResult, type ChannelId, type MarketingPlan, type PlanActivity, type PlanItem } from './types';

export interface ItemBudget {
    pct: number;
    online: number;
    offline: number;
    total: number;
    /** Quota del totale per ogni azienda (id → euro). */
    companies: Record<string, number>;
}

export interface ActivityBudget {
    id: string;
    online: number;
    offline: number;
    total: number;
    channels: Record<ChannelId, number>;
    companies: Record<string, number>;
    /** Solo eventi: il budget definitivo che viene dall'evento, se è stato scritto. */
    definitivoFromEvent: number | null;
}

export interface PlanComputation {
    companyBudget: Record<string, number>;
    total: number;
    eventsTotal: number;
    eventsByCompany: Record<string, number>;
    voci: Record<string, { online: number; offline: number; total: number; companies: Record<string, number> }>;
    items: Record<string, ItemBudget>;
    /** Somma delle percentuali dei modelli per voce: deve fare 1. */
    pctSum: Record<string, number>;
    periodShare: Record<string, { online: number; offline: number }>;
    eventBudget: Record<string, number>;
    activities: Record<string, ActivityBudget>;
    /** Le quote dei PUSH per mezzo usate: ricalcolate (pushMediaOrder) o quelle scritte (pushMediaShare). */
    pushMediaShare: Record<string, Record<string, number>>;
    /** Modelli o eventi dove i preventivi scritti a mano superano il loro budget (euro in più). */
    overBudget: { kind: 'item' | 'event'; id: string; over: number }[];
}

const ZERO_CHANNELS = (): Record<ChannelId, number> => ({ meta: 0, google: 0, tiktok: 0, linkedin: 0 });

/** Come ROUND(x; -3) di Excel: alle migliaia, lo 0,5 si allontana da zero. */
export function roundThousands(x: number): number {
    return Math.sign(x) * Math.round(Math.abs(x) / 1000) * 1000;
}

const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/** Le percentuali usate per i modelli di una voce: quelle scritte a mano, il resto diviso secondo le quote di partenza. */
export function itemPercentages(items: PlanItem[]): Record<string, number> {
    const fixed = items.filter((i) => typeof i.pct === 'number');
    const rest = Math.max(0, 1 - fixed.reduce((s, i) => s + num(i.pct), 0));
    const baseSum = items.filter((i) => typeof i.pct !== 'number').reduce((s, i) => s + num(i.basePct), 0);
    const out: Record<string, number> = {};
    for (const i of items) out[i.id] = typeof i.pct === 'number' ? num(i.pct) : baseSum > 0 ? (rest * num(i.basePct)) / baseSum : 0;
    return out;
}

/** La quota del tipo di service nel mese: quella scritta, o per il tipo «resto» 1 meno le altre. */
export function serviceShare(plan: MarketingPlan, month: number, typeId: string): number {
    const mix = plan.serviceMix[String(month)] ?? {};
    const t = plan.serviceTypes.find((s) => s.id === typeId);
    if (t?.rest) return 1 - plan.serviceTypes.filter((s) => !s.rest).reduce((s, x) => s + num(mix[x.id]), 0);
    return num(mix[typeId]);
}

const sells = (item: PlanItem, companyId: string) => item.companies.length === 0 || item.companies.includes(companyId);

export function computePlan(plan: MarketingPlan): PlanComputation {
    // Piano caricato da Excel senza parametri ancora ricavati: li si ricava dalle righe del foglio
    if (plan.fixedBudgets && !plan.fixedBase) plan = deriveFixedParams(plan);
    const companyBudget: Record<string, number> = {};
    for (const c of plan.companies) companyBudget[c.id] = roundThousands(num(c.revenue) * num(c.pct));
    const total = Object.values(companyBudget).reduce((s, x) => s + x, 0);
    const ratio = (cid: string) => (total > 0 ? companyBudget[cid] / total : 0);
    const primary = plan.companies[0]?.id;
    const others = plan.companies.slice(1).map((c) => c.id);

    const eventsTotal = total * num(plan.eventsShare);
    const rest = total * (1 - num(plan.eventsShare));
    const eventsByCompany: Record<string, number> = {};
    for (const c of plan.companies) eventsByCompany[c.id] = eventsTotal * ratio(c.id);

    // Voci e modelli
    const voci: PlanComputation['voci'] = {};
    const items: Record<string, ItemBudget> = {};
    const pctSum: Record<string, number> = {};
    for (const v of plan.voci) {
        const online = rest * num(v.online);
        const offline = rest * num(v.offline);
        const vTotal = online + offline;
        const companies: Record<string, number> = {};
        for (const c of plan.companies) companies[c.id] = vTotal * ratio(c.id);
        voci[v.id] = { online, offline, total: vTotal, companies };

        const vItems = plan.items.filter((i) => i.voce === v.id);
        const pcts = itemPercentages(vItems);
        pctSum[v.id] = vItems.reduce((s, i) => s + pcts[i.id], 0);
        for (const i of vItems) {
            const io = online * pcts[i.id];
            const ioff = offline * pcts[i.id];
            items[i.id] = { pct: pcts[i.id], online: io, offline: ioff, total: io + ioff, companies: {} };
        }
        // Ogni azienda oltre la principale prende la sua parte della voce, divisa tra i modelli che vende; la principale il resto.
        for (const cid of others) {
            const sold = vItems.filter((i) => sells(i, cid));
            const denom = sold.reduce((s, i) => s + items[i.id].total, 0);
            for (const i of vItems) items[i.id].companies[cid] = sells(i, cid) && denom > 0 ? (items[i.id].total * companies[cid]) / denom : 0;
        }
        if (primary) for (const i of vItems) items[i.id].companies[primary] = items[i.id].total - others.reduce((s, cid) => s + items[i.id].companies[cid], 0);
    }

    // Periodi
    const months = plan.periods.filter((p) => p.kind === 'month');
    const pushes = plan.periods.filter((p) => p.kind === 'push');
    const periodShare: PlanComputation['periodShare'] = {};
    for (const p of months) periodShare[p.id] = { online: (1 - num(plan.pushOnline)) * num(p.weight), offline: (1 - num(plan.pushOffline)) * num(p.weight) };
    for (const p of pushes) periodShare[p.id] = { online: num(plan.pushOnline) / pushes.length, offline: num(plan.pushOffline) / pushes.length };

    // Eventi
    const eventBudget: Record<string, number> = {};
    for (const e of plan.events) {
        const sameCompany = plan.events.filter((x) => x.company === e.company).reduce((s, x) => s + num(x.quota), 0);
        eventBudget[e.id] = sameCompany > 0 ? ((eventsByCompany[e.company] ?? 0) * num(e.quota)) / sameCompany : 0;
    }
    const eventRows: Record<string, number> = {};
    for (const a of plan.activities) if (a.type === 'evento' && a.eventId) eventRows[a.eventId] = (eventRows[a.eventId] ?? 0) + 1;

    const itemsById = new Map(plan.items.map((i) => [i.id, i]));
    const groups = new Map(plan.channelGroups.map((g) => [g.id, g]));
    const periodsById = new Map(plan.periods.map((p) => [p.id, p]));

    // Mezzi offline pagati con i PUSH: gruppo di ogni modello e mezzi che ogni modello usa
    const groupOfCategory = new Map<string, string>();
    for (const g of plan.offlineGroups ?? []) for (const c of g.categories) groupOfCategory.set(c, g.id);
    const mediaOfItem = new Map<string, Set<string>>();
    for (const a of plan.activities) if (a.type === 'mezzo' && a.medium) {
        if (!mediaOfItem.has(a.itemId)) mediaOfItem.set(a.itemId, new Set());
        mediaOfItem.get(a.itemId)!.add(a.medium);
    }
    const pms = plan.pushMediaOrder?.length ? derivePushMediaShare(plan, items, periodShare) : (plan.pushMediaShare ?? {});
    const pushMedia = (itemId: string, medium: string) => {
        const g = groupOfCategory.get(itemsById.get(itemId)?.category ?? '');
        return g ? num(pms[g]?.[medium]) : 0;
    };

    const activities: Record<string, ActivityBudget> = {};
    for (const a of plan.activities) {
        const channels = ZERO_CHANNELS();
        const companies: Record<string, number> = {};
        let online = 0;
        let offline = 0;
        let definitivoFromEvent: number | null = null;
        if (a.type === 'mezzo') {
            const ib = items[a.itemId];
            if (ib && a.medium) {
                const pushShare = (a.pushPeriods ?? []).reduce((acc, p) => acc + num(periodShare[p]?.offline), 0);
                offline = ib.offline * pushShare * pushMedia(a.itemId, a.medium);
                for (const c of plan.companies) companies[c.id] = ib.total > 0 ? (offline * (ib.companies[c.id] ?? 0)) / ib.total : 0;
            }
        } else if (a.type === 'evento') {
            const ev = plan.events.find((e) => e.id === a.eventId);
            const n = a.eventId ? eventRows[a.eventId] ?? 0 : 0;
            offline = ev && n > 0 ? eventBudget[ev.id] / n : 0;
            if (ev) {
                companies[ev.company] = offline;
                if (typeof ev.definitivo === 'number' && eventBudget[ev.id] > 0) definitivoFromEvent = (ev.definitivo * offline) / eventBudget[ev.id];
            }
        } else {
            const item = itemsById.get(a.itemId);
            const ib = items[a.itemId];
            const share = a.period ? periodShare[a.period] : undefined;
            if (item && ib && share) {
                const period = a.period ? periodsById.get(a.period) : undefined;
                let f = 1;
                if (a.type === 'servizio' && a.serviceType && period) f = serviceShare(plan, period.month, a.serviceType);
                if (a.share === 'presentation') f *= num(plan.presentationShare);
                if (a.share === 'rest') f *= 1 - num(plan.presentationShare);
                const base = ib.online * share.online * f;
                const g = groups.get(item.channelGroup);
                for (const ch of CHANNELS) channels[ch.id] = base * num(g?.shares[ch.id]);
                online = CHANNELS.reduce((s, ch) => s + channels[ch.id], 0);
                // Un PUSH lascia ai mezzi del modello (giornali, volantini…) la loro quota del suo offline
                const toMedia = a.type === 'push' ? Array.from(mediaOfItem.get(a.itemId) ?? []).reduce((acc, m) => acc + pushMedia(a.itemId, m), 0) : 0;
                offline = ib.offline * share.offline * f * (1 - toMedia);
                const tot = online + offline;
                for (const c of plan.companies) companies[c.id] = ib.total > 0 ? (tot * (ib.companies[c.id] ?? 0)) / ib.total : 0;
            }
        }
        activities[a.id] = { id: a.id, online, offline, total: online + offline, channels, companies, definitivoFromEvent };
    }

    // Più attività con la stessa regola (stesso modello, periodo, tipo…) si dividono la stessa quota: aggiungere o
    // duplicare una riga non fa crescere il budget del modello
    const sameRule = new Map<string, string[]>();
    for (const a of plan.activities) {
        if (a.type === 'evento' || !a.period) continue;
        const key = [a.itemId, a.period, a.type, a.serviceType ?? '', a.share ?? '', a.type === 'mezzo' ? `${a.medium}|${(a.pushPeriods ?? []).join(',')}` : ''].join('§');
        if (!sameRule.has(key)) sameRule.set(key, []);
        sameRule.get(key)!.push(a.id);
    }
    for (const ids of Array.from(sameRule.values())) {
        if (ids.length < 2) continue;
        for (const id of ids) {
            const b = activities[id];
            b.online /= ids.length; b.offline /= ids.length; b.total /= ids.length;
            for (const ch of CHANNELS) b.channels[ch.id] /= ids.length;
            for (const c of Object.keys(b.companies)) b.companies[c] /= ids.length;
        }
    }

    if (plan.fixedBudgets && Object.keys(plan.fixedBudgets).length) {
        return fixedComputation(plan, activities, companyBudget, periodShare, pms);
    }
    const overBudget = applyManualBudgets(plan, activities);
    return { companyBudget, total, eventsTotal, eventsByCompany, voci, items, pctSum, periodShare, eventBudget, activities, pushMediaShare: pms, overBudget };
}

/* ───────────── Piani caricati da Excel (fixedBudgets) ───────────── */

const OTHER_MEDIUM = 'altro-offline';
const rowMedium = (a: PlanActivity) => (a.type === 'mezzo' && a.medium ? a.medium : OTHER_MEDIUM);
const sumOf = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/**
 * I parametri di un piano caricato da Excel ricavati dalle sue righe (voci, quote dei modelli, pesi dei mesi, PUSH,
 * canali, service, eventi, offline per mezzo) e la loro copia in fixedBase. Con questi parametri il calcolo torna
 * esattamente le righe del foglio; cambiandoli, le righe si riproporzionano (fixedComputation). Pura.
 */
export function deriveFixedParams(plan: MarketingPlan): MarketingPlan {
    const fb = plan.fixedBudgets ?? {};
    if (!Object.keys(fb).length || plan.fixedBase) return plan;
    const p: MarketingPlan = structuredClone(plan);
    const on = (a: PlanActivity) => num(fb[a.id]?.online);
    const off = (a: PlanActivity) => num(fb[a.id]?.offline);
    const rows = p.activities.filter((a) => a.type !== 'evento');
    const evRows = p.activities.filter((a) => a.type === 'evento');
    const T = sumOf(p.activities.map((a) => on(a) + off(a)));
    // Le aziende devono fare il totale delle righe: si tiene il fatturato e si aggiusta la quota
    const coSum = sumOf(p.companies.map((c) => num(c.revenue) * num(c.pct)));
    if (T > 0 && Math.abs(coSum - T) > 0.5) {
        for (const c of p.companies) {
            const share = coSum > 0 ? (num(c.revenue) * num(c.pct)) / coSum : 1 / p.companies.length;
            if (num(c.revenue) > 0) c.pct = (T * share) / num(c.revenue); else { c.revenue = T * share; c.pct = 1; }
        }
    }
    const E = sumOf(evRows.map((a) => on(a) + off(a)));
    const R = T - E;
    p.eventsShare = T > 0 ? E / T : 0;
    // Eventi: quota = la sua parte del budget eventi
    for (const e of p.events) {
        const mine = sumOf(evRows.filter((a) => a.eventId === e.id).map((a) => on(a) + off(a)));
        e.quota = E > 0 ? mine / E : 0;
    }
    const itemOff: Record<string, number> = {};
    for (const v of p.voci) {
        const its = p.items.filter((i) => i.voce === v.id);
        const vr = rows.filter((a) => its.some((i) => i.id === a.itemId));
        const vOn = sumOf(vr.map(on));
        const vOff = sumOf(vr.map(off));
        v.online = R > 0 ? vOn / R : 0;
        v.offline = R > 0 ? vOff / R : 0;
        for (const i of its) {
            const ir = vr.filter((a) => a.itemId === i.id);
            i.basePct = vOn > 0 ? sumOf(ir.map(on)) / vOn : 0;
            i.pct = null;
            itemOff[i.id] = vOff > 0 ? sumOf(ir.map(off)) / vOff : 0;
        }
    }
    // Mesi e PUSH: pesi dall'online (o dall'offline se non c'è online)
    const isPush = (a: PlanActivity) => p.periods.find((x) => x.id === a.period)?.kind === 'push';
    const totOn = sumOf(rows.map(on));
    const totOff = sumOf(rows.map(off));
    const val = totOn > 0 ? on : off;
    const nonPush = sumOf(rows.filter((a) => a.period && !isPush(a)).map(val));
    for (const per of p.periods) if (per.kind === 'month') per.weight = nonPush > 0 ? sumOf(rows.filter((a) => a.period === per.id).map(val)) / nonPush : 1 / 12;
    p.pushOnline = totOn > 0 ? sumOf(rows.filter(isPush).map(on)) / totOn : 0;
    p.pushOffline = totOff > 0 ? sumOf(rows.filter(isPush).map(off)) / totOff : 0;
    p.presentationShare = 0.5;
    // Service: quota di ogni tipo nel mese; l'ultimo tipo prende il resto
    if (p.serviceTypes.length) {
        p.serviceTypes = p.serviceTypes.map((t, i) => ({ id: t.id, label: t.label, ...(i === p.serviceTypes.length - 1 ? { rest: true } : {}) }));
        for (let m = 1; m <= 12; m++) {
            const sr = rows.filter((a) => a.type === 'servizio' && p.periods.find((x) => x.id === a.period)?.month === m && p.periods.find((x) => x.id === a.period)?.kind === 'month');
            const tot = sumOf(sr.map((a) => on(a) + off(a)));
            p.serviceMix[String(m)] = Object.fromEntries(p.serviceTypes.filter((t) => !t.rest).map((t) => [t.id, tot > 0 ? sumOf(sr.filter((a) => a.serviceType === t.id).map((a) => on(a) + off(a))) / tot : 0]));
        }
    }
    // Offline per mezzo: un gruppo per voce; le righe offline che non sono di un mezzo vanno in «Altre attività offline»
    const media = new Map<string, string>((p.offlineMedia ?? []).map((m) => [m.id, m.label]));
    media.set(OTHER_MEDIUM, 'Altre attività offline (mese e PUSH)');
    p.offlineMedia = Array.from(media.entries()).map(([id, label]) => ({ id, label }));
    p.offlineGroups = p.voci.map((v) => ({ id: v.id, label: v.label, categories: Array.from(new Set(p.items.filter((i) => i.voce === v.id).map((i) => i.category))) }));
    p.offlineMix = {};
    for (const g of p.offlineGroups) {
        const gr = rows.filter((a) => p.items.find((i) => i.id === a.itemId)?.voce === g.id);
        const gOff = sumOf(gr.map(off));
        p.offlineMix[g.id] = Object.fromEntries(p.offlineMedia.map((m) => [m.id, gOff > 0 ? sumOf(gr.filter((a) => rowMedium(a) === m.id).map(off)) / gOff : 0]));
    }
    delete p.pushMediaShare;
    delete p.pushMediaOrder;
    p.fixedBase = {
        eventsShare: p.eventsShare,
        events: Object.fromEntries(p.events.map((e) => [e.id, e.quota])),
        voci: Object.fromEntries(p.voci.map((v) => [v.id, { online: v.online, offline: v.offline }])),
        items: Object.fromEntries(p.items.map((i) => [i.id, { basePct: i.basePct, off: itemOff[i.id] ?? 0 }])),
        weights: Object.fromEntries(p.periods.filter((x) => x.kind === 'month').map((x) => [x.id, x.weight ?? 0])),
        pushOnline: p.pushOnline,
        pushOffline: p.pushOffline,
        channelGroups: Object.fromEntries(p.channelGroups.map((g) => [g.id, { ...g.shares }])),
        presentationShare: p.presentationShare,
        serviceMix: structuredClone(p.serviceMix),
        offlineMix: structuredClone(p.offlineMix),
        companies: Object.fromEntries(p.companies.map((c) => [c.id, { revenue: c.revenue, pct: c.pct }])),
    };
    return p;
}

/**
 * Piano caricato da Excel: si parte dalle righe del foglio (fixedBudgets) e ogni parametro cambiato rispetto a quello
 * ricavato (fixedBase) le riproporziona: budget totale, eventi e loro quote, voci online e offline, quote dei modelli,
 * pesi dei mesi e PUSH, canali, presentazioni, service, offline per mezzo. Con i parametri di partenza torna il foglio.
 */
function fixedComputation(
    raw: MarketingPlan,
    computed: Record<string, ActivityBudget>,
    companyBudget: Record<string, number>,
    periodShare: PlanComputation['periodShare'],
    pms: Record<string, Record<string, number>>,
): PlanComputation {
    const plan = deriveFixedParams(raw);
    const fb = plan.fixedBudgets ?? {};
    const base = plan.fixedBase!;
    const baseOn = (a: PlanActivity) => num(fb[a.id]?.online);
    const baseOff = (a: PlanActivity) => num(fb[a.id]?.offline);
    // Il budget del foglio non è per forza alle migliaia: qui niente arrotondamento
    companyBudget = Object.fromEntries(plan.companies.map((c) => [c.id, num(c.revenue) * num(c.pct)]));
    const total = Object.values(companyBudget).reduce((s, x) => s + x, 0);
    const ratio = (cid: string) => (total > 0 ? companyBudget[cid] / total : 1 / Math.max(1, plan.companies.length));
    const periods = new Map(plan.periods.map((p) => [p.id, p]));
    const activities: Record<string, ActivityBudget> = {};
    const put = (a: PlanActivity, online: number, offline: number, chBase: Partial<Record<ChannelId, number>> | null, shares: Record<ChannelId, number> | null) => {
        const channels = ZERO_CHANNELS();
        const chSum = chBase ? CHANNELS.reduce((s, c) => s + num(chBase[c.id]), 0) : 0;
        for (const c of CHANNELS) channels[c.id] = chBase && chSum > 0 ? (online * num(chBase[c.id])) / chSum : shares ? online * num(shares[c.id]) : 0;
        const chTot = CHANNELS.reduce((s, c) => s + channels[c.id], 0);
        if (online > 0 && chTot === 0) channels.google = online;
        const companies: Record<string, number> = {};
        const ev = a.type === 'evento' ? plan.events.find((e) => e.id === a.eventId) : undefined;
        for (const c of plan.companies) companies[c.id] = ev ? (c.id === ev.company ? online + offline : 0) : (online + offline) * ratio(c.id);
        activities[a.id] = { id: a.id, online, offline, total: online + offline, channels, companies, definitivoFromEvent: computed[a.id]?.definitivoFromEvent ?? null };
    };
    const scaleRows = (rows: PlanActivity[], weight: (a: PlanActivity) => number, target: number) => {
        const w = rows.map(weight);
        const s = sumOf(w);
        return rows.map((_, i) => (s > 0 ? (target * w[i]) / s : rows.length ? target / rows.length : 0));
    };

    // Eventi: budget dell'evento come nel motore, diviso tra le sue righe come nel foglio
    const eventsTotal = total * num(plan.eventsShare);
    const eventBudget: Record<string, number> = {};
    for (const e of plan.events) {
        // Qui la quota pesa l'evento su tutti gli eventi (nel foglio non sono divisi per azienda)
        const all = plan.events.reduce((s, x) => s + num(x.quota), 0);
        eventBudget[e.id] = all > 0 ? (eventsTotal * num(e.quota)) / all : 0;
        const rows = plan.activities.filter((a) => a.type === 'evento' && a.eventId === e.id);
        const vals = scaleRows(rows, (a) => baseOn(a) + baseOff(a), eventBudget[e.id]);
        rows.forEach((a, i) => put(a, 0, vals[i], null, null));
    }
    for (const a of plan.activities) if (a.type === 'evento' && !activities[a.id]) put(a, 0, 0, null, null);

    // Fattori dei parametri rispetto a quelli del foglio
    const f = (cur: number, was: number) => (was > 0 ? cur / was : 1);
    const monthF = (a: PlanActivity, kind: 'online' | 'offline') => {
        const per = a.period ? periods.get(a.period) : undefined;
        if (!per) return 1;
        const pushNow = kind === 'online' ? num(plan.pushOnline) : num(plan.pushOffline);
        const pushWas = kind === 'online' ? base.pushOnline : base.pushOffline;
        if (per.kind === 'push') return f(pushNow, pushWas);
        return f(num(per.weight), num(base.weights[per.id])) * f(1 - pushNow, 1 - pushWas);
    };
    const presF = (a: PlanActivity) => {
        if (a.type === 'presentazione') return f(num(plan.presentationShare), base.presentationShare);
        return 1;
    };
    const restType = plan.serviceTypes.find((t) => t.rest)?.id;
    const baseServiceShare = (m: number, t: string) => {
        const mix = base.serviceMix[String(m)] ?? {};
        return t === restType ? 1 - Object.values(mix).reduce((s, x) => s + num(x), 0) : num(mix[t]);
    };
    const serviceF = (a: PlanActivity) => {
        const per = a.period ? periods.get(a.period) : undefined;
        if (a.type !== 'servizio' || !a.serviceType || !per || per.kind !== 'month') return 1;
        return f(serviceShare(plan, per.month, a.serviceType), baseServiceShare(per.month, a.serviceType));
    };
    const mixShare = (mix: Record<string, number> | undefined, m: string) => {
        const s = Object.values(mix ?? {}).reduce((x, y) => x + num(y), 0);
        return s > 0 ? num(mix?.[m]) / s : 0;
    };
    const mediumF = (a: PlanActivity, voce: string) => f(mixShare(plan.offlineMix?.[voce], rowMedium(a)), mixShare(base.offlineMix?.[voce], rowMedium(a)));

    const rest = total - eventsTotal;
    for (const v of plan.voci) {
        const its = plan.items.filter((i) => i.voce === v.id);
        const pcts = itemPercentages(its);
        const onT = rest * num(v.online);
        const offT = rest * num(v.offline);
        // Offline dei modelli: la quota del foglio, mossa come la loro quota online
        const offW: Record<string, number> = {};
        for (const i of its) {
            const b = base.items[i.id];
            offW[i.id] = num(b?.off) * (b && b.basePct > 0 ? pcts[i.id] / b.basePct : 1);
        }
        const offSum = Object.values(offW).reduce((s, x) => s + x, 0);
        for (const i of its) {
            const rows = plan.activities.filter((a) => a.itemId === i.id && a.type !== 'evento');
            const iOn = onT * pcts[i.id];
            const iOff = offSum > 0 ? (offT * offW[i.id]) / offSum : 0;
            const groupNow = plan.channelGroups.find((g) => g.id === i.channelGroup);
            const groupWas = base.channelGroups[i.channelGroup];
            const sameGroup = !!groupNow && !!groupWas && CHANNELS.every((c) => Math.abs(num(groupNow.shares[c.id]) - num(groupWas[c.id])) < 1e-9);
            // Un modello senza online nel foglio: il nuovo online va sui suoi mesi e PUSH per peso
            const hasOn = rows.some((a) => baseOn(a) > 0);
            const onVals = scaleRows(rows, (a) => (hasOn ? baseOn(a) : a.type === 'mese' || a.type === 'push' || a.type === 'servizio' ? 1 : 0) * monthF(a, 'online') * presF(a) * serviceF(a), iOn);
            const hasOff = rows.some((a) => baseOff(a) > 0);
            const offVals = scaleRows(rows, (a) => (hasOff ? baseOff(a) : a.type === 'mese' || a.type === 'push' || a.type === 'servizio' ? 1 : 0) * monthF(a, 'offline') * presF(a) * serviceF(a) * mediumF(a, v.id), iOff);
            rows.forEach((a, k) => put(a, onVals[k], offVals[k], sameGroup ? fb[a.id]?.channels ?? null : null, groupNow?.shares ?? null));
        }
    }
    for (const a of plan.activities) if (!activities[a.id]) put(a, 0, 0, null, null);

    const overBudget = applyManualBudgets(plan, activities);
    const sum = (rows: PlanActivity[], k: 'online' | 'offline') => rows.reduce((s, a) => s + (activities[a.id]?.[k] ?? 0), 0);
    const evRows = plan.activities.filter((a) => a.type === 'evento');
    const eventsByCompany: Record<string, number> = {};
    for (const c of plan.companies) eventsByCompany[c.id] = evRows.reduce((s, a) => s + (activities[a.id].companies[c.id] ?? 0), 0);
    for (const e of plan.events) eventBudget[e.id] = evRows.filter((a) => a.eventId === e.id).reduce((s, a) => s + activities[a.id].total, 0);
    const items: Record<string, ItemBudget> = {};
    const voci: PlanComputation['voci'] = {};
    const pctSum: Record<string, number> = {};
    for (const v of plan.voci) {
        const vItems = plan.items.filter((i) => i.voce === v.id);
        const pcts = itemPercentages(vItems);
        const vRows = plan.activities.filter((a) => a.type !== 'evento' && vItems.some((i) => i.id === a.itemId));
        const vc: Record<string, number> = {};
        for (const c of plan.companies) vc[c.id] = vRows.reduce((s, a) => s + (activities[a.id].companies[c.id] ?? 0), 0);
        voci[v.id] = { online: sum(vRows, 'online'), offline: sum(vRows, 'offline'), total: sum(vRows, 'online') + sum(vRows, 'offline'), companies: vc };
        for (const i of vItems) {
            const rows = vRows.filter((a) => a.itemId === i.id);
            const ic: Record<string, number> = {};
            for (const c of plan.companies) ic[c.id] = rows.reduce((s, a) => s + (activities[a.id].companies[c.id] ?? 0), 0);
            items[i.id] = { pct: pcts[i.id], online: sum(rows, 'online'), offline: sum(rows, 'offline'), total: sum(rows, 'online') + sum(rows, 'offline'), companies: ic };
        }
        pctSum[v.id] = vItems.reduce((s, i) => s + pcts[i.id], 0);
    }
    return { companyBudget, total, eventsTotal, eventsByCompany, voci, items, pctSum, periodShare, eventBudget, activities, pushMediaShare: pms, overBudget };
}

/** Porta una riga a un nuovo totale tenendo le proporzioni tra online/offline, canali e aziende. */
function scaleTo(b: ActivityBudget, value: number, fallbackCompanies: Record<string, number>) {
    if (b.total > 0) {
        const k = value / b.total;
        b.online *= k;
        b.offline *= k;
        for (const ch of CHANNELS) b.channels[ch.id] *= k;
        for (const c of Object.keys(b.companies)) b.companies[c] *= k;
        if (b.definitivoFromEvent !== null) b.definitivoFromEvent *= k;
    } else {
        // Una riga senza budget calcolato (es. senza data): quello che scrivi va tutto offline
        b.offline = value;
        b.online = 0;
        const tot = Object.values(fallbackCompanies).reduce((s, x) => s + x, 0);
        for (const [c, v] of Object.entries(fallbackCompanies)) b.companies[c] = tot > 0 ? (value * v) / tot : 0;
    }
    b.total = b.online + b.offline;
}

/**
 * I preventivi scritti a mano: ogni riga scritta prende il suo valore, le altre righe dello stesso modello (eventi
 * esclusi) — o dello stesso evento — si dividono in proporzione quello che resta del budget del gruppo.
 */
export function applyManualBudgets(plan: MarketingPlan, activities: Record<string, ActivityBudget>): PlanComputation['overBudget'] {
    const manual = plan.activityBudget ?? {};
    const over: PlanComputation['overBudget'] = [];
    if (Object.keys(manual).length === 0) return over;
    const groups = new Map<string, { kind: 'item' | 'event'; id: string; rows: PlanActivity[] }>();
    for (const a of plan.activities) {
        const key = a.type === 'evento' && a.eventId ? `e:${a.eventId}` : `i:${a.itemId}`;
        if (!groups.has(key)) groups.set(key, { kind: key.startsWith('e:') ? 'event' : 'item', id: key.slice(2), rows: [] });
        groups.get(key)!.rows.push(a);
    }
    for (const g of Array.from(groups.values())) {
        const fixed = g.rows.filter((a) => typeof manual[a.id] === 'number');
        if (fixed.length === 0) continue;
        const budget = g.rows.reduce((s, a) => s + (activities[a.id]?.total ?? 0), 0);
        const fixedSum = fixed.reduce((s, a) => s + Math.max(0, num(manual[a.id])), 0);
        const free = g.rows.filter((a) => typeof manual[a.id] !== 'number');
        const freeSum = free.reduce((s, a) => s + (activities[a.id]?.total ?? 0), 0);
        const left = Math.max(0, budget - fixedSum);
        const companiesOf = (a: PlanActivity) => {
            const sib = g.rows.find((x) => (activities[x.id]?.total ?? 0) > 0);
            return sib ? activities[sib.id].companies : {};
        };
        for (const a of fixed) scaleTo(activities[a.id], Math.max(0, num(manual[a.id])), companiesOf(a));
        for (const a of free) scaleTo(activities[a.id], freeSum > 0 ? ((activities[a.id]?.total ?? 0) * left) / freeSum : 0, {});
        if (fixedSum - budget > 0.5) over.push({ kind: g.kind, id: g.id, over: fixedSum - budget });
    }
    return over;
}

/**
 * Le quote dei PUSH per mezzo ricavate dalla sezione «offline per mezzo», come nel foglio di Sarco: per ogni gruppo e
 * mezzo (nell'ordine di pushMediaOrder), la quota dell'offline dei PUSH dei modelli che hanno quel mezzo che serve a
 * raggiungere la quota del mezzo sull'offline del gruppo, tolto quello che le attività del mese di quel mezzo spendono già.
 * Mai sotto 0, e in tutto mai oltre il 100% dei PUSH.
 */
export function derivePushMediaShare(
    plan: MarketingPlan,
    items: Record<string, ItemBudget>,
    periodShare: Record<string, { online: number; offline: number }>,
): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    const pushTotal = plan.periods.filter((p) => p.kind === 'push').reduce((s, p) => s + num(periodShare[p.id]?.offline), 0);
    const media = plan.offlineMedia ?? [];
    for (const g of plan.offlineGroups ?? []) {
        const cats = new Set(g.categories);
        const gItems = plan.items.filter((i) => cats.has(i.category));
        const gIds = new Set(gItems.map((i) => i.id));
        const base = gItems.reduce((s, i) => s + num(items[i.id]?.offline), 0);
        const mix = plan.offlineMix?.[g.id] ?? {};
        const mixSum = media.reduce((s, m) => s + num(mix[m.id]), 0);
        out[g.id] = {};
        let used = 0;
        for (const m of plan.pushMediaOrder ?? []) {
            const eligible = gItems.filter((i) => plan.activities.some((a) => a.type === 'mezzo' && a.medium === m && a.itemId === i.id));
            const pool = pushTotal * eligible.reduce((s, i) => s + num(items[i.id]?.offline), 0);
            const already = plan.activities
                .filter((a) => a.type !== 'mezzo' && a.type !== 'push' && a.type !== 'evento' && a.medium === m && gIds.has(a.itemId) && a.period)
                .reduce((s, a) => s + num(items[a.itemId]?.offline) * num(periodShare[a.period!]?.offline), 0);
            const target = mixSum > 0 ? (num(mix[m]) / mixSum) * base : 0;
            const v = pool > 0 ? Math.min(1 - used, Math.max(0, (target - already) / pool)) : 0;
            out[g.id][m] = v;
            used += v;
        }
    }
    return out;
}

/* ───────────── Totali per la pagina ───────────── */

export interface Totals {
    online: number;
    offline: number;
    total: number;
    channels: Record<ChannelId, number>;
    companies: Record<string, number>;
    definitivo: number;
    /** Righe con un budget definitivo (scritto o dall'evento). */
    definitivoRows: number;
    lead: number;
    appuntamenti: number;
    daOffline: number;
    vendite: number;
    rows: number;
}

export function emptyTotals(): Totals {
    return { online: 0, offline: 0, total: 0, channels: ZERO_CHANNELS(), companies: {}, definitivo: 0, definitivoRows: 0, lead: 0, appuntamenti: 0, daOffline: 0, vendite: 0, rows: 0 };
}

/** Il definitivo di una riga: quello scritto, altrimenti quello che viene dall'evento. */
export function rowDefinitivo(b: ActivityBudget | undefined, r: ActivityResult | undefined): number | null {
    if (typeof r?.definitivo === 'number') return r.definitivo;
    return b?.definitivoFromEvent ?? null;
}

export function addRow(t: Totals, b: ActivityBudget | undefined, r: ActivityResult | undefined): Totals {
    if (!b) return t;
    t.online += b.online;
    t.offline += b.offline;
    t.total += b.total;
    for (const ch of CHANNELS) t.channels[ch.id] += b.channels[ch.id];
    for (const [cid, v] of Object.entries(b.companies)) t.companies[cid] = (t.companies[cid] ?? 0) + v;
    const d = rowDefinitivo(b, r);
    if (d !== null) { t.definitivo += d; t.definitivoRows += 1; }
    t.lead += num(r?.lead);
    t.appuntamenti += num(r?.appuntamenti);
    t.daOffline += num(r?.daOffline);
    t.vendite += num(r?.vendite);
    t.rows += 1;
    return t;
}

/** Somma le righe scelte. */
export function totalsOf(activities: PlanActivity[], comp: PlanComputation, results: Record<string, ActivityResult>): Totals {
    return activities.reduce((t, a) => addRow(t, comp.activities[a.id], results[a.id]), emptyTotals());
}

/** Il budget di una voce che non finisce in nessuna riga (mesi senza attività per un modello, voci senza modelli). */
export function unassigned(plan: MarketingPlan, comp: PlanComputation): { voce: string; label: string; online: number; offline: number }[] {
    const out: { voce: string; label: string; online: number; offline: number }[] = [];
    for (const v of plan.voci) {
        const ids = new Set(plan.items.filter((i) => i.voce === v.id).map((i) => i.id));
        const rows = plan.activities.filter((a) => a.type !== 'evento' && ids.has(a.itemId));
        const online = comp.voci[v.id].online - rows.reduce((s, a) => s + comp.activities[a.id].online, 0);
        const offline = comp.voci[v.id].offline - rows.reduce((s, a) => s + comp.activities[a.id].offline, 0);
        if (Math.abs(online) >= 1 || Math.abs(offline) >= 1) out.push({ voce: v.id, label: v.label, online, offline });
    }
    return out;
}

/* ───────────── Divisioni dell'anno: online per tipo di campagna, offline per mezzo ───────────── */

export interface CampaignBreakdown {
    /** canale → tipo → euro */
    byChannel: Record<string, Record<string, number>>;
    channelTotal: Record<string, number>;
    /** tipo → euro, tutti i canali */
    typeTotal: Record<string, number>;
    total: number;
}

/** L'online dell'anno di ogni canale diviso tra i tipi di campagna (quote riproporzionate se non fanno 100%). */
export function campaignBreakdown(plan: MarketingPlan, comp: PlanComputation): CampaignBreakdown | null {
    const types = plan.campaignTypes ?? [];
    if (types.length === 0) return null;
    const byChannel: CampaignBreakdown['byChannel'] = {};
    const channelTotal: Record<string, number> = {};
    const typeTotal: Record<string, number> = Object.fromEntries(types.map((t) => [t.id, 0]));
    let total = 0;
    for (const ch of CHANNELS) {
        const amount = plan.activities.reduce((s, a) => s + (comp.activities[a.id]?.channels[ch.id] ?? 0), 0);
        const mix = plan.campaignMix?.[ch.id] ?? {};
        const sum = types.reduce((s, t) => s + num(mix[t.id]), 0);
        channelTotal[ch.id] = amount;
        byChannel[ch.id] = {};
        for (const t of types) {
            const v = sum > 0 ? (amount * num(mix[t.id])) / sum : 0;
            byChannel[ch.id][t.id] = v;
            typeTotal[t.id] += v;
            total += v;
        }
    }
    return { byChannel, channelTotal, typeTotal, total };
}

export interface OfflineBreakdown {
    /** gruppo → { eventi, mezzo → euro } */
    byGroup: Record<string, { offline: number; events: number; media: Record<string, number> }>;
    mediaTotal: Record<string, number>;
    eventsTotal: number;
    total: number;
}

/** L'offline dell'anno di ogni gruppo (es. auto nuove, usato): gli eventi a parte, il resto diviso tra i mezzi. */
export function offlineBreakdown(plan: MarketingPlan, comp: PlanComputation): OfflineBreakdown | null {
    const media = plan.offlineMedia ?? [];
    const groups = plan.offlineGroups ?? [];
    if (media.length === 0 || groups.length === 0) return null;
    const catOf = new Map(plan.items.map((i) => [i.id, i.category]));
    const byGroup: OfflineBreakdown['byGroup'] = {};
    const mediaTotal: Record<string, number> = Object.fromEntries(media.map((m) => [m.id, 0]));
    let eventsTotal = 0;
    let total = 0;
    for (const g of groups) {
        const cats = new Set(g.categories);
        const acts = plan.activities.filter((a) => cats.has(catOf.get(a.itemId) ?? ''));
        const offline = acts.reduce((s, a) => s + (comp.activities[a.id]?.offline ?? 0), 0);
        const events = acts.filter((a) => a.type === 'evento').reduce((s, a) => s + (comp.activities[a.id]?.offline ?? 0), 0);
        const mix = plan.offlineMix?.[g.id] ?? {};
        const sum = media.reduce((s, m) => s + num(mix[m.id]), 0);
        const m: Record<string, number> = {};
        for (const x of media) {
            m[x.id] = sum > 0 ? ((offline - events) * num(mix[x.id])) / sum : 0;
            mediaTotal[x.id] += m[x.id];
        }
        byGroup[g.id] = { offline, events, media: m };
        eventsTotal += events;
        total += offline;
    }
    return { byGroup, mediaTotal, eventsTotal, total };
}
