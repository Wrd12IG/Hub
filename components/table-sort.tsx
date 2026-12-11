'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { matchesQuery, nextSort, sortRows, type SortDir, type SortState, type SortValue } from '@/lib/table-sort';

/** `numeric` = primo clic decrescente (il più alto in cima); `first` forza la prima direzione (es. posizione: la migliore, cioè la più bassa, in cima). */
export type SortColumns<T> = Record<string, { value: (row: T) => SortValue; numeric?: boolean; first?: SortDir }>;

/**
 * Ordinamento (e ricerca, se servono i campi) per una tabella: `view` sono le righe da mostrare.
 * `search` elenca i campi in cui cercare; senza, la ricerca non filtra.
 */
export function useTableSort<T>(rows: readonly T[], columns: SortColumns<T>, opts: { initial?: SortState; search?: (row: T) => SortValue[] } = {}) {
    const [sort, setSort] = useState<SortState>(opts.initial ?? null);
    const [query, setQuery] = useState('');
    const view = useMemo(() => {
        const filtered = opts.search && query.trim() ? rows.filter((r) => matchesQuery(opts.search!(r), query)) : rows;
        return sort ? sortRows(filtered, columns[sort.key]?.value, sort.dir) : filtered.slice();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, sort, query]);
    const toggle = (key: string) => setSort((s) => nextSort(s, key, columns[key]?.first ?? !!columns[key]?.numeric));
    return { view, sort, toggle, query, setQuery };
}

/**
 * Contenuto cliccabile di un'intestazione: va DENTRO il <th>/<TableHead> esistente, così le classi della tabella restano.
 * Freccia piena sulla colonna ordinata, tenue sulle altre (compare al passaggio).
 */
export function SortButton({ label, sortKey, sort, onSort, align = 'left', className }: {
    label: React.ReactNode; sortKey: string; sort: SortState; onSort: (key: string) => void; align?: 'left' | 'right' | 'center'; className?: string;
}) {
    const active = sort?.key === sortKey;
    const Icon = !active ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown;
    return (
        <button
            type="button"
            onClick={() => onSort(sortKey)}
            className={cn(
                'group/sort inline-flex max-w-full items-center gap-1 rounded hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F0F0D]',
                align === 'right' && 'flex-row-reverse',
                active && 'text-foreground',
                className,
            )}
            title={active ? (sort!.dir === 'asc' ? 'Ordinato crescente: clicca per invertire' : 'Ordinato decrescente: clicca per invertire') : 'Ordina per questa colonna'}
        >
            <span className="truncate">{label}</span>
            <Icon aria-hidden className={cn('h-3.5 w-3.5 shrink-0', active ? 'opacity-100' : 'opacity-30 group-hover/sort:opacity-70')} />
        </button>
    );
}

/** aria-sort da mettere sul <th>. */
export function ariaSort(sort: SortState, key: string): 'ascending' | 'descending' | 'none' {
    return sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
}

/** Ricerca compatta per le tabelle che non hanno già un filtro sopra. */
export function TableSearch({ value, onChange, placeholder = 'Cerca…', count, total, className }: {
    value: string; onChange: (v: string) => void; placeholder?: string; count?: number; total?: number; className?: string;
}) {
    return (
        <div className={cn('flex items-center gap-3', className)}>
            <label className="relative w-full max-w-xs">
                <span className="sr-only">{placeholder}</span>
                <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    className="h-9 w-full rounded-[10px] border border-border bg-background pl-8 pr-8 text-sm placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                />
                {value && (
                    <button type="button" onClick={() => onChange('')} aria-label="Svuota la ricerca" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground">
                        <X className="h-3.5 w-3.5" />
                    </button>
                )}
            </label>
            {value && count !== undefined && total !== undefined && <span className="whitespace-nowrap text-xs text-muted-foreground">{count} di {total}</span>}
        </div>
    );
}
