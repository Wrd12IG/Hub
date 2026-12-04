/**
 * lib/cruscotto.ts
 *
 * La home dello staff («Cruscotto»): come sta l'agenzia oggi, in una pagina.
 * Pura (nessun I/O): l'API porta fotografie, clienti e contenuti; qui si decide cosa conta, in che ordine e con che parole.
 */
import type { ClientMonthly, VerdictState } from './kpi-compute';
import { formatDelta, formatValue } from './kpi-compute';
import type { Task } from './data';
import type { ProductionItem } from './mansioni';
import { taskPeople } from './task-people';
import { isClosedTask, isWaitingOnClient } from './task-model';

/** Le fonti che il cruscotto conta, con il nome che compare nei segnali delle fotografie («Fonti che non hanno risposto: Meta Ads, …»). */
export const SOURCE_KINDS = [
    { id: 'meta', label: 'Meta', match: ['Meta Ads', 'Instagram', 'Facebook'] },
    { id: 'google_ads', label: 'Google Ads', match: ['Google Ads'] },
    { id: 'ga4', label: 'GA4', match: ['sito (GA4)', 'GA4'] },
    { id: 'gbp', label: 'Schede Google', match: ['Google Maps'] },
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number]['id'];

/** Il minimo del cliente che serve al cruscotto (l'API legge solo questi campi). */
export interface CruscottoClient {
    id: string;
    name: string;
    metaAdAccountId?: string | null;
    googleAdAccountId?: string | null;
    ga4PropertyId?: string | null;
    gbp?: string[] | null;
    kpiProfile?: string | null;
    monthlyKpiMail?: boolean | null;
}

export interface SourceHealth { id: SourceKind; label: string; connected: number; failing: number; failingClients: string[] }

const FAILED_PREFIX = 'Fonti che non hanno risposto: ';

/** Le fonti che in una fotografia non hanno risposto (nomi come in SOURCE_NAMES di kpi-compute). */
export function failedSourcesOf(result: Pick<ClientMonthly, 'alerts'>): string[] {
    const line = result.alerts.find((a) => a.startsWith(FAILED_PREFIX));
    if (!line) return [];
    return line.slice(FAILED_PREFIX.length).replace(/\.$/, '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** Quante fonti di ogni tipo sono collegate e quante, nell'ultima fotografia, non hanno risposto. */
export function sourceHealth(clients: CruscottoClient[], snapshots: Record<string, ClientMonthly>): SourceHealth[] {
    const connected: Record<SourceKind, number> = { meta: 0, google_ads: 0, ga4: 0, gbp: 0 };
    for (const c of clients) {
        if (c.metaAdAccountId) connected.meta++;
        if (c.googleAdAccountId) connected.google_ads++;
        if (c.ga4PropertyId) connected.ga4++;
        if (Array.isArray(c.gbp) && c.gbp.length > 0) connected.gbp++;
    }
    const failing: Record<SourceKind, string[]> = { meta: [], google_ads: [], ga4: [], gbp: [] };
    for (const c of clients) {
        const r = snapshots[c.id];
        if (!r) continue;
        const failed = failedSourcesOf(r);
        for (const kind of SOURCE_KINDS) {
            if (failed.some((f) => kind.match.some((m) => f.toLowerCase().includes(m.toLowerCase())))) failing[kind.id].push(c.name);
        }
    }
    return SOURCE_KINDS.map((k) => ({ id: k.id, label: k.label, connected: connected[k.id], failing: failing[k.id].length, failingClients: failing[k.id] }));
}

export interface WatchItem {
    clientId: string;
    name: string;
    state: VerdictState;
    /** Perché è qui, in una frase: il verdetto se è in calo, altrimenti il primo segnale. */
    why: string;
    /** Altri segnali oltre a `why`. */
    more: string[];
    /** `kpi` = un numero si muove, `source` = una fonte non risponde, `data` = manca un dato reale. */
    kind: 'kpi' | 'source' | 'data';
}

const kindOf = (alert: string): WatchItem['kind'] =>
    alert.startsWith(FAILED_PREFIX) || alert.startsWith('Nessuna fonte') ? 'source' : alert.startsWith('Dato reale') || alert.startsWith('Dati reali') ? 'data' : 'kpi';

/**
 * I clienti da guardare: in calo, oppure con un segnale. Prima chi è in calo, poi chi ha una fonte ferma, poi gli altri;
 * «dati reali non inseriti» da solo non basta a finire in cima (è lavoro nostro, non un problema del cliente).
 */
export function watchList(snapshots: Record<string, ClientMonthly>, limit = 6): WatchItem[] {
    const items: WatchItem[] = [];
    for (const r of Object.values(snapshots)) {
        const alerts = r.alerts.filter((a) => a.trim());
        if (r.verdict.state !== 'down' && alerts.length === 0) continue;
        const [first, ...rest] = alerts;
        if (r.verdict.state === 'down') items.push({ clientId: r.clientId, name: r.name, state: 'down', why: r.verdict.headline, more: alerts, kind: 'kpi' });
        else items.push({ clientId: r.clientId, name: r.name, state: r.verdict.state, why: first, more: rest, kind: kindOf(first) });
    }
    const rank = (i: WatchItem) => (i.state === 'down' ? 0 : i.kind === 'source' ? 1 : i.kind === 'kpi' ? 2 : 3);
    return items.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'it', { sensitivity: 'base' })).slice(0, limit);
}

