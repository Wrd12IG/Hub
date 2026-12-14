'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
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
    return (
        <label className={cn('relative inline-flex h-9 cursor-pointer items-center rounded-full border pl-3 pr-8 text-[13px] focus-within:ring-[3px] focus-within:ring-[#FFD21F]/40', set ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white text-[#0F0F0D]', className)}>
            <span className={cn('mr-1.5', set ? 'text-[#B8B5AC]' : 'text-[#5A5850]')}>{label}</span>
            <span className="max-w-[160px] truncate font-semibold">{shown}</span>
            <ChevronDown className={cn('pointer-events-none absolute right-2.5 h-4 w-4', set ? 'text-[#B8B5AC]' : 'text-[#5A5850]')} aria-hidden="true" />
            <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                <option value={options.some((o) => o.value === 'all') ? 'all' : ''}>{allLabel}</option>
                {options.filter((o) => o.value !== 'all' && o.value !== '').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        </label>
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
