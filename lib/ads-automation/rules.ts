/**
 * lib/ads-automation/rules.ts
 *
 * Le automazioni delle campagne: solo AVVISI e PROPOSTE. Niente qui cambia budget, offerte o stato delle campagne.
 * Pure: i dati arrivano da lib/ads-automation/data.ts, il salvataggio da lib/ads-automation/run.ts.
 */
import { isUpperFunnel, wastedTerm, type GoogleCampaign, type SearchTerm } from '@/lib/audit/ads';

export type AutomationKey = 'negative' | 'meta-cpa' | 'pacing' | 'pmax';

export interface AutomationParams {
    /** Soglia sul costo per risultato Meta, in euro. */
    maxCpa?: number | null;
    /** Spesa prevista nel mese, in euro, per piattaforma. */
    monthlyGoogle?: number | null;
    monthlyMeta?: number | null;
    /** Margine prima di avvisare, in percentuale (default 10). */
    tolerance?: number | null;
}

export interface AutomationDef {
    key: AutomationKey; platform: 'Google Ads' | 'Meta Ads'; name: string; what: string;
    /** Ogni quanti giorni gira da sola. */
    everyDays: number;
    needs: 'google' | 'meta' | 'any';
}

export const AUTOMATIONS: AutomationDef[] = [
    { key: 'negative', platform: 'Google Ads', name: 'Parole chiave negative', what: 'Ogni settimana propone i termini di ricerca che spendono senza convertire: tu li approvi o li scarti.', everyDays: 7, needs: 'google' },
    { key: 'pmax', platform: 'Google Ads', name: 'Controllo Performance Max', what: 'Ogni settimana segnala le reti delle campagne Performance Max che spendono senza conversioni.', everyDays: 7, needs: 'google' },
    { key: 'pacing', platform: 'Meta Ads', name: 'Controllo del ritmo di spesa', what: 'Ogni giorno avvisa se, a questo ritmo, la spesa del mese supera quella prevista.', everyDays: 1, needs: 'any' },
    { key: 'meta-cpa', platform: 'Meta Ads', name: 'Soglia sul costo per risultato', what: 'Ogni giorno avvisa quando un gruppo di inserzioni delle campagne a conversione supera il costo massimo (ultimi 7 giorni).', everyDays: 1, needs: 'meta' },
];

export interface AlertItem {
    label: string; detail: string; spend?: number; campaign?: string;
    /** Solo per le proposte (parole negative). */
    status?: 'proposta' | 'approvata' | 'scartata';
}
export interface AlertDraft { key: AutomationKey; title: string; detail: string; items: AlertItem[] }

