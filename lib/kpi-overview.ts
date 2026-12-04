/**
 * lib/kpi-overview.ts
 *
 * La panoramica «KPI per profilo»: tutti i clienti di un profilo (auto, e-commerce, locale, B2B, social) affiancati per
 * un mese, con i KPI di quel profilo. È ciò che la pagina dei concessionari fa con i dati degli Sheet, ma per ogni profilo
 * e con i numeri già calcolati (le «fotografie» mensili di lib/monthly-mail-store.ts): nessuna chiamata a Meta, Google o
 * Analytics, quindi è immediata. Pura (nessun I/O).
 *
 * Un cliente senza fotografia per quel mese compare lo stesso, segnato «da calcolare»: non si fa passare per zero.
 */
import { formatDelta, formatValue, type ClientMonthly, type KpiResult } from './kpi-compute';
import { PROFILE_DEFS, type KpiProfile, type KpiUnit } from './kpi-profiles';

/** `inMail`: il cliente entra nella mail mensile. Solo per quelli si calcolano i numeri da Andamento clienti. */
export interface OverviewClient { id: string; name: string; inMail?: boolean }
export type SnapshotMap = Record<string, { computedAt: string; result: ClientMonthly } | undefined>;

export interface OverviewColumn { id: string; label: string; unit: KpiUnit }

export interface OverviewRow {
    clientId: string;
    name: string;
    hasSnapshot: boolean;
    /** Nella mail mensile? `null` se non si sa. */
    inMail: boolean | null;
    computedAt: string | null;
    /** Mese in corso: i numeri sono dei primi N giorni. */
    partialDays: number | null;
    cells: Record<string, KpiResult | undefined>;
}

export interface ProfileOverview {
    profile: KpiProfile;
    month: string;
    columns: OverviewColumn[];
    rows: OverviewRow[];
    /** Clienti con la fotografia del mese. */
    withData: number;
    total: number;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });

export function buildProfileOverview(input: { profile: KpiProfile; month: string; clients: OverviewClient[]; snapshots: SnapshotMap }): ProfileOverview {
    const { profile, month, snapshots } = input;

    const seen = new Map<string, OverviewColumn>();
    for (const c of input.clients) {
        for (const k of snapshots[c.id]?.result.kpis ?? []) if (!seen.has(k.id)) seen.set(k.id, { id: k.id, label: k.label, unit: k.unit });
    }
    // Prima i KPI che il profilo considera importanti, nel loro ordine; poi gli altri (scelti a mano per qualche cliente)
    const defaults = PROFILE_DEFS[profile].defaultKpis.filter((id) => seen.has(id));
    const columns = [...defaults, ...Array.from(seen.keys()).filter((id) => !defaults.includes(id))].map((id) => seen.get(id)!) ;

    const rows: OverviewRow[] = input.clients.slice().sort(byName).map((c) => {
        const snap = snapshots[c.id];
        const cells: Record<string, KpiResult | undefined> = {};
        for (const k of snap?.result.kpis ?? []) cells[k.id] = k;
        return {
            clientId: c.id,
            name: c.name,
            hasSnapshot: !!snap,
            inMail: c.inMail ?? null,
            computedAt: snap?.computedAt ?? null,
            partialDays: snap?.result.partial?.days ?? null,
            cells,
        };
    });

    return { profile, month, columns, rows, withData: rows.filter((r) => r.hasSnapshot).length, total: rows.length };
}

/** Come si scrive un valore nella tabella: il numero, «~» davanti se è una stima di piattaforma, «—» se manca. */
export function cellText(k: KpiResult | undefined): string {
    if (!k || k.value === null) return '—';
    return `${k.kind === 'proxy' ? '~' : ''}${formatValue(k.value, k.unit)}`;
}

/** La variazione sul mese prima, o «—». */
export function deltaText(k: KpiResult | undefined): string {
    return k ? formatDelta(k.vsPrev, k.unit) : '—';
}

type Cell = string | number | null;

