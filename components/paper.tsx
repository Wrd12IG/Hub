'use client';

import React from 'react';
import { cn } from '@/lib/utils';

/*
 * I pezzi «carta» delle pagine nuove, per rifare le pagine classiche con la stessa grammatica di Lavoro, Clienti e
 * Calendario: intestazione (riga piccola sopra, titolo grande, una frase sotto, azioni a destra), sezioni bianche col
 * bordo #DEDAD0, riquadri numerici neutri, stato vuoto con una frase che dice cosa fare.
 */

export function PaperPage({ children, className, wide = true }: { children: React.ReactNode; className?: string; wide?: boolean }) {
    return <div className={cn('flex w-full flex-col gap-6 text-[#0F0F0D]', wide ? '' : 'max-w-5xl', className)}>{children}</div>;
}

export function PaperHeader({ eyebrow, title, description, actions, className }: {
    eyebrow?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string;
}) {
    return (
        <header className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
            <div className="flex min-w-0 flex-col gap-1.5">
                {eyebrow && <span className="text-[13px] text-[#77746B]">{eyebrow}</span>}
                <h1 className="text-[30px] font-semibold leading-[1.15] tracking-[-0.8px] text-[#0F0F0D]">{title}</h1>
                {description && <p className="max-w-3xl text-sm leading-relaxed text-[#5A5850]">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

/** Una sezione bianca con titolo e, se serve, azioni a destra. `flush` toglie il padding (per le tabelle). */
export function PaperSection({ title, description, actions, children, flush, className, id }: {
    title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; flush?: boolean; className?: string; id?: string;
}) {
    return (
        <section id={id} className={cn('rounded-[14px] border border-[#DEDAD0] bg-white', className)}>
            {(title || actions) && (
                <div className={cn('flex flex-wrap items-center justify-between gap-3 px-5 pt-4', flush ? 'pb-4 border-b border-[#ECE9E1]' : 'pb-1')}>
                    <div className="min-w-0">
                        {title && <h2 className="text-base font-semibold text-[#0F0F0D]">{title}</h2>}
                        {description && <p className="mt-0.5 text-[13px] text-[#5A5850]">{description}</p>}
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                </div>
            )}
            <div className={flush ? '' : 'p-5 pt-3'}>{children}</div>
        </section>
    );
}

/** Un numero grande con l'etichetta sopra e una riga piccola sotto. */
export function StatTile({ label, value, sub, tone }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; tone?: 'good' | 'bad' }) {
    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-[#DEDAD0] bg-white p-4">
            <span className="text-sm text-[#5A5850]">{label}</span>
            <span className={cn('truncate text-2xl font-semibold leading-none tracking-tight', tone === 'good' ? 'text-[#1F8A5B]' : tone === 'bad' ? 'text-[#C4442A]' : 'text-[#0F0F0D]')}>{value}</span>
            {sub && <span className="text-[13px] text-[#77746B]">{sub}</span>}
        </div>
    );
}

export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div className={cn('grid grid-cols-2 gap-3 md:grid-cols-4', className)}>{children}</div>;
}

export function PaperEmpty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-[#5A5850]">
            <p className="max-w-md">{children}</p>
            {action}
        </div>
    );
}

/** Bottoni: primario giallo, secondario bianco col bordo carta. */
export const paperBtn = {
    primary: 'inline-flex h-9 items-center gap-2 rounded-full bg-[#FFD21F] px-4 text-[13px] font-semibold text-[#0F0F0D] transition-colors hover:bg-[#F5C400] disabled:opacity-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#0F0F0D]',
    secondary: 'inline-flex h-9 items-center gap-2 rounded-full border border-[#DEDAD0] bg-white px-4 text-[13px] font-semibold text-[#0F0F0D] transition-colors hover:border-[#B8B5AC] disabled:opacity-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]',
    icon: 'inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DEDAD0] bg-white text-[#5A5850] transition-colors hover:border-[#B8B5AC] hover:text-[#0F0F0D] disabled:opacity-50',
} as const;

/** Classi per tabelle carta: intestazioni piccole grigie, righe divise da #ECE9E1. */
export const paperTable = {
    table: 'w-full border-collapse text-sm',
    th: 'px-5 py-3 text-left text-[12px] font-semibold text-[#3F3D37] bg-[#F3F1EA] border-b border-[#DEDAD0]',
    tr: 'border-t border-[#ECE9E1]',
    td: 'px-5 py-3 align-middle',
} as const;
