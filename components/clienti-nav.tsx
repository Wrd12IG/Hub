'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

/*
 * Le sezioni dell'area Clienti: la lista dei clienti e tutti i brief insieme (/briefs, che nella nuova barra
 * laterale era rimasta senza voce). I brief di un solo cliente restano anche nella sua scheda.
 */
const SECTIONS = [
    { href: '/clienti', label: 'Tutti i clienti' },
    { href: '/briefs', label: 'Brief' },
];

export function ClientiNav({ className }: { className?: string }) {
    const pathname = usePathname();
    return (
        <nav aria-label="Sezioni di Clienti" className={cn('flex flex-wrap items-center gap-1', className)}>
            {SECTIONS.map((s) => {
                const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
                return (
                    <Link key={s.href} href={s.href} aria-current={active ? 'page' : undefined} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold leading-8', active ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]')}>{s.label}</Link>
                );
            })}
        </nav>
    );
}
