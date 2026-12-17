'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

/*
 * Le sezioni dell'area Contenuti nella nuova interfaccia. Il Piano è la pagina nuova; approvazioni, import, strategie
 * e la vista classica del piano (con l'editor completo: media, pubblicazione, approvazione) restano le pagine di prima.
 */
const SECTIONS = [
    { href: '/contenuti', label: 'Piano' },
    { href: '/editorial-plan/approvazioni', label: 'Approvazioni' },
    { href: '/social-strategies', label: 'Strategie' },
    { href: '/import-editorial', label: 'Importa' },
    { href: '/documents', label: 'Documenti e media', also: ['/assets'] },
    { href: '/editorial-plan', label: 'Vista classica', exact: true },
];

export function ContenutiNav({ className }: { className?: string }) {
    const pathname = usePathname();
    return (
        <nav aria-label="Sezioni di Contenuti" className={cn('flex flex-wrap items-center gap-1', className)}>
            {SECTIONS.map((s) => {
                const active = s.exact ? pathname === s.href : [s.href, ...(('also' in s && s.also) || [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
                return (
                    <Link key={s.href} href={s.href} aria-current={active ? 'page' : undefined} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold leading-8', active ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]')}>{s.label}</Link>
                );
            })}
        </nav>
    );
}
