/**
 * lib/dealer-kpi/import-file.ts
 *
 * Un file (Excel o CSV) con le stesse colonne dello Sheet del cliente (Mese, Tipo, Marca, Provenienza, Quantità): le righe
 * passano dallo stesso controllo dello Sheet e i mesi del file diventano dati «da file», che la sincronizzazione dello Sheet
 * non tocca. Pura.
 */
import { parseDealerSheet } from './parse';
import { totalsByMonth } from './totals';
import type { MonthDoc } from './sync';
import type { SheetIssue } from './types';

export interface FileImport { months: MonthDoc[]; issues: SheetIssue[]; rowsRead: number; error?: string }

export function monthsFromRows(values: string[][], at: string, fileName = ''): FileImport {
    const parsed = parseDealerSheet(values);
    if (parsed.entries.length === 0) {
        const head = parsed.issues.find((i) => i.row === 1 && i.level === 'errore');
        return { months: [], issues: parsed.issues, rowsRead: parsed.rowsRead, error: head?.message ?? 'Nel file non ho trovato righe valide con Mese, Tipo, Marca, Provenienza e Quantità.' };
    }
    const months: MonthDoc[] = totalsByMonth(parsed.entries).map((t) => ({
        month: t.month, totals: t, syncedAt: at, origin: 'import', fileName: fileName || undefined,
        entries: parsed.entries.filter((e) => e.month === t.month).map(({ type, brand, source, count }) => ({ type, brand, source, count })),
    }));
    return { months, issues: parsed.issues, rowsRead: parsed.rowsRead };
}