export interface PortfolioTotals {
    counts: Record<VerdictState, number>;
    /** Somma di un KPI sui clienti che ce l'hanno, con quanti sono e il confronto col mese prima (somma dei `previous`). */
    spend: Total; leads: Total; revenue: Total;
    /** Spesa / lead sui clienti che hanno entrambi. */
    costPerLead: { value: number | null; previous: number | null; clients: number };
}
export interface Total { value: number; previous: number | null; clients: number }

function sumKpi(results: ClientMonthly[], ids: string[]): Total {
    let value = 0, previous = 0, clients = 0, withPrev = 0;
    for (const r of results) {
        const k = ids.map((id) => r.kpis.find((x) => x.id === id && x.value !== null)).find(Boolean);
        if (!k || k.value === null) continue;
        value += k.value; clients++;
        if (k.previous !== null) { previous += k.previous; withPrev++; }
    }
    return { value, previous: withPrev > 0 ? previous : null, clients };
}

/** I numeri di tutti i clienti insieme, dalle fotografie del mese. */
export function portfolioTotals(snapshots: Record<string, ClientMonthly>): PortfolioTotals {
    const results = Object.values(snapshots);
    const counts: Record<VerdictState, number> = { up: 0, flat: 0, down: 0, unknown: 0 };
    for (const r of results) counts[r.verdict.state]++;
    const spend = sumKpi(results, ['ads_spend']);
    const leads = sumKpi(results, ['leads_real', 'leads_meta']);
    const revenue = sumKpi(results, ['revenue']);
    // Costo per lead solo dove ci sono sia spesa sia lead, altrimenti si divide la spesa di uno per i lead di un altro
    let s = 0, l = 0, sp = 0, lp = 0, n = 0, np = 0;
    for (const r of results) {
        const sk = r.kpis.find((x) => x.id === 'ads_spend' && x.value !== null);
        const lk = r.kpis.find((x) => (x.id === 'leads_real' || x.id === 'leads_meta') && x.value !== null);
        if (!sk || !lk || sk.value === null || lk.value === null) continue;
        s += sk.value; l += lk.value; n++;
        if (sk.previous !== null && lk.previous !== null) { sp += sk.previous; lp += lk.previous; np++; }
    }
    return {
        counts, spend, leads, revenue,
        costPerLead: { value: n > 0 && l > 0 ? s / l : null, previous: np > 0 && lp > 0 ? sp / lp : null, clients: n },
    };
}

/** «+6%» sul mese prima per una somma, o null se non c'è confronto. */
export function totalDelta(t: { value: number | null; previous: number | null }): string | null {
    if (t.value === null || t.previous === null || t.previous === 0) return null;
    const pct = Math.round(((t.value - t.previous) / t.previous) * 100);
    return `${pct > 0 ? '+' : ''}${pct}%`;
}

export interface TeamLoad { userId: string; overdue: number; today: number; week: number; waitingClient: number }