const eur = (n: number) => `${Math.round(n).toLocaleString('it-IT')} €`;
const eur2 = (n: number) => `${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Parole negative: i termini che sprecano (lib/audit/ads.ts wastedTerm), esclusi quelli già decisi. */
export function negativeProposals(camps: GoogleCampaign[], terms: SearchTerm[], decided: ReadonlySet<string>): AlertDraft | null {
    const spend = camps.reduce((s, c) => s + c.cost, 0);
    const conv = camps.reduce((s, c) => s + c.conversions, 0);
    if (spend <= 0 || conv <= 0) return null;
    const cpa = spend / conv;
    const bad = terms.filter((t) => wastedTerm(t, cpa) && !decided.has(termKey(t.campaign, t.term))).sort((a, b) => b.cost - a.cost).slice(0, 30);
    if (!bad.length) return null;
    const tot = bad.reduce((s, t) => s + t.cost, 0);
    return {
        key: 'negative',
        title: `${bad.length} ${bad.length === 1 ? 'termine da escludere' : 'termini da escludere'} (${eur(tot)} negli ultimi 30 giorni)`,
        detail: `Termini di ricerca senza conversioni costati più di due conversioni medie (${eur2(cpa)} a conversione). Sono proposte: approva quelli da aggiungere come negative in Google Ads, scarta gli altri (per esempio le ricerche di marca).`,
        items: bad.map((t) => ({ label: t.term, campaign: t.campaign, spend: t.cost, detail: `${t.clicks} clic, ${eur(t.cost)}, nessuna conversione`, status: 'proposta' })),
    };
}
export const termKey = (campaign: string, term: string) => `${campaign.trim().toLowerCase()}|${term.trim().toLowerCase()}`;

export interface MetaAdset { campaign: string; adset: string; objective: string; spend: number; results: number }

/** Gruppi di inserzioni delle campagne a conversione sopra la soglia (o senza risultati dopo aver speso la soglia). */
export function metaCpaBreaches(adsets: MetaAdset[], maxCpa: number | null | undefined): AlertDraft | null {
    if (!maxCpa || maxCpa <= 0) return null;
    const out = adsets
        .filter((a) => a.spend > 0 && !isUpperFunnel({ objective: a.objective }))
        .filter((a) => (a.results === 0 ? a.spend >= maxCpa : a.spend / a.results > maxCpa))
        .sort((a, b) => b.spend - a.spend)
        .slice(0, 20);
    if (!out.length) return null;
    return {
        key: 'meta-cpa',
        title: `${out.length} ${out.length === 1 ? 'gruppo di inserzioni sopra' : 'gruppi di inserzioni sopra'} ${eur2(maxCpa)} a risultato`,
        detail: 'Ultimi 7 giorni, solo campagne con obiettivo lead o vendite. Controlla pubblico, creatività e modulo: la soglia si cambia qui sopra.',
        items: out.map((a) => ({
            label: a.adset || 'Senza nome', campaign: a.campaign, spend: a.spend,
            detail: a.results === 0 ? `${eur(a.spend)} spesi e nessun risultato` : `${eur2(a.spend / a.results)} a risultato (${a.results} risultati, ${eur(a.spend)})`,
        })),
    };
}

export interface PacingInput { platform: 'Google Ads' | 'Meta Ads'; spentToYesterday: number; planned: number | null | undefined }

/**
 * Ritmo di spesa: la spesa fino a ieri, portata a fine mese allo stesso ritmo, contro quella prevista.
 * `today` è il giorno del mese (1-31): i dati arrivano fino a ieri, quindi si aspetta di avere almeno 3 giorni.
 */
export function pacingAlerts(rows: PacingInput[], today: number, daysInMonth: number, tolerancePct = 10): AlertDraft | null {
    const elapsed = today - 1;
    if (elapsed < 3) return null;
    const items: AlertItem[] = [];
    for (const r of rows) {
        if (!r.planned || r.planned <= 0) continue;
        const projected = (r.spentToYesterday / elapsed) * daysInMonth;
        if (projected > r.planned * (1 + tolerancePct / 100)) {
            items.push({ label: r.platform, spend: r.spentToYesterday, detail: `${eur(r.spentToYesterday)} spesi in ${elapsed} giorni: a questo ritmo il mese chiude a circa ${eur(projected)}, contro ${eur(r.planned)} previsti (+${Math.round((projected / r.planned - 1) * 100)}%).` });
        }
    }
    if (!items.length) return null;
    return {
        key: 'pacing',
        title: items.length === 1 ? `${items[0].label}: la spesa del mese va oltre il previsto` : 'La spesa del mese va oltre il previsto',
        detail: 'Solo un avviso: i budget non vengono cambiati. Decidi con il cliente se va bene così o se rivedere i budget.',
        items,
    };
}

export interface PmaxRow { campaign: string; network: string; cost: number; conversions: number }

/** Performance Max: reti che spendono senza conversioni (soglia: 20 € o due conversioni medie della campagna). */
export function pmaxIssues(rows: PmaxRow[]): AlertDraft | null {
    const byCamp = new Map<string, { cost: number; conv: number }>();
    for (const r of rows) { const c = byCamp.get(r.campaign) ?? { cost: 0, conv: 0 }; c.cost += r.cost; c.conv += r.conversions; byCamp.set(r.campaign, c); }
    const items: AlertItem[] = [];
    for (const [campaign, c] of Array.from(byCamp)) {
        if (c.conv === 0) {
            if (c.cost >= 50) items.push({ label: campaign, campaign, spend: c.cost, detail: `${eur(c.cost)} spesi negli ultimi 30 giorni e nessuna conversione in tutta la campagna.` });
            continue;
        }
        const soglia = Math.max(20, 2 * (c.cost / c.conv));
        for (const r of rows.filter((x) => x.campaign === campaign && x.conversions === 0 && x.cost >= soglia)) {
            items.push({ label: `${campaign} · ${networkLabel(r.network)}`, campaign, spend: r.cost, detail: `${eur(r.cost)} su ${networkLabel(r.network)} senza conversioni (la campagna fa ${eur2(c.cost / c.conv)} a conversione).` });
        }
    }
    if (!items.length) return null;
    items.sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0));
    return {
        key: 'pmax',
        title: `Performance Max: ${items.length} ${items.length === 1 ? 'punto' : 'punti'} che spendono senza conversioni`,
        detail: 'Ultimi 30 giorni. Valuta esclusioni, asset group o il segnale di pubblico; nessuna modifica viene fatta in automatico.',
        items: items.slice(0, 20),
    };
}

const NETWORKS: Record<string, string> = { SEARCH: 'Rete di ricerca', SEARCH_PARTNERS: 'Partner di ricerca', CONTENT: 'Rete Display', YOUTUBE_SEARCH: 'YouTube', YOUTUBE_WATCH: 'YouTube', YOUTUBE: 'YouTube', MIXED: 'Più reti', CROSS_NETWORK: 'Più reti', GOOGLE_TV: 'Google TV', MAPS: 'Maps' };
export const networkLabel = (n: string) => NETWORKS[(n || '').toUpperCase()] ?? (n || 'rete non indicata');

/** Firma di un avviso: se l'ultimo avviso della stessa automazione ha la stessa firma, non se ne crea un altro. */
export const alertSignature = (a: AlertDraft) => `${a.key}:${a.items.map((i) => `${i.campaign ?? ''}|${i.label}`).sort().join(';')}`;

/** È ora di girare? `lastAt` ISO dell'ultima volta, `everyDays` dalla definizione (con un'ora di margine per il cron). */
export function isDue(lastAt: string | null | undefined, everyDays: number, now: Date): boolean {
    if (!lastAt) return true;
    return now.getTime() - new Date(lastAt).getTime() >= everyDays * 86_400_000 - 3_600_000;
}
