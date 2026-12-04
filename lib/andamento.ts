/**
 * lib/andamento.ts
 *
 * La logica della pagina Andamento clienti (nuova versione): il KPI principale di ogni cliente, la frase in testa,
 * i segnali in breve, chi guardare subito e chi va meglio. Pura: le fotografie arrivano da /api/admin/monthly-kpi-mail/snapshots.
 */
import { formatDelta, formatValue, type ClientMonthly, type KpiResult, type VerdictState } from './kpi-compute';

/** Il KPI che dà il verdetto (lo stesso di verdictOf): il primo confrontabile, altrimenti il primo con un valore. */
export function mainKpi(r: Pick<ClientMonthly, 'kpis'>): KpiResult | null {
    return r.kpis.find((k) => k.vsPrev && !k.vsPrev.small) ?? r.kpis.find((k) => k.value !== null) ?? r.kpis[0] ?? null;
}

/**
 * Una variazione che regge un giudizio in classifica: base del mese prima di almeno 20 e non oltre +1000%.
 * Da 9 a 27 chiamate è «+200%», da 0,01 € a 14 € è «+139.771%»: veri, ma non sono i clienti da mettere in cima.
 */
export function solidMove(k: Pick<KpiResult, 'previous' | 'vsPrev'> | null): boolean {
    if (!k?.vsPrev || k.vsPrev.kind !== 'pct') return false;
    return (k.previous ?? 0) >= 20 && Math.abs(k.vsPrev.value) <= 1000;
}

const STATE_RANK: Record<VerdictState, number> = { down: 0, flat: 2, up: 3, unknown: 4 };

