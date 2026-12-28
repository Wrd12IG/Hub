/**
 * /api/clients/[id]/audit-ads — «Audit annunci» Google Ads e Meta (lib/audit/ads.ts). Sola lettura sugli account.
 * GET: gli ultimi audit salvati (staff). POST: legge le campagne da Windsor, fa i controlli, chiede la sintesi a Claude
 * e salva.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { askClaudeJson, isClaudeConfigured } from '@/lib/claude';
import { getData } from '@/lib/windsor-client';
import {
    buildAdsPrompt, googleControls, healthOf, metaControls, normalizeAdsAi, overallHealth, wasteList,
    type AdsReport, type GoogleCampaign, type MetaCampaign, type SearchTerm,
} from '@/lib/audit/ads';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const col = (id: string) => adminDb.collection('clients').doc(id).collection('aiAudits');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const nn = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    // Senza filtro su kind: così non serve un indice composto
    const snap = await col(params.id).orderBy('ranAt', 'desc').limit(30).get();
    return NextResponse.json({ audits: snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a: any) => a.kind === 'ads').slice(0, 6) });
}

async function googleData(accountId: string, preset: string): Promise<{ camps: GoogleCampaign[]; terms: SearchTerm[] | null }> {
    const [rows, termRows] = await Promise.all([
        getData({ connector: 'google_ads', accountId, datePreset: preset, fresh: true, fields: ['account_id', 'campaign', 'campaign_status', 'advertising_channel_type', 'cost', 'clicks', 'impressions', 'conversions', 'conversion_value', 'search_impression_share', 'search_budget_lost_impression_share', 'search_rank_lost_impression_share'] }),
        getData({ connector: 'google_ads', accountId, datePreset: preset, fresh: true, fields: ['account_id', 'campaign', 'search_term', 'cost', 'clicks', 'conversions'] }).catch(() => null),
    ]);
    const by = new Map<string, GoogleCampaign>();
    for (const r of rows) {
        const name = String(r.campaign ?? '').trim() || 'Senza nome';
        const c = by.get(name) ?? { name, status: String(r.campaign_status ?? ''), type: String(r.advertising_channel_type ?? ''), cost: 0, clicks: 0, impressions: 0, conversions: 0, value: 0, impressionShare: null, budgetLost: null, rankLost: null };
        c.cost += n(r.cost); c.clicks += n(r.clicks); c.impressions += n(r.impressions); c.conversions += n(r.conversions); c.value += n(r.conversion_value);
        // Le quote di impression non si sommano: si tiene l'ultimo valore letto per la campagna
        c.impressionShare = nn(r.search_impression_share) ?? c.impressionShare;
        c.budgetLost = nn(r.search_budget_lost_impression_share) ?? c.budgetLost;
        c.rankLost = nn(r.search_rank_lost_impression_share) ?? c.rankLost;
        by.set(name, c);
    }
    const terms = termRows ? Array.from(termRows.reduce((m, r) => {
        const term = String(r.search_term ?? '').trim();
        if (!term) return m;
        const k = `${r.campaign}|${term}`;
        const t = m.get(k) ?? { campaign: String(r.campaign ?? ''), term, cost: 0, clicks: 0, conversions: 0 };
        t.cost += n(r.cost); t.clicks += n(r.clicks); t.conversions += n(r.conversions);
        m.set(k, t);
        return m;
    }, new Map<string, SearchTerm>()).values()) : null;
    return { camps: Array.from(by.values()).filter((c) => c.cost > 0 || c.impressions > 0), terms };
}

async function metaData(accountId: string, preset: string, prefix?: string): Promise<MetaCampaign[]> {
    const rows = await getData({ connector: 'facebook', accountId, datePreset: preset, fresh: true, ...(prefix ? { campaignPrefix: prefix } : {}), fields: ['account_id', 'campaign', 'campaign_status', 'campaign_objective', 'spend', 'impressions', 'clicks', 'actions_link_click', 'actions_lead', 'actions_purchase', 'reach', 'frequency'] });
    const by = new Map<string, MetaCampaign>();
    for (const r of rows) {
        const name = String(r.campaign ?? '').trim() || 'Senza nome';
        const c = by.get(name) ?? { name, status: String(r.campaign_status ?? ''), objective: String(r.campaign_objective ?? ''), spend: 0, impressions: 0, clicks: 0, linkClicks: 0, results: 0, reach: 0, frequency: null };
        c.spend += n(r.spend); c.impressions += n(r.impressions); c.clicks += n(r.clicks); c.linkClicks += n(r.actions_link_click);
        c.results += n(r.actions_lead) + n(r.actions_purchase);
        c.reach = Math.max(c.reach, n(r.reach));
        const f = nn(r.frequency);
        if (f !== null) c.frequency = Math.max(c.frequency ?? 0, f);
        by.set(name, c);
    }
    return Array.from(by.values()).filter((c) => c.spend > 0 || c.impressions > 0);
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    const snap = await adminDb.collection('clients').doc(params.id).get();
    if (!snap.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    const client = snap.data() as any;
    const body = await request.json().catch(() => ({}));
    const days = [30, 60, 90].includes(Number(body?.days)) ? Number(body.days) : 30;
    const preset = `last_${days}d`;
    if (!client?.googleAdAccountId && !client?.metaAdAccountId) return NextResponse.json({ error: 'Il cliente non ha account Google Ads o Meta collegati: collegali nel Setup.' }, { status: 400 });

    const errors: string[] = [];
    const [g, m] = await Promise.all([
        client.googleAdAccountId ? googleData(client.googleAdAccountId, preset).catch((e) => { errors.push(`Google Ads: ${(e as Error).message}`); return null; }) : Promise.resolve(null),
        client.metaAdAccountId ? metaData(client.metaAdAccountId, preset, client.metaCampaignFilter || undefined).catch((e) => { errors.push(`Meta: ${(e as Error).message}`); return null; }) : Promise.resolve(null),
    ]);
    const gc = g?.camps ?? [];
    const mc = m ?? [];
    const gCtrl = googleControls(gc, g?.terms ?? null);
    const mCtrl = metaControls(mc);
    const controls = [...gCtrl, ...mCtrl];
    if (!controls.length) return NextResponse.json({ error: `Nessuna spesa negli ultimi ${days} giorni sugli account collegati.${errors.length ? ` ${errors.join(' ')}` : ''}` }, { status: 400 });
    const waste = wasteList(gc, g?.terms ?? null, mc);
    // Spreco totale: campagne senza risultati + termini sprecati delle sole campagne che convertono (niente doppioni)
    const zeroCamps = new Set(waste.filter((w) => w.kind === 'campagna' && w.platform === 'google').map((w) => w.name));
    const wasteTotal = waste.filter((w) => w.kind === 'campagna' || !zeroCamps.has(w.campaign ?? '')).reduce((s, w) => s + w.spend, 0);
    const gSpend = gc.reduce((s, x) => s + x.cost, 0);
    const mSpend = mc.reduce((s, x) => s + x.spend, 0);
    const gh = gCtrl.length ? healthOf(gCtrl) : null;
    const mh = mCtrl.length ? healthOf(mCtrl) : null;
    let ai = null;
    let aiRaw: string | undefined;
    if (isClaudeConfigured()) {
        try {
            const { system, prompt } = buildAdsPrompt(client?.name || 'Cliente', days, controls, gc, mc, waste);
            const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 4000, timeoutMs: 120_000, expectKey: 'summary' });
            ai = normalizeAdsAi(raw);
            if (!ai.summary && !ai.actions.length) { console.error('[audit-ads] AI senza chiavi attese:', JSON.stringify(raw).slice(0, 600)); aiRaw = JSON.stringify(raw).slice(0, 1500); }
        } catch (e) {
            console.error('[audit-ads] AI', (e as Error)?.message);
        }
    }
    const name = ((await getAppUser(user.uid)) as any)?.name || 'Staff';
    const report: AdsReport = {
        kind: 'ads', ranAt: new Date().toISOString(), ranBy: name, days,
        platforms: {
            google: gc.length ? { spend: gSpend, conversions: gc.reduce((s, x) => s + x.conversions, 0), campaigns: gc.length } : null,
            meta: mc.length ? { spend: mSpend, results: mc.reduce((s, x) => s + x.results, 0), campaigns: mc.length } : null,
        },
        health: { overall: overallHealth([{ score: gh?.score ?? null, spend: gSpend }, { score: mh?.score ?? null, spend: mSpend }]), google: gh, meta: mh },
        controls, waste, wasteTotal, ai, errors, ...(aiRaw ? { aiRaw } : {}),
    };
    const ref = await col(params.id).add(JSON.parse(JSON.stringify(report)));
    return NextResponse.json({ audit: { id: ref.id, ...report } });
}
