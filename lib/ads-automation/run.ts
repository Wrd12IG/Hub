/**
 * lib/ads-automation/run.ts
 *
 * Fa girare le automazioni accese di un cliente: legge i dati (solo lettura), applica le regole (lib/ads-automation/rules.ts),
 * salva gli avvisi in clients/{id}/adsAlerts e avvisa chi ha acceso l'automazione. Non cambia NIENTE sugli account pubblicitari.
 *
 * Configurazione: clients/{id}/adsAutomations/{key} = { enabled, params, updatedAt, updatedBy, lastRun }.
 * Sul documento del cliente `adsAutomationsOn` (true se almeno una è accesa) serve al cron per trovarli senza indici.
 */
import { adminDb } from '@/lib/firebase-admin';
import { notifyUsers } from '@/lib/server-notify';
import { googleData, metaAdsets, pmaxByNetwork, spendMonthToYesterday } from '@/lib/audit/ads-data';
import {
    AUTOMATIONS, alertSignature, isDue, metaCpaBreaches, negativeProposals, pacingAlerts, pmaxIssues, termKey,
    type AlertDraft, type AutomationKey, type AutomationParams,
} from './rules';

export interface AutomationConfig {
    enabled: boolean; params: AutomationParams; updatedAt?: string; updatedBy?: string; updatedByName?: string;
    lastRun?: { at: string; status: 'ok' | 'avviso' | 'errore' | 'saltata'; message: string } | null;
}
export interface RunResult { key: AutomationKey; status: 'ok' | 'avviso' | 'errore' | 'saltata'; message: string; alertId?: string }

const clientRef = (id: string) => adminDb.collection('clients').doc(id);
export const configsCol = (id: string) => clientRef(id).collection('adsAutomations');
export const alertsCol = (id: string) => clientRef(id).collection('adsAlerts');

export async function loadConfigs(clientId: string): Promise<Record<string, AutomationConfig>> {
    const snap = await configsCol(clientId).get();
    return Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as AutomationConfig]));
}

/** Gli ultimi avvisi di un'automazione (senza indice composto: si filtra in codice sugli ultimi 100). */
async function recentAlerts(clientId: string, key: AutomationKey, limit: number) {
    const snap = await alertsCol(clientId).orderBy('at', 'desc').limit(100).get();
    return snap.docs.filter((d) => d.get('key') === key).slice(0, limit);
}

function ymd(d: Date) { return d.toISOString().slice(0, 10); }

