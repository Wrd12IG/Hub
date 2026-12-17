'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useLayoutData } from '@/app/(app)/layout-context';
import { isAdminUser } from '@/lib/roles';

/*
 * Le sezioni dell'area Lavoro nella nuova interfaccia: lavagna, calendario (con le attività), calendari condivisi,
 * progetti, assenze. Progetti e assenze sono ancora le pagine classiche, dentro il nuovo contenitore.
 */
const SECTIONS = [
    { href: '/lavoro', label: 'Lavagna' },
    { href: '/calendario', label: 'Calendario' },
    { href: '/calendari', label: 'Calendari condivisi' },
    { href: '/projects', label: 'Progetti' },
    { href: '/admin/recurring-tasks', label: 'Task ricorrenti', recurring: true },
    { href: '/admin/recurring-projects', label: 'Progetti ricorrenti', recurring: true },
    { href: '/absences', label: 'Assenze' },
];

/** Chi crea task e progetti ricorrenti (amministratori o permesso «_create-recurring-projects»), come nel vecchio menu. */
function useCanRecurring(): boolean {
    const { currentUser, permissions } = useLayoutData();
    if (isAdminUser(currentUser)) return true;
    const role = (currentUser?.role || '').trim().toLowerCase();
    const key = Object.keys(permissions || {}).find((k) => k.trim().toLowerCase() === role);
    return !!key && (permissions[key] || []).includes('_create-recurring-projects');
}

export function LavoroNav({ className }: { className?: string }) {
    const pathname = usePathname();
    const canRecurring = useCanRecurring();
    return (
        <nav aria-label="Sezioni di Lavoro" className={cn('flex flex-wrap items-center gap-1', className)}>
            {SECTIONS.filter((s) => !('recurring' in s) || canRecurring).map((s) => {
                const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
                return (
                    <Link key={s.href} href={s.href} aria-current={active ? 'page' : undefined} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold leading-8', active ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]')}>{s.label}</Link>
                );
            })}
        </nav>
    );
}
