'use client';

import React from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/*
 * I filtri delle pagine nuove (Lavagna, Calendario, Clienti): un segmento «I miei / Tutta la squadra», tendine a pillola
 * con l'etichetta dentro («Persona · tutte»), interruttori con il pallino colorato. Tutti alti 36px, tutti tondi.
 */

export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div role="group" aria-label="Filtri" className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}

/** Due o tre scelte che si escludono, incollate in una sola pillola. */
export function Segmented({ options, value, onChange }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
    return (
        <span className="inline-flex h-9 items-center rounded-full border border-[#DEDAD0] bg-white p-0.5" role="group">
            {options.map((o) => (
                <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
                    className={cn('h-8 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]', value === o.value ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>
                    {o.label}
                </button>
            ))}
        </span>
    );
}

/** Una tendina a pillola: «Persona · tutte». Quando è impostata diventa scura, così si vede che filtra. */
export function PillSelect({ label, value, onChange, options, allLabel = 'tutti', className }: {
    label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; allLabel?: string; className?: string;
}) {
    const set = value !== '' && value !== 'all';
    const shown = set ? (options.find((o) => o.value === value)?.label ?? value) : allLabel;
    const allValue = options.some((o) => o.value === 'all') ? 'all' : '';
    const items = options.filter((o) => o.value !== 'all' && o.value !== '');
    const pill = cn('relative inline-flex h-9 cursor-pointer items-center rounded-full border pl-3 pr-8 text-[13px] focus-within:ring-[3px] focus-within:ring-[#FFD21F]/40', set ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white text-[#0F0F0D]', className);
    const inner = (
        <>
            <span className={cn('mr-1.5', set ? 'text-[#B8B5AC]' : 'text-[#5A5850]')}>{label}</span>
            <span className="max-w-[160px] truncate font-semibold">{shown}</span>
            <ChevronDown className={cn('pointer-events-none absolute right-2.5 h-4 w-4', set ? 'text-[#B8B5AC]' : 'text-[#5A5850]')} aria-hidden="true" />
        </>
    );
    // Elenchi corti: il menu del sistema. Elenchi lunghi (persone, clienti): menu con la ricerca per nome
    if (items.length <= 8) {
        return (
            <label className={pill}>
                {inner}
                <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                    <option value={allValue}>{allLabel}</option>
                    {items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
            </label>
        );
    }
    return <SearchPill pill={pill} inner={inner} label={label} value={value} onChange={onChange} items={items} allLabel={allLabel} allValue={allValue} />;
}

function SearchPill({ pill, inner, label, value, onChange, items, allLabel, allValue }: {
    pill: string; inner: React.ReactNode; label: string; value: string; onChange: (v: string) => void;
    items: { value: string; label: string }[]; allLabel: string; allValue: string;
}) {
    const [open, setOpen] = React.useState(false);
    const [q, setQ] = React.useState('');
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const found = q.trim() ? items.filter((o) => norm(o.label).includes(norm(q.trim()))) : items;
    const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };
    return (
        <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(''); }}>
            <PopoverTrigger asChild>
                <button type="button" aria-label={label} className={cn(pill, 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#FFD21F]/40')}>{inner}</button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0">
                <div className="flex items-center gap-2 border-b border-[#ECE9E1] px-3">
                    <Search className="h-4 w-4 shrink-0 text-[#77746B]" aria-hidden="true" />
                    <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cerca ${label.toLowerCase()}…`} aria-label={`Cerca ${label.toLowerCase()}`}
                        onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); pick(found[0].value); } }}
                        className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-[#8C897F]" />
                </div>
                <ul className="max-h-72 overflow-y-auto py-1" role="listbox" aria-label={label}>
                    {!q.trim() && (
                        <li><button type="button" role="option" aria-selected={value === allValue || value === ''} onClick={() => pick(allValue)}
                            className={cn('w-full px-3 py-2 text-left text-sm hover:bg-[#F3F1EA]', (value === allValue || value === '') && 'font-semibold')}>{allLabel}</button></li>
                    )}
                    {found.map((o) => (
                        <li key={o.value}><button type="button" role="option" aria-selected={value === o.value} onClick={() => pick(o.value)}
                            className={cn('w-full truncate px-3 py-2 text-left text-sm hover:bg-[#F3F1EA]', value === o.value && 'bg-[#FFF6D1] font-semibold')}>{o.label}</button></li>
                    ))}
                    {found.length === 0 && <li className="px-3 py-2 text-sm text-[#5A5850]">Nessun nome trovato.</li>}
                </ul>
            </PopoverContent>
        </Popover>
    );
}

/** Un interruttore con il pallino del suo colore: acceso pieno, spento sbiadito. */
export function Toggle({ on, onClick, color, children }: { on: boolean; onClick: () => void; color: string; children: React.ReactNode }) {
    return (
        <button type="button" onClick={onClick} aria-pressed={on}
            className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]', on ? 'border-[#DEDAD0] bg-white text-[#0F0F0D]' : 'border-dashed border-[#DEDAD0] bg-transparent text-[#8C897F]')}>
            <span className="h-2 w-2 rounded-full" style={{ background: on ? color : '#DEDAD0' }} />{children}
        </button>
    );
}

export function Divider() { return <span className="mx-1 h-5 w-px bg-[#DEDAD0]" aria-hidden="true" />; }

export function ResetLink({ onClick }: { onClick: () => void }) {
    return <button type="button" onClick={onClick} className="ml-1 text-[13px] font-semibold text-[#8A6A00] hover:underline">Azzera</button>;
}
