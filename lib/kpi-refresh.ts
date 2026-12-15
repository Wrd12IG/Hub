/**
 * lib/kpi-refresh.ts
 *
 * Il giro notturno che tiene aggiornate da sole le «fotografie» mensili dei KPI (Andamento clienti, KPI per profilo):
 * quali mesi rifare e in che ordine. Pura (nessun I/O): la route /api/cron/kpi-month fa le letture e i calcoli.
 *
 *  - il mese in corso si rifà ogni notte (i numeri crescono giorno per giorno);
 *  - il mese appena chiuso si rifà nei primi giorni del mese nuovo (le piattaforme assestano i dati) o se manca.
 * Si parte dai più vecchi e si salta chi è già fresco: se una corsa non basta per tutti, la successiva riprende.
 */
import { previousMonthKey } from './manual-kpis';

/** Una fotografia più giovane di così non si rifà (due corse nella stessa notte non si pestano i piedi). */
export const KPI_FRESH_MS = 20 * 60 * 60 * 1000;
/** Fino a che giorno del mese nuovo si riguarda il mese appena chiuso. */
export const CLOSED_MONTH_SETTLE_DAYS = 5;

/** Il mese in corso come «AAAA-MM», dal calendario di Roma. */
export function currentMonthKey(now: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
    return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}`;
}

function romeDay(now: Date): number {
    return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', day: '2-digit' }).format(now));
}

export interface RefreshJob { clientId: string; month: string; computedAt: string | null }

/**
 * I calcoli da fare, i più urgenti prima: le fotografie mancanti, poi le più vecchie.
 * `snapshots[month][clientId]` = quando è stata fatta l'ultima (ISO), assente se non c'è.
 */
export function planKpiRefresh(clientIds: string[], snapshots: Record<string, Record<string, string | undefined>>, now: Date): RefreshJob[] {
    const current = currentMonthKey(now);
    const closed = previousMonthKey(now);
    const settle = romeDay(now) <= CLOSED_MONTH_SETTLE_DAYS;
    const jobs: RefreshJob[] = [];
    for (const id of clientIds) {
        // Il primo del mese il mese in corso non ha ancora un giorno chiuso: niente da calcolare
        if (romeDay(now) > 1) {
            const at = snapshots[current]?.[id];
            if (!at || now.getTime() - Date.parse(at) > KPI_FRESH_MS) jobs.push({ clientId: id, month: current, computedAt: at ?? null });
        }
        const atClosed = snapshots[closed]?.[id];
        if (!atClosed || (settle && now.getTime() - Date.parse(atClosed) > KPI_FRESH_MS)) jobs.push({ clientId: id, month: closed, computedAt: atClosed ?? null });
    }
    return jobs.sort((a, b) => (a.computedAt ?? '').localeCompare(b.computedAt ?? ''));
}