async function compute(key: AutomationKey, client: any, cfg: AutomationConfig, clientId: string, now: Date): Promise<AlertDraft | null | string> {
    const g: string | undefined = client.googleAdAccountId || undefined;
    const m: string | undefined = client.metaAdAccountId || undefined;
    const prefix: string | undefined = client.metaCampaignFilter || undefined;
    if (key === 'negative') {
        if (!g) return 'Google Ads non collegato.';
        const { camps, terms } = await googleData(g, 'last_30d');
        if (!terms) return 'Windsor non ha restituito i termini di ricerca.';
        const prev = await recentAlerts(clientId, 'negative', 20);
        const decided = new Set<string>();
        for (const d of prev) for (const it of (d.get('items') ?? []) as any[]) if (it.status === 'approvata' || it.status === 'scartata' || it.status === 'proposta') decided.add(termKey(it.campaign ?? '', it.label ?? ''));
        return negativeProposals(camps, terms, decided);
    }
    if (key === 'meta-cpa') {
        if (!m) return 'Meta Ads non collegato.';
        if (!cfg.params?.maxCpa) return 'Manca la soglia sul costo per risultato.';
        return metaCpaBreaches(await metaAdsets(m, 'last_7d', prefix), cfg.params.maxCpa);
    }
    if (key === 'pmax') {
        if (!g) return 'Google Ads non collegato.';
        const rows = await pmaxByNetwork(g, 'last_30d');
        if (!rows.length) return 'Nessuna campagna Performance Max negli ultimi 30 giorni.';
        return pmaxIssues(rows);
    }
    // pacing
    const p = cfg.params ?? {};
    if (!p.monthlyGoogle && !p.monthlyMeta) return 'Manca la spesa prevista nel mese.';
    const today = now.getUTCDate();
    if (today <= 3) return null;
    const from = ymd(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
    const to = ymd(new Date(now.getTime() - 86_400_000));
    const days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const [gs, ms] = await Promise.all([
        g && p.monthlyGoogle ? spendMonthToYesterday('google_ads', g, from, to) : Promise.resolve(0),
        m && p.monthlyMeta ? spendMonthToYesterday('facebook', m, from, to, prefix) : Promise.resolve(0),
    ]);
    return pacingAlerts([
        { platform: 'Google Ads', spentToYesterday: gs, planned: g ? p.monthlyGoogle : null },
        { platform: 'Meta Ads', spentToYesterday: ms, planned: m ? p.monthlyMeta : null },
    ], today, days, p.tolerance ?? 10);
}

/**
 * Fa girare le automazioni del cliente. `only`: solo quella (pulsante «Controlla ora», gira anche se non è ora).
 * Senza `only` gira quelle accese e dovute (cron).
 */
export async function runClientAutomations(clientId: string, opts: { only?: AutomationKey; now?: Date } = {}): Promise<RunResult[]> {
    const now = opts.now ?? new Date();
    const snap = await clientRef(clientId).get();
    if (!snap.exists) return [];
    const client = snap.data() as any;
    const configs = await loadConfigs(clientId);
    const out: RunResult[] = [];
    for (const def of AUTOMATIONS) {
        const cfg = configs[def.key];
        if (opts.only ? def.key !== opts.only : !cfg?.enabled || !isDue(cfg.lastRun?.at, def.everyDays, now)) continue;
        const c: AutomationConfig = cfg ?? { enabled: false, params: {} };
        let res: RunResult;
        try {
            const r = await compute(def.key, client, c, clientId, now);
            if (typeof r === 'string') res = { key: def.key, status: 'saltata', message: r };
            else if (!r) res = { key: def.key, status: 'ok', message: 'Tutto in ordine.' };
            else {
                // Lo stesso avviso di pochi giorni fa non si ripete
                const [last] = await recentAlerts(clientId, def.key, 1);
                const sig = alertSignature(r);
                const recent = last && last.get('signature') === sig && now.getTime() - new Date(last.get('at')).getTime() < 7 * 86_400_000;
                if (recent) res = { key: def.key, status: 'avviso', message: `${r.title} (già segnalato)`, alertId: last.id };
                else {
                    const ref = await alertsCol(clientId).add(JSON.parse(JSON.stringify({ ...r, signature: sig, at: now.toISOString(), status: 'nuovo' })));
                    res = { key: def.key, status: 'avviso', message: r.title, alertId: ref.id };
                    if (c.updatedBy) {
                        await notifyUsers([c.updatedBy], {
                            title: `${client.name ?? 'Cliente'} · ${def.name}`, text: r.title, type: 'ads_alert', category: 'system', priority: 'normal',
                            link: `/clienti/${clientId}?sezione=campagne&vista=automazioni`, resourceId: ref.id, resourceType: 'adsAlert',
                        });
                    }
                }
            }
        } catch (e) {
            console.error('[ads-automation]', clientId, def.key, e);
            res = { key: def.key, status: 'errore', message: `Lettura dei dati non riuscita: ${(e as Error)?.message?.slice(0, 160) ?? 'errore'}` };
        }
        out.push(res);
        // L'esito si salva anche se l'automazione è spenta («Controlla ora»): così si vede sotto la voce
        await configsCol(clientId).doc(def.key).set({ lastRun: { at: now.toISOString(), status: res.status, message: res.message } }, { merge: true });
    }
    return out;
}
