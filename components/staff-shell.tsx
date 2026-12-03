'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Bell, Search } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useCommandMenu } from '@/components/command-menu';
import { AREAS, NUOVA_INTERFACCIA_KEY, areaOf, visibleAreas, type Area } from '@/lib/nuova-interfaccia';
import { isAdminUser } from '@/lib/roles';
import type { RolePermissions } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { NotificationCenter } from '@/components/notification-center';
import { LavoroNav } from '@/components/lavoro-nav';

/*
 * La nuova interfaccia dello staff: sidebar scura a sei aree (+ Cruscotto in testa) e tema «carta» a destra.
 * I colori sono quelli dei mockup: Ink #141518, Graphite #2B2D33, Paper #F3F1EB, Amber #F5C518, bordo #DCD8CE.
 * Dentro, le pagine dell'Hub continuano a usare i loro token (bg-card, text-muted-foreground…): qui si ridefiniscono
 * sul contenitore in versione chiara, così una pagina vecchia dentro la nuova shell resta leggibile.
 */

const TONE: Record<Area['tone'], string> = { amber: '#F5C518', blue: '#2E63E8', violet: '#7B4FE0', neutral: '#B9BBC2' };

const ICONS: Record<Area['id'], React.ReactNode> = {
    cruscotto: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="11" width="8" height="10" rx="2" /><rect x="3" y="14" width="8" height="7" rx="2" /></>,
    oggi: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    clienti: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><circle cx="17" cy="9" r="3" /><path d="M16 14.5c3 0 5.5 1.8 5.5 5" /></>,
    lavoro: <><path d="M9 11l2 2 4-4" /><rect x="3" y="4" width="18" height="16" rx="3" /></>,
    contenuti: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
    report: <><path d="M4 19V11M10 19V5M16 19v-8M22 19H2" /></>,
    admin: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
};

/** Token chiari («carta») per i componenti shadcn dentro la shell: le pagine vecchie restano leggibili. */
const PAPER_TOKENS: React.CSSProperties = {
    ['--background' as any]: '40 25% 94%', ['--foreground' as any]: '225 9% 9%',
    ['--card' as any]: '0 0% 100%', ['--card-foreground' as any]: '225 9% 9%',
    ['--popover' as any]: '0 0% 100%', ['--popover-foreground' as any]: '225 9% 9%',
    ['--muted' as any]: '40 20% 90%', ['--muted-foreground' as any]: '225 6% 39%',
    ['--accent' as any]: '40 20% 90%', ['--accent-foreground' as any]: '225 9% 9%',
    ['--border' as any]: '39 17% 84%', ['--input' as any]: '39 17% 84%', ['--ring' as any]: '47 91% 53%',
    ['--primary' as any]: '47 91% 53%', ['--primary-foreground' as any]: '225 9% 9%',
    ['--secondary' as any]: '40 20% 90%', ['--secondary-foreground' as any]: '225 9% 9%',
    colorScheme: 'light',
};

function rolePermissions(role: string | undefined, perms: RolePermissions): string[] {
    const normalized = (role || '').trim().toLowerCase();
    const key = Object.keys(perms).find((k) => k.trim().toLowerCase() === normalized);
    return key ? perms[key] : [];
}

/** Legge e cambia l'interruttore «nuova interfaccia su tutte le pagine». */
export function useNuovaInterfacciaSwitch(): [boolean, (on: boolean) => void, boolean] {
    const [on, setOn] = useState(false);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        try { setOn(window.localStorage.getItem(NUOVA_INTERFACCIA_KEY) === '1'); } catch { /* storage non disponibile */ }
        setReady(true);
    }, []);
    const set = useCallback((v: boolean) => {
        setOn(v);
        try { if (v) window.localStorage.setItem(NUOVA_INTERFACCIA_KEY, '1'); else window.localStorage.removeItem(NUOVA_INTERFACCIA_KEY); } catch { /* idem */ }
    }, []);
    return [on, set, ready];
}

