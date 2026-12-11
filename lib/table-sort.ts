/**
 * Ordinamento delle tabelle: cliccando un'intestazione si ordina per quella colonna (prima discendente per i numeri,
 * crescente per i testi), un secondo clic inverte, un terzo torna all'ordine di partenza. Puro, così si testa.
 */
export type SortDir = 'asc' | 'desc';
export type SortState = { key: string; dir: SortDir } | null;
export type SortValue = string | number | boolean | Date | null | undefined;

/** Il prossimo stato dopo un clic sulla colonna `key`. `numeric` (o una direzione esplicita) decide la prima direzione. */
export function nextSort(current: SortState, key: string, numeric: boolean | SortDir): SortState {
    const first: SortDir = typeof numeric === 'string' ? numeric : numeric ? 'desc' : 'asc';
    if (!current || current.key !== key) return { key, dir: first };
    if (current.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' };
    return null;
}

const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });

function norm(v: SortValue): number | string | null {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    return v;
}

/** Confronta due valori: numeri come numeri, testi in italiano con i numeri dentro ("Lotto 2" < "Lotto 10"). I vuoti in fondo. */
export function compareValues(a: SortValue, b: SortValue, dir: SortDir): number {
    const x = norm(a), y = norm(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return dir === 'asc' ? c : -c;
}

/** Ordina una copia delle righe (stabile: a parità resta l'ordine originale). */
export function sortRows<T>(rows: readonly T[], value: ((row: T) => SortValue) | undefined, dir: SortDir): T[] {
    if (!value) return rows.slice();
    return rows
        .map((r, i) => ({ r, i, v: value(r) }))
        .sort((a, b) => compareValues(a.v, b.v, dir) || a.i - b.i)
        .map((x) => x.r);
}

/** Vero se la riga contiene il testo cercato in uno dei campi (senza maiuscole e accenti). */
export function matchesQuery(fields: SortValue[], query: string): boolean {
    const q = fold(query.trim());
    if (!q) return true;
    return fields.some((f) => f !== null && f !== undefined && fold(String(f)).includes(q));
}

function fold(s: string): string {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