/** Prima chi è in calo (dal calo più forte), poi chi ha segnali, poi stabili, in crescita e senza dati. */
export function sortForReview(results: ClientMonthly[]): ClientMonthly[] {
    const rank = (r: ClientMonthly) => (r.verdict.state === 'down' ? 0 : r.alerts.length > 0 && r.verdict.state !== 'unknown' ? 1 : STATE_RANK[r.verdict.state]);
    const move = (r: ClientMonthly) => { const k = mainKpi(r); return k?.vsPrev?.kind === 'pct' ? k.vsPrev.value * (k.better === 'down' ? -1 : 1) : 0; };
    return results.slice().sort((a, b) => rank(a) - rank(b) || move(a) - move(b) || a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
}

export function countStates(results: Pick<ClientMonthly, 'verdict'>[]): Record<VerdictState, number> {
    const c: Record<VerdictState, number> = { down: 0, flat: 0, up: 0, unknown: 0 };
    for (const r of results) c[r.verdict.state]++;
    return c;
}

const SMALL = new Set(['di', 'e', 'del', 'della', 'da', 'la', 'il', 'srl', 'spa']);
/** «DALMA FOR YOU» → «Dalma For You» (i nomi dei clienti sono spesso in maiuscolo). */
const titleCase = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().split(/\s+/).map((w, i) => (i > 0 && SMALL.has(w.replace(/\./g, '')) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ') : s);

/** Il calo più forte tra chi è in calo (sul KPI principale, in percentuale), se c'è. */
export function worstDrop(results: ClientMonthly[]): { name: string; kpi: KpiResult } | null {
    let best: { name: string; kpi: KpiResult; v: number } | null = null;
    for (const r of results) {
        if (r.verdict.state !== 'down') continue;
        const k = mainKpi(r);
        if (!k?.vsPrev || !solidMove(k)) continue;
        const v = Math.abs(k.vsPrev.value);
        if (!best || v > best.v) best = { name: titleCase(r.name), kpi: k, v };
    }
    return best ? { name: best.name, kpi: best.kpi } : null;
}

/** La frase in testa: quanti in calo e in crescita, e il calo più forte. */
export function andamentoHeadline(results: ClientMonthly[]): { down: string | null; up: string | null; rest: string } {
    const c = countStates(results);
    const down = c.down ? `${c.down} ${c.down === 1 ? 'cliente in calo' : 'clienti in calo'}` : null;
    const up = c.up ? `${c.up} in crescita` : null;
    const w = worstDrop(results);
    const rest = w ? `Il calo più forte: ${w.name}, ${w.kpi.label.toLowerCase()} ${formatDelta(w.kpi.vsPrev, w.kpi.unit)}.` : (down || up ? '' : 'Nessun cliente in calo.');
    return { down, up, rest };
}

/** Un segnale in poche parole, per una pillola: «Costo per lead +274%», «lead stimati», «fonti ferme». */
export function shortAlert(a: string): { text: string; tone: 'bad' | 'neutral' } {
    let m = a.match(/^(.+?) in aumento: ([+−-][\d.,]+%)/);
    if (m) return { text: `${m[1]} ${m[2]}`, tone: 'bad' };
    if (/^Fonti che non hanno risposto/.test(a)) return { text: 'fonti ferme', tone: 'bad' };
    if (/^Spesa pubblicitaria di .* senza/.test(a)) return { text: 'spesa senza risultati', tone: 'bad' };
    m = a.match(/^Dato reale non inserito: (.+?) stimat/);
    if (m) return { text: `${m[1]} stimati`, tone: 'neutral' };
    m = a.match(/^Dati reali non inseriti: (.+?)\.?$/);
    if (m) return { text: `${m[1]} non inseriti`, tone: 'neutral' };
    return { text: a.replace(/\.$/, '').slice(0, 40), tone: 'neutral' };
}

/** La variazione settimana per settimana del KPI principale, per le barrette della riga. */
export function weekMoves(r: Pick<ClientMonthly, 'weeks'>, k: Pick<KpiResult, 'id' | 'better'> | null): { label: string; value: number | null; tone: 'good' | 'bad' | 'neutral' }[] {
    if (!k || !r.weeks?.length) return [];
    return r.weeks.map((w) => {
        const x = w.unavailable ? undefined : w.kpis.find((y) => y.id === k.id);
        const d = x?.vsPrev ?? null;
        return { label: `${Number(w.dateFrom.slice(8, 10))}–${Number(w.dateTo.slice(8, 10))}`, value: d ? d.value : null, tone: d?.tone ?? 'neutral' };
    });
}

/** I clienti in calo con la variazione più forte (per «Da guardare subito»), con una riga di spiegazione. */
export function toWatch(results: ClientMonthly[], limit = 5): { r: ClientMonthly; delta: string; why: string }[] {
    return sortForReview(results).filter((r) => r.verdict.state === 'down' && solidMove(mainKpi(r))).slice(0, limit).map((r) => {
        const k = mainKpi(r)!;
        const cost = r.alerts.map(shortAlert).find((s) => s.tone === 'bad');
        return { r, delta: formatDelta(k.vsPrev, k.unit), why: cost ? `${k.label} ${formatValue(k.value, k.unit)} · ${cost.text}` : `${k.label} ${formatValue(k.value, k.unit)}` };
    });
}

/** I clienti in crescita, dal miglioramento più forte. */
export function goingWell(results: ClientMonthly[], limit = 4): { r: ClientMonthly; delta: string; why: string }[] {
    return results.filter((r) => r.verdict.state === 'up')
        .map((r) => ({ r, k: mainKpi(r)! }))
        .filter(({ k }) => solidMove(k))
        .sort((a, b) => Math.abs(b.k.vsPrev?.value ?? 0) - Math.abs(a.k.vsPrev?.value ?? 0))
        .slice(0, limit)
        .map(({ r, k }) => ({ r, delta: formatDelta(k.vsPrev, k.unit), why: `${k.label} ${formatValue(k.value, k.unit)}` }));
}

/** Chi ha KPI senza dato (inserito a mano mancante o nessun dato nel mese). */
export function missingData(results: ClientMonthly[]): { name: string; what: string[] }[] {
    return results
        .map((r) => ({ name: titleCase(r.name), what: r.kpis.filter((k) => k.value === null || k.kind === 'proxy').map((k) => k.label.toLowerCase()) }))
        .filter((x) => x.what.length > 0);
}