/** Il carico di ogni persona dai task aperti: scaduti, in scadenza oggi, entro 7 giorni, fermi dal cliente. */
export function teamLoad(tasks: Task[], userIds: string[], now: Date): TeamLoad[] {
    const today = localDay(now);
    const weekEnd = localDay(new Date(now.getTime() + 7 * 86_400_000));
    const by: Record<string, TeamLoad> = {};
    for (const id of userIds) by[id] = { userId: id, overdue: 0, today: 0, week: 0, waitingClient: 0 };
    for (const t of tasks) {
        if (isClosedTask(t)) continue;
        // Un task con più persone pesa su ognuna: il carico è di chi ci lavora, non di chi è scritto per primo
        for (const u of taskPeople(t)) {
            if (!by[u]) continue;
            if (isWaitingOnClient(t)) { by[u].waitingClient++; continue; }
            const due = dueDay(t.dueDate);
            if (!due) continue;
            if (due < today) by[u].overdue++;
            else if (due === today) by[u].today++;
            else if (due <= weekEnd) by[u].week++;
        }
    }
    return userIds.map((id) => by[id]);
}

/** Scadenze di tutta la squadra: scadute e di oggi (le tessere in alto). */
export function dueSummary(tasks: Task[], now: Date): { overdue: number; today: number } {
    const today = localDay(now);
    let overdue = 0, todayN = 0;
    for (const t of tasks) {
        if (isClosedTask(t) || isWaitingOnClient(t)) continue;
        const due = dueDay(t.dueDate);
        if (!due) continue;
        if (due < today) overdue++;
        else if (due === today) todayN++;
    }
    return { overdue, today: todayN };
}

/**
 * Il giorno di una scadenza, in ora locale. Le date arrivano sia come «2026-12-02» sia come ISO con ora e fuso
 * («2026-12-01T23:00:00.000Z» è la mezzanotte italiana del 2): nel secondo caso si guarda l'orologio locale, non la stringa.
 */
export function dueDay(dueDate: string | undefined | null): string | null {
    if (!dueDate) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return dueDate;
    const d = new Date(dueDate);
    return Number.isNaN(d.getTime()) ? null : localDay(d);
}

/** AAAA-MM-GG nel fuso locale (non UTC: alle 00:30 italiane il giorno è già cambiato). */
export function localDay(d: Date): string {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export interface VerdictInput {
    watch: number; failingSources: number; pendingPosts: number; pendingClients: number; overdue: number; dueToday: number;
    counts: Record<VerdictState, number>; snapshotCount: number;
}

/** La frase in cima: cosa chiede attenzione oggi e come va il portafoglio nel suo insieme. */
export function cruscottoVerdict(v: VerdictInput): string {
    const parts: string[] = [];
    if (v.watch > 0) parts.push(`${v.watch} ${v.watch === 1 ? 'cliente da guardare' : 'clienti da guardare'}`);
    if (v.failingSources > 0) parts.push(`${v.failingSources} ${v.failingSources === 1 ? 'fonte dati ferma' : 'fonti dati ferme'}`);
    if (v.pendingPosts > 0) parts.push(`${v.pendingPosts} post in attesa da ${v.pendingClients} ${v.pendingClients === 1 ? 'cliente' : 'clienti'}`);
    if (v.overdue > 0) parts.push(`${v.overdue} ${v.overdue === 1 ? 'scadenza passata' : 'scadenze passate'}`);
    const first = parts.length ? capitalize(joinIt(parts)) + '.' : 'Niente che chieda attenzione adesso.';
    const judged = v.counts.up + v.counts.flat + v.counts.down;
    let second = '';
    if (v.snapshotCount === 0) second = 'Nessuna fotografia del mese ancora calcolata.';
    else if (judged === 0) second = 'I numeri del mese non bastano ancora per un giudizio.';
    else if (v.counts.up > v.counts.down) second = `Il portafoglio nel suo insieme cresce: ${v.counts.up} clienti su ${judged} migliorano.`;
    else if (v.counts.down > v.counts.up) second = `Il portafoglio nel suo insieme arretra: ${v.counts.down} clienti su ${judged} peggiorano.`;
    else second = `Il portafoglio tiene: ${v.counts.up} clienti migliorano e ${v.counts.down} peggiorano su ${judged}.`;
    return `${first} ${second}`;
}

function joinIt(parts: string[]): string {
    if (parts.length <= 1) return parts.join('');
    return parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1];
}
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** La prossima data (locale) in cui parte la mail mensile dei KPI, dato il giorno del mese impostato. */
export function nextMailDate(sendDay: number, now: Date): Date {
    const d = new Date(now.getFullYear(), now.getMonth(), sendDay);
    if (localDay(d) < localDay(now)) return new Date(now.getFullYear(), now.getMonth() + 1, sendDay);
    return d;
}

