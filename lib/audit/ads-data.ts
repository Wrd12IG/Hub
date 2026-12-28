/**
 * lib/audit/ads-data.ts
 *
 * Lettura (solo lettura) delle campagne Google Ads e Meta da Windsor, per l'Audit annunci e per le automazioni.
 */
import { getData } from '@/lib/windsor-client';
import type { GoogleCampaign, MetaCampaign, SearchTerm } from '@/lib/audit/ads';
import type { MetaAdset, PmaxRow } from '@/lib/ads-automation/rules';

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const nn = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export async function googleData(accountId: string, preset: string): Promise<{ camps: GoogleCampaign[]; terms: SearchTerm[] | null }> {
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

export async function metaData(accountId: string, preset: string, prefix?: string): Promise<MetaCampaign[]> {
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


/** I gruppi di inserzioni Meta (con l'obiettivo della campagna) per la soglia sul costo per risultato. */
export async function metaAdsets(accountId: string, preset: string, prefix?: string): Promise<MetaAdset[]> {
    const rows = await getData({ connector: 'facebook', accountId, datePreset: preset, fresh: true, ...(prefix ? { campaignPrefix: prefix } : {}), fields: ['account_id', 'campaign', 'campaign_objective', 'adset_name', 'spend', 'actions_lead', 'actions_purchase'] });
    const by = new Map<string, MetaAdset>();
    for (const r of rows) {
        const campaign = String(r.campaign ?? '').trim();
        const adset = String(r.adset_name ?? '').trim();
        const k = `${campaign}|${adset}`;
        const a = by.get(k) ?? { campaign, adset, objective: String(r.campaign_objective ?? ''), spend: 0, results: 0 };
        a.spend += n(r.spend); a.results += n(r.actions_lead) + n(r.actions_purchase);
        by.set(k, a);
    }
    return Array.from(by.values());
}

/** Le campagne Performance Max divise per rete. */
export async function pmaxByNetwork(accountId: string, preset: string): Promise<PmaxRow[]> {
    const rows = await getData({ connector: 'google_ads', accountId, datePreset: preset, fresh: true, fields: ['account_id', 'campaign', 'advertising_channel_type', 'ad_network_type', 'cost', 'conversions'] });
    const by = new Map<string, PmaxRow>();
    for (const r of rows) {
        if (!/PERFORMANCE_MAX/i.test(String(r.advertising_channel_type ?? ''))) continue;
        const campaign = String(r.campaign ?? '').trim() || 'Senza nome';
        const network = String(r.ad_network_type ?? '');
        const k = `${campaign}|${network}`;
        const x = by.get(k) ?? { campaign, network, cost: 0, conversions: 0 };
        x.cost += n(r.cost); x.conversions += n(r.conversions);
        by.set(k, x);
    }
    return Array.from(by.values());
}

/** La spesa dal primo del mese a ieri (Google Ads «cost», Meta «spend»). */
export async function spendMonthToYesterday(connector: 'google_ads' | 'facebook', accountId: string, from: string, to: string, prefix?: string): Promise<number> {
    const field = connector === 'google_ads' ? 'cost' : 'spend';
    const rows = await getData({ connector, accountId, dateFrom: from, dateTo: to, fresh: true, ...(prefix && connector === 'facebook' ? { campaignPrefix: prefix } : {}), fields: ['account_id', 'campaign', field] });
    return rows.reduce((s, r) => s + n(r[field]), 0);
}