const cell = (v: Cell): string => {
    if (v === null) return '';
    // Un testo che inizia con = + - @ verrebbe letto da Excel come formula: lo si neutralizza.
    // Fanno eccezione i numeri col segno («+5%», «−12,3»): sono variazioni, non formule.
    const isSignedNumber = typeof v === 'string' && /^[+\-−]\d[\d.,]*\s?%?$/.test(v);
    const s = typeof v === 'string' && !isSignedNumber && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const line = (cells: Cell[]): string => cells.map(cell).join(';');

/** CSV pronto per Excel italiano (separatore «;»): per ogni KPI due colonne, il valore e la variazione sul mese prima. */
export function overviewToCsv(o: ProfileOverview): string {
    const out: string[] = [];
    out.push(line(['Mese', 'Profilo', 'Cliente', ...o.columns.flatMap((c) => [c.label, `${c.label} (var. mese prima)`])]));
    for (const r of o.rows) {
        out.push(line([
            o.month, PROFILE_DEFS[o.profile].label, r.name,
            ...o.columns.flatMap((c): Cell[] => (r.hasSnapshot ? [cellText(r.cells[c.id]), deltaText(r.cells[c.id])] : [r.inMail === false ? 'non nella mail mensile' : 'da calcolare', ''])),
        ]));
    }
    return out.join('\r\n') + '\r\n';
}

/**
 * Il colore di fondo di una cella nella mappa a colori: verde se il KPI migliora, rosso se peggiora, più intenso quanto
 * più si muove (pieno da ±50%). Niente colore se la base è troppo piccola, se manca il confronto o se non è in percentuale.
 */
export function cellTint(k: KpiResult | undefined): string | undefined {
    const d = k?.vsPrev;
    if (!d || d.small || d.kind !== 'pct' || d.tone === 'neutral') return undefined;
    const a = Math.min(1, Math.abs(d.value) / 50) * 0.32 + 0.06;
    return d.tone === 'good' ? `rgba(31,138,91,${a.toFixed(3)})` : `rgba(196,68,42,${a.toFixed(3)})`;
}

/** La riga «tutto il profilo» di una colonna: somma per conteggi ed euro, mediana per tassi, rapporti e voti. */
export function columnSummary(o: ProfileOverview, col: OverviewColumn): { label: 'totale' | 'mediana'; value: number | null; previous: number | null } {
    const ks = o.rows.map((r) => r.cells[col.id]).filter((k): k is KpiResult => !!k && k.value !== null);
    if (ks.length === 0) return { label: col.unit === 'int' || col.unit === 'eur' ? 'totale' : 'mediana', value: null, previous: null };
    // Costo per lead & co. sono euro ma non si sommano: la mediana dice di più
    const summable = (col.unit === 'int' || col.unit === 'eur') && !/^cost_per|_rate$|^cpl|^cpc|^ctr|^roas/.test(col.id);
    if (summable) {
        const both = ks.filter((k) => k.previous !== null);
        return { label: 'totale', value: ks.reduce((n, k) => n + (k.value ?? 0), 0), previous: both.length === ks.length ? both.reduce((n, k) => n + (k.previous ?? 0), 0) : null };
    }
    const med = (xs: number[]) => { const s = xs.slice().sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const prevs = ks.map((k) => k.previous).filter((x): x is number => x !== null);
    return { label: 'mediana', value: med(ks.map((k) => k.value!)), previous: prevs.length ? med(prevs) : null };
}

/** La frase in testa: quanti hanno i numeri e come va il primo KPI del profilo (quanti salgono, quanti scendono). */
export function overviewHeadline(o: ProfileOverview): { main: string; up: number; down: number; firstLabel: string | null } {
    const first = o.columns[0];
    let up = 0, down = 0;
    if (first) for (const r of o.rows) { const d = r.cells[first.id]?.vsPrev; if (d && !d.small) { if (d.tone === 'good') up++; else if (d.tone === 'bad') down++; } }
    return { main: `${o.withData} ${o.withData === 1 ? 'cliente' : 'clienti'} su ${o.total} con i numeri`, up, down, firstLabel: first?.label ?? null };
}