export interface ClientRow {
    id: string;
    name: string;
    kpiProfile: string | null;
    sources: Record<SourceKind, boolean>;
    /** Dalla fotografia del mese: null se il cliente non ce l'ha. */
    state: VerdictState | null;
    headline: string | null;
    alerts: string[];
    pendingPosts: number;
}

/** La riga di un cliente per la lista: cosa è collegato e come sta. */
export function clientRow(c: CruscottoClient, snap: ClientMonthly | undefined, pendingPosts: number): ClientRow {
    return {
        id: c.id, name: c.name, kpiProfile: c.kpiProfile ?? null,
        sources: { meta: !!c.metaAdAccountId, google_ads: !!c.googleAdAccountId, ga4: !!c.ga4PropertyId, gbp: Array.isArray(c.gbp) && c.gbp.length > 0 },
        state: snap?.verdict.state ?? null, headline: snap?.verdict.headline ?? null, alerts: snap?.alerts ?? [], pendingPosts,
    };
}

/** Quello che GET /api/cruscotto restituisce alla pagina. */
export interface CruscottoPayload {
    /** Il mese delle fotografie usate (quello in corso se ne ha, altrimenti il precedente) e la sua etichetta. */
    month: string;
    monthLabel: string;
    /** Clienti attivi e quanti di loro hanno una fotografia del mese. */
    clients: number;
    snapshots: number;
    watch: WatchItem[];
    totals: PortfolioTotals;
    sources: SourceHealth[];
    /** Contenuti del PED fermi: in attesa del cliente o rimandati indietro con modifiche. */
    pending: { requested: number; changes: number; clients: number; byClient: { clientId: string; name: string; requested: number; changes: number; oldest: string | null }[] };
    /** Post pubblicati nel mese delle fotografie. */
    published: number;
    /** Mail mensile dei KPI: prossimo invio e chi ci entra senza avere un profilo (così la mail non parte per lui). */
    mail: { sendDay: number; included: number; missingProfile: { id: string; name: string }[] };
    /** Una riga per cliente attivo, per la lista Clienti: fonti collegate, verdetto, segnali, post fermi. */
    perClient: ClientRow[];
    /** Risposte dei clienti nelle ultime 48 ore (approvato / modifiche), le più recenti prima. */
    recent: { clientId: string; name: string; topic: string; status: 'approved' | 'changes'; at: string; by: string | null }[];
    /** Contenuti del PED da oggi a 21 giorni (e quelli rimandati con modifiche), per il Cruscotto di grafica e contenuti. */
    production?: ProductionItem[];
}

/** Quello che la scheda cliente della nuova interfaccia legge in una chiamata. */
export interface SchedaPayload {
    client: ClientRow & { archived: boolean; websiteUrl: string | null; logoUrl: string | null; hasPublicToken: boolean; monthlyKpiMail: boolean };
    /** La fotografia più recente (mese in corso, altrimenti fino a tre mesi indietro) o null. */
    snapshot: ClientMonthly | null;
    month: string;
    monthLabel: string;
    /** Post del PED fermi: dal cliente o con modifiche chieste. */
    pendingPosts: { id: string; topic: string; status: 'requested' | 'changes'; requestedAt: string | null; publicationDate: string | null }[];
    /** Post pubblicati nel mese della fotografia. */
    published: number;
    /** Ultime risposte del cliente ai post (30 giorni). */
    recent: { id: string; topic: string; status: 'approved' | 'changes'; at: string; by: string | null }[];
}

export { formatDelta, formatValue };