export function StaffShell({ children, switchOn, onSwitch }: { children: React.ReactNode; switchOn: boolean; onSwitch: (on: boolean) => void }) {
    const pathname = usePathname();
    const { currentUser, permissions, notifications } = useLayoutData();
    const { setOpen } = useCommandMenu();
    const { resolvedTheme } = useTheme();

    // La nuova interfaccia è chiara per scelta: mentre è montata toglie la classe «dark» dall'html (le classi dark: delle
    // pagine vecchie altrimenti si accenderebbero sopra la carta) e la rimette uscendo, senza toccare la preferenza salvata.
    useEffect(() => {
        const html = document.documentElement;
        const wasDark = html.classList.contains('dark');
        html.classList.remove('dark');
        html.style.colorScheme = 'light';
        return () => { if (wasDark || resolvedTheme === 'dark') html.classList.add('dark'); html.style.colorScheme = ''; };
    }, [resolvedTheme]);

    const areas = useMemo(
        () => visibleAreas({ isAdmin: isAdminUser(currentUser), permissions: rolePermissions(currentUser?.role, permissions) }),
        [currentUser, permissions],
    );
    const active = areaOf(pathname);
    const unread = notifications.filter((n) => !n.isRead).length;
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

    return (
        <div className="font-instrument flex min-h-screen w-full text-[#141518]" style={PAPER_TOKENS}>
            <nav aria-label="Aree" className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col gap-1 bg-[#141518] px-3 py-[18px] text-[#F3F1EB]">
                <div className="flex items-center justify-between px-2.5 pb-4 pt-1.5">
                    <Link href="/cruscotto" className="text-base font-bold tracking-tight">W<span className="text-[#F5C518]">[r]</span>Digital</Link>
                    <span className="text-[11px] font-semibold text-[#7E818A]">HUB</span>
                </div>
                <button
                    type="button" onClick={() => setOpen(true)}
                    className="mb-3 flex h-10 items-center justify-between rounded-[10px] border border-[#2B2D33] bg-[#1C1E23] px-3 text-[13px] text-[#B9BBC2] hover:bg-[#23252B] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]"
                >
                    <span className="flex items-center gap-2"><Search className="h-[15px] w-[15px]" />Cerca o fai</span>
                    <kbd className="font-instrument text-[11px] text-[#7E818A]">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
                </button>
                {areas.map((a) => {
                    const isActive = active === a.id;
                    return (
                        <Link
                            key={a.id} href={a.href} aria-current={isActive ? 'page' : undefined}
                            className={cn(
                                'flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]',
                                isActive ? 'bg-[#2B2D33] font-semibold text-white' : 'font-medium text-[#B9BBC2] hover:bg-[#1C1E23] hover:text-white',
                            )}
                        >
                            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={TONE[a.tone]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[a.id]}</svg>
                            {a.label}
                        </Link>
                    );
                })}

                <div className="mt-auto flex flex-col gap-3">
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-xs text-[#B9BBC2] hover:bg-[#1C1E23]">
                        <span>Nuova interfaccia ovunque</span>
                        <input
                            type="checkbox" checked={switchOn} onChange={(e) => onSwitch(e.target.checked)}
                            className="h-4 w-4 accent-[#F5C518]" aria-label="Usa la nuova interfaccia su tutte le pagine"
                        />
                    </label>
                    <div className="flex items-center gap-2.5 px-2.5 py-2">
                        <Avatar className="h-[30px] w-[30px]"><AvatarImage src={getUserAvatar(currentUser)} alt="" /><AvatarFallback className="bg-[#F5C518] text-[11px] font-bold text-[#141518]">{getInitials(currentUser?.name ?? '?')}</AvatarFallback></Avatar>
                        <span className="flex min-w-0 flex-col">
                            <span className="truncate text-[13px] font-semibold">{currentUser?.name}</span>
                            <span className="truncate text-[11px] text-[#7E818A]">{currentUser?.role}</span>
                        </span>
                        {/* Le notifiche si leggono da qui: la campanella apre il pannello (stesso dell'interfaccia classica) */}
                        <NotificationCenter
                            trigger={
                                <button
                                    type="button"
                                    className="relative ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#B9BBC2] hover:bg-white/10 hover:text-white"
                                    aria-label={unread > 0 ? `${unread} notifiche non lette` : 'Notifiche'}
                                    title={unread > 0 ? `${unread} notifiche non lette` : 'Notifiche'}
                                >
                                    <Bell className={cn('h-4 w-4', unread > 0 && 'text-[#F5C518]')} />
                                    {unread > 0 && (
                                        <span className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F5C518] px-1 text-[10px] font-bold text-[#141518]">
                                            {unread > 99 ? '99+' : unread}
                                        </span>
                                    )}
                                </button>
                            }
                        />
                    </div>
                </div>
            </nav>

            <main className={cn('min-w-0 flex-1 bg-[#F3F1EB]', !(['/cruscotto', '/oggi', '/clienti', '/lavoro', '/calendario', '/calendari'].includes(pathname) || pathname.startsWith('/clienti/')) && 'p-6 pb-24')}>
                {/* Le pagine classiche dell'area Lavoro (Progetti, Assenze, Elenco) non hanno il menu delle sezioni: glielo mette il contenitore */}
                {['/projects', '/absences', '/tasks'].some((p) => pathname === p || pathname.startsWith(`${p}/`)) && <LavoroNav className="mb-4" />}
                {children}
            </main>
        </div>
    );
}

export { AREAS };
