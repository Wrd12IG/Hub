'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useLayoutData } from '@/app/(app)/layout-context';
import { mansioneOf } from '@/lib/mansioni';
import { activeReportTab, isAdminRole, reportTabs } from '@/lib/report-nav';

/**
 * La barra comune della sezione Report. Con una sola scheda disponibile non si mostra: una barra con un solo
 * elemento non serve a muoversi, solo a occupare spazio.
 */
export function ReportSectionNav({ className }: { className?: string }) {
    const pathname = usePathname();
    const { currentUser, canViewFinancials } = useLayoutData();
    const tabs = reportTabs({ isAdmin: isAdminRole(currentUser?.role), canViewFinancials, isAccount: mansioneOf(currentUser) === 'Account' });
    if (tabs.length < 2) return null;
    const active = activeReportTab(pathname);

    return (
        <nav aria-label="Sezioni dei Report" className={cn('flex flex-wrap items-center gap-1', className)}>
            {tabs.map((t) => (
                <Link
                    key={t.key}
                    href={t.href}
                    aria-current={active === t.key ? 'page' : undefined}
                    className={cn(
                        'h-8 rounded-full px-3 text-[13px] font-semibold leading-8 transition-colors',
                        active === t.key ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]',
                    )}
                >
                    {t.label}
                </Link>
            ))}
        </nav>
    );
}
