/**
 * lib/dealer-kpi/import-csv.ts
 *
 * Il CSV «provenienza lead» del gestionale del concessionario (es. Centro CarCazzaro): per mese e fonte, lead, con preventivo
 * e contratti; sotto, il dettaglio per campagna. Diventa i mesi dell'Hub (clients/{id}/dealerKpi/{mese}) come quelli dello Sheet:
 * lead → Lead, con preventivo → Preventivo, contratti → Vendita. Gli appuntamenti nel file non ci sono: non compaiono (non sono zero).
 *
 *   Mese;Fonte;Lead;Con preventivo;Contratti;Conversione %
 *   2026-11;DWS (sito del concessionario);48;23;18;38
 *   …
 *   Fonte;Campagna;Lead;Con preventivo;Contratti;Conversione %
 *   AutoScout24;Ricezione Mail da AS24;36;2;2;6
 *
 * Pura: niente rete.
 */
import { normalizeCount, normalizeMonth } from './parse';
import { totalsByMonth } from './totals';
import { UNKNOWN_BRAND, type DealerEntry, type Source } from './types';
import type { CampaignRow, MonthDoc } from './sync';

export interface CsvImport { months: MonthDoc[]; warnings: string[] }

const fold = (s: string) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** «&agrave;» e simili, che certi gestionali lasciano nei nomi delle campagne. */
function decodeEntities(s: string): string {
    const named: Record<string, string> = { agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
    return s.replace(/&(#\d+|[a-z]+);/gi, (m, k: string) => (k.startsWith('#') ? String.fromCharCode(Number(k.slice(1))) : named[k.toLowerCase()] ?? m));
}

/** Una riga CSV separata da «;» (o «,»), con i campi tra virgolette. */
function splitRow(line: string, sep: string): string[] {
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true;
        else if (ch === sep) { out.push(cur); cur = ''; }
        else cur += ch;
    }
    out.push(cur);
    return out.map((c) => decodeEntities(c.trim()));
}

/** La fonte del gestionale → provenienza dell'Hub. */
export function sourceOf(fonte: string): Source {
    const f = fold(fonte);
    if (/\bdws\b|sito/.test(f)) return 'Sito';
    if (/whats ?app/.test(f)) return 'WhatsApp';
    if (/telefon|chiamat/.test(f)) return 'Telefono';
    if (/autoscout|portal|casa madre|subito|automobile\.it/.test(f)) return 'Portali';
    if (/google/.test(f)) return 'Google';
    if (/meta|facebook|instagram/.test(f)) return 'Meta';
    if (/showroom|salone|passaggio/.test(f)) return 'Showroom';
    return 'Altro';
}

export function parseProvenienzaCsv(text: string, fileName = ''): CsvImport {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/);
    const sep = (lines.find((l) => l.trim()) ?? '').includes(';') ? ';' : ',';
    const warnings: string[] = [];
    const entries: DealerEntry[] = [];
    const campaigns: CampaignRow[] = [];
    let block: 'fonti' | 'campagne' | null = null;
    let cols: Record<string, number> = {};

    const idx = (header: string[], ...names: string[]) => header.findIndex((h) => names.includes(fold(h)));
    lines.forEach((line, i) => {
        if (!line.trim()) return;
        const row = splitRow(line, sep);
        const head = row.map(fold);
        if (head.includes('fonte') && head.includes('lead')) {
            block = head.includes('campagna') ? 'campagne' : 'fonti';
            cols = {
                mese: idx(row, 'mese'), fonte: idx(row, 'fonte'), campagna: idx(row, 'campagna'),
                lead: idx(row, 'lead'), preventivo: idx(row, 'con preventivo', 'preventivi', 'preventivo'), vendita: idx(row, 'contratti', 'vendite', 'contratto'),
            };
            if (block === 'fonti' && cols.mese < 0) warnings.push(`Riga ${i + 1}: manca la colonna «Mese».`);
            return;
        }
        if (!block) return;
        const num = (k: string) => (cols[k] >= 0 ? normalizeCount(row[cols[k]] ?? '') : null);
        const fonte = row[cols.fonte] ?? '';
        if (block === 'fonti') {
            const month = normalizeMonth(row[cols.mese] ?? '');
            if (!month) { warnings.push(`Riga ${i + 1}: mese non valido («${row[cols.mese] ?? ''}»), saltata.`); return; }
            const source = sourceOf(fonte);
            if (source === 'Altro') warnings.push(`Riga ${i + 1}: fonte «${fonte}» non riconosciuta, contata in «Altro».`);
            const add = (type: DealerEntry['type'], n: number | null) => { if (n && n > 0) entries.push({ month, type, brand: UNKNOWN_BRAND, source, count: n }); };
            add('lead', num('lead')); add('preventivo', num('preventivo')); add('vendita', num('vendita'));
        } else {
            campaigns.push({ source: sourceOf(fonte), sourceLabel: fonte, campaign: row[cols.campagna] ?? '', lead: num('lead') ?? 0, preventivo: num('preventivo') ?? 0, vendita: num('vendita') ?? 0 });
        }
    });

    const now = new Date().toISOString();
    const totals = totalsByMonth(entries);
    // Il dettaglio per campagna non dice il mese: vale solo se il file è di un mese solo
    if (campaigns.length && totals.length > 1) warnings.push('Il file ha più mesi: il dettaglio per campagna non si può attribuire e non viene salvato.');
    const months: MonthDoc[] = totals.map((t) => ({
        month: t.month,
        entries: entries.filter((e) => e.month === t.month).map(({ type, brand, source, count }) => ({ type, brand, source, count })),
        totals: t,
        syncedAt: now,
        origin: 'import',
        fileName: fileName || undefined,
        campaigns: totals.length === 1 && campaigns.length ? campaigns.sort((a, b) => b.lead - a.lead) : undefined,
    }));
    return { months, warnings };
}
