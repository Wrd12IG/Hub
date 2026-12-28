'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useLayoutData } from '@/app/(app)/layout-context';
import { canSeeSiti, SITI_TABS } from '@/lib/siti';

/** La barra della sezione Siti (solo per chi la vede: lib/siti.ts). */
export function SitiNav({ className }: { className?: string }) {
    const pathname = usePathname();
    const { currentUser } = useLayoutData();
    if (!canSeeSiti(currentUser)) return null;
    return (
        <nav aria-label="Sezioni dei Siti" className={cn('flex flex-wrap items-center gap-1', className)}>
            {SITI_TABS.map((t) => {
                const on = pathname === t.href || (t.href !== '/siti' && pathname.startsWith(`${t.href}/`));
                return (
                    <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined}
                        className={cn('h-8 rounded-full px-3 text-[13px] font-semibold leading-8 transition-colors', on ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:bg-[#ECE9E1] hover:text-[#0F0F0D]')}>
                        {t.label}
                    </Link>
                );
            })}
        </nav>
    );
}
