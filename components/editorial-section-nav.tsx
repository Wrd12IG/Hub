'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { activeEditorialTab, editorialTabs } from '@/lib/editorial-nav';

/**
 * La barra comune delle pagine del Piano editoriale (Calendario, Genera con AI, Importa, Approvazioni).
 * Sono pagine vere, non schede dello stesso schermo: così ognuna ha il suo indirizzo e il tasto «indietro» funziona.
 */
export function EditorialSectionNav({ clientId, className }: { clientId?: string | null; className?: string }) {
    const pathname = usePathname();
    const active = activeEditorialTab(pathname);
    return (
        <nav aria-label="Sezioni del Piano editoriale" className={cn('flex flex-wrap items-center gap-1', className)}>
            {editorialTabs(clientId).map((t) => {
                const base = 'h-8 rounded-full px-3 text-[13px] font-semibold leading-8 transition-colors';
                if (!t.href) {
                    return (
                        <span key={t.key} aria-disabled="true" title={t.hint} className={cn(base, 'cursor-not-allowed text-[#B8B5AC]')}>
                            {t.label}
                        </span>
                    );
                }
                return (
                    <Link
                        key={t.key}
                        href={t.href}
                        aria-current={active === t.key ? 'page' : undefined}
                        className={cn(base, active === t.key ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]')}
                    >
                        {t.label}
                    </Link>
                );
            })}
        </nav>
    );
}
