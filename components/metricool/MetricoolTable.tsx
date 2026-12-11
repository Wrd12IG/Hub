"use client"

import React, { useMemo, useState } from 'react';
import { Download, Columns, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ArrowDown } from 'lucide-react';
import { useInScheda } from '@/components/scheda-embed';
import { Spiega } from '@/components/spiega';
import { filterRows, sortRows, toCsv, paginate, type TableColumn } from '@/lib/table-utils';

const PAGE_SIZES = [5, 10, 20, 50];

/**
 * Tabella dati delle pagine piattaforma. Cerca, ordinamento, colonne, esportazione CSV e paginazione funzionano
 * davvero (prima erano solo grafica: la ricerca non filtrava, il CSV non scaricava, «1-5 di N» mostrava tutte le righe).
 */
export const MetricoolTable = ({
  title,
  columns,
  data,
  hideToolbar = false,
  searchPlaceholder = "Cerca",
  filename = "data.csv"
}: {
  title?: string;
  columns: TableColumn[];
  data: any[];
  hideToolbar?: boolean;
  searchPlaceholder?: string;
  filename?: string;
}) => {
  const safeData = Array.isArray(data) ? data : [];
  // Nella scheda cliente nuova: bordi caldi, intestazione color carta, pulsanti a pillola.
  const p = useInScheda();
  const st = p
    ? {
        title: 'text-base font-semibold mb-3 text-[#0F0F0D]',
        input: 'w-full px-4 py-2 rounded-full border border-[#DEDAD0] outline-none text-sm bg-white text-[#0F0F0D] placeholder:text-[#77746B] focus:border-[#0F0F0D]',
        btn: 'flex items-center gap-2 px-3.5 py-2 bg-white border border-[#DEDAD0] rounded-full text-xs font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA] transition-colors disabled:opacity-50 cursor-pointer',
        menu: 'absolute right-0 z-20 mt-2 w-56 rounded-xl border border-[#DEDAD0] bg-white p-2 shadow-lg',
        menuItem: 'flex items-center gap-2 rounded px-2 py-1.5 text-sm text-[#0F0F0D] hover:bg-[#F3F1EA] cursor-pointer',
        box: 'border border-[#DEDAD0] rounded-xl overflow-hidden bg-white',
        headRow: 'border-b border-[#DEDAD0] bg-[#F3F1EA]',
        th: 'px-4 py-3 text-xs text-[#5A5850] font-semibold whitespace-nowrap',
        thBtn: 'flex items-center gap-1 font-semibold hover:text-[#0F0F0D] cursor-pointer',
        row: (_i: number) => 'border-b border-[#ECE9E1] last:border-b-0 hover:bg-[#FAF9F5] transition-colors',
        td: (primary?: boolean) => `px-4 py-3 tabular-nums ${primary ? 'text-[#0F0F0D] font-medium' : 'text-[#5A5850]'}`,
        empty: 'p-8 text-center text-[#5A5850]',
        foot: 'flex flex-wrap items-center justify-end px-4 py-3 gap-6 border-t border-[#DEDAD0] text-[#5A5850] text-xs',
        select: 'border border-[#DEDAD0] rounded-md px-2 py-1 outline-none bg-white',
        nav: 'p-1 rounded-full hover:bg-[#F3F1EA] disabled:opacity-30 cursor-pointer',
        arrowOn: 'text-[#0F0F0D]', arrowOff: 'text-[#DEDAD0]',
      }
    : {
        title: 'text-xl font-semibold mb-6 text-foreground',
        input: 'w-full px-4 py-2 rounded-lg border outline-none text-sm bg-background text-foreground',
        btn: 'flex items-center gap-2 px-4 py-2 bg-background border rounded-lg text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 cursor-pointer',
        menu: 'absolute right-0 z-20 mt-2 w-56 rounded-lg border bg-card p-2 shadow-lg',
        menuItem: 'flex items-center gap-2 rounded px-2 py-1.5 text-sm text-foreground hover:bg-muted cursor-pointer',
        box: 'border rounded-xl overflow-hidden bg-background',
        headRow: 'border-b bg-muted/50',
        th: 'p-4 text-muted-foreground font-semibold whitespace-nowrap',
        thBtn: 'flex items-center gap-1 font-semibold hover:text-foreground cursor-pointer',
        row: (i: number) => `border-b transition-colors ${i % 2 === 0 ? 'bg-background' : 'bg-muted/20'} hover:bg-muted/50`,
        td: (primary?: boolean) => `p-4 ${primary ? 'text-foreground font-medium' : 'text-muted-foreground'}`,
        empty: 'p-8 text-center text-muted-foreground',
        foot: 'flex items-center justify-end p-4 gap-6 border-t text-muted-foreground text-sm',
        select: 'border rounded-md px-2 py-1 outline-none bg-background',
        nav: 'p-1 rounded-full hover:bg-muted disabled:opacity-30 cursor-pointer',
        arrowOn: 'text-foreground', arrowOff: 'text-muted-foreground/50',
      };
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showColumns, setShowColumns] = useState(false);
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);

  const visibleColumns = columns.filter((c) => !hidden.has(c.key));
  // Ordinabile se la pagina non lo vieta e la riga ha davvero quel campo (le colonne di sole azioni no)
  const isSortable = (c: TableColumn) => c.sortable ?? safeData.some((r) => r?.[c.key] !== undefined);
  const rows = useMemo(
    () => sortRows(filterRows(safeData, columns, query), sortKey, sortDir),
    [safeData, columns, query, sortKey, sortDir],
  );
  const view = paginate(rows, page, size);

  const sortBy = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('desc'); }
    setPage(1);
  };

  const downloadCsv = () => {
    // Si esporta ciò che si vede: righe filtrate e ordinate, colonne scelte
    const blob = new Blob([toCsv(rows, visibleColumns)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleColumn = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });

  return (
    <div className={p ? 'mb-2' : 'mb-8'}>
      {title && <h2 className={st.title}>{title}</h2>}

      {!hideToolbar && (
        <div className={p ? 'flex flex-wrap gap-2 mb-3' : 'flex gap-4 mb-4'}>
          <div className="flex-1 relative">
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className={st.input}
            />
          </div>
          <button
            type="button"
            onClick={downloadCsv}
            disabled={rows.length === 0}
            className={st.btn}
          >
            <Download size={14} /> Scarica CSV
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumns((v) => !v)}
              aria-expanded={showColumns}
              className={st.btn}
            >
              <Columns size={14} /> Colonne{hidden.size > 0 ? ` (${columns.length - hidden.size}/${columns.length})` : ''}
            </button>
            {showColumns && (
              <div className={st.menu}>
                {columns.map((c) => (
                  <label key={c.key} className={st.menuItem}>
                    <input
                      type="checkbox"
                      checked={!hidden.has(c.key)}
                      disabled={c.isPrimary}
                      onChange={() => toggleColumn(c.key)}
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className={st.box}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className={st.headRow}>
                {visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={st.th}
                    aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    <div className="flex items-center gap-1">
                    {isSortable(col) ? (
                      <button type="button" onClick={() => sortBy(col.key)} className={st.thBtn}>
                        {col.label}
                        <ArrowDown
                          size={14}
                          className={sortKey === col.key ? `${st.arrowOn} transition-transform ${sortDir === 'asc' ? 'rotate-180' : ''}` : st.arrowOff}
                        />
                      </button>
                    ) : (
                      <span>{col.label}</span>
                    )}
                    <Spiega label={col.label} />
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.items.map((row, rowIdx) => (
                <tr key={rowIdx} className={st.row(rowIdx)}>
                  {visibleColumns.map((col) => (
                    <td key={col.key} className={st.td(col.isPrimary)}>
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={visibleColumns.length} className={st.empty}>
                    {query ? `Nessun risultato per «${query}»` : 'Nessun dato disponibile'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className={st.foot}>
          <label className="flex items-center gap-2">
            Elementi per pagina:
            <select
              value={size}
              onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}
              className={st.select}
            >
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div>{view.from}-{view.to} di {rows.length}</div>
          <div className="flex gap-1">
            <button type="button" aria-label="Prima pagina" onClick={() => setPage(1)} disabled={view.page === 1} className={st.nav}><ChevronsLeft size={16} /></button>
            <button type="button" aria-label="Pagina precedente" onClick={() => setPage(view.page - 1)} disabled={view.page === 1} className={st.nav}><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Pagina successiva" onClick={() => setPage(view.page + 1)} disabled={view.page === view.pages} className={st.nav}><ChevronRight size={16} /></button>
            <button type="button" aria-label="Ultima pagina" onClick={() => setPage(view.pages)} disabled={view.page === view.pages} className={st.nav}><ChevronsRight size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
};
