'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Bell, ChevronDown, MessageCircle, MessageSquare, Moon, Search, Sun } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { needsReply, puoVedereInboxWhatsapp } from '@/lib/whatsapp/view';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useCommandMenu } from '@/components/command-menu';
import { hidesReports, hidesTimeReport, isReportPath } from '@/lib/report-access';
import { canSeeSiti } from '@/lib/siti';
import { QuickActions } from '@/components/quick-actions';
import { mansioneOf } from '@/lib/mansioni';
import { AREAS, NUOVA_INTERFACCIA_KEY, switchOnFromStorage, areaOf, visibleAreas, type Area } from '@/lib/nuova-interfaccia';
import { isAdminUser } from '@/lib/roles';
import type { RolePermissions } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { NotificationCenter } from '@/components/notification-center';
import { LavoroNav } from '@/components/lavoro-nav';
import { ContenutiNav } from '@/components/contenuti-nav';
import { ClientiNav } from '@/components/clienti-nav';

/*
 * La nuova interfaccia dello staff: sidebar scura a sei aree (+ Cruscotto in testa) e tema «carta» a destra.
 * I colori sono quelli dei mockup: Ink #0F0F0D, Graphite #2A2A26, Paper #F3F1EA, Amber #FFD21F, bordo #DEDAD0.
 * Dentro, le pagine dell'Hub continuano a usare i loro token (bg-card, text-muted-foreground…): qui si ridefiniscono
 * sul contenitore in versione chiara, così una pagina vecchia dentro la nuova shell resta leggibile.
 */

/** Voci sotto un'area della sidebar, visibili quando si è dentro l'area. */
const SUBMENU: Partial<Record<Area['id'], { href: string; label: string; match: string[] }[]>> = {
    lavoro: [
        { href: '/lavoro', label: 'Task', match: ['/lavoro', '/tasks', '/projects'] },
        { href: '/calendario', label: 'Calendario', match: ['/calendario', '/calendari', '/calendar', '/absences'] },
    ],
};

const TONE: Record<Area['tone'], string> = { amber: '#FFD21F', blue: '#2E63E8', violet: '#7B4FE0', neutral: '#B8B5AC' };

const ICONS: Record<Area['id'], React.ReactNode> = {
    cruscotto: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="11" width="8" height="10" rx="2" /><rect x="3" y="14" width="8" height="7" rx="2" /></>,
    oggi: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    clienti: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><circle cx="17" cy="9" r="3" /><path d="M16 14.5c3 0 5.5 1.8 5.5 5" /></>,
    ricerca: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5M8.5 11h5M11 8.5v5" /></>,
    lavoro: <><path d="M9 11l2 2 4-4" /><rect x="3" y="4" width="18" height="16" rx="3" /></>,
    contenuti: <><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
    formati: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 9h6v12M9 9h12" /></>,
    report: <><path d="M4 19V11M10 19V5M16 19v-8M22 19H2" /></>,
    siti: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z" /></>,
    admin: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
};

/** Token chiari («carta») per i componenti shadcn dentro la shell: le pagine vecchie restano leggibili. */
const PAPER_TOKENS: React.CSSProperties = {
    ['--background' as any]: '47 27% 93%', ['--foreground' as any]: '60 7% 5%',
    ['--card' as any]: '0 0% 100%', ['--card-foreground' as any]: '60 7% 5%',
    ['--popover' as any]: '0 0% 100%', ['--popover-foreground' as any]: '60 7% 5%',
    ['--muted' as any]: '45 18% 89%', ['--muted-foreground' as any]: '48 6% 33%',
    ['--accent' as any]: '45 18% 89%', ['--accent-foreground' as any]: '60 7% 5%',
    ['--border' as any]: '43 18% 84%', ['--input' as any]: '43 18% 84%', ['--ring' as any]: '48 100% 56%',
    ['--primary' as any]: '48 100% 56%', ['--primary-foreground' as any]: '60 7% 5%',
    ['--secondary' as any]: '45 18% 89%', ['--secondary-foreground' as any]: '60 7% 5%',
    colorScheme: 'light',
};

/** Gli stessi token in versione scura, per il «Tema scuro» della nuova interfaccia (i colori fissi delle pagine nuove
 * li rimappa app/globals.css sotto html[data-paper-theme="dark"]). */
const PAPER_TOKENS_DARK: React.CSSProperties = {
    ['--background' as any]: '60 6% 7%', ['--foreground' as any]: '47 27% 93%',
    ['--card' as any]: '60 6% 10%', ['--card-foreground' as any]: '47 27% 93%',
    ['--popover' as any]: '60 6% 10%', ['--popover-foreground' as any]: '47 27% 93%',
    ['--muted' as any]: '60 5% 16%', ['--muted-foreground' as any]: '45 6% 61%',
    ['--accent' as any]: '60 5% 16%', ['--accent-foreground' as any]: '47 27% 93%',
    ['--border' as any]: '60 5% 19%', ['--input' as any]: '60 5% 19%', ['--ring' as any]: '48 100% 56%',
    ['--primary' as any]: '48 100% 56%', ['--primary-foreground' as any]: '60 7% 5%',
    ['--secondary' as any]: '60 5% 16%', ['--secondary-foreground' as any]: '47 27% 93%',
    colorScheme: 'dark',
};

/** Tema della nuova interfaccia, per persona e browser: 'dark' = scuro, altrimenti chiaro (il default). */
const PAPER_THEME_KEY = 'hub:paper-theme';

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
        setOn(switchOnFromStorage());
        setReady(true);
    }, []);
    const set = useCallback((v: boolean) => {
        setOn(v);
        try { window.localStorage.setItem(NUOVA_INTERFACCIA_KEY, v ? '1' : '0'); } catch { /* storage non disponibile */ }
    }, []);
    return [on, set, ready];
}

export function StaffShell({ children, switchOn, onSwitch }: { children: React.ReactNode; switchOn: boolean; onSwitch: (on: boolean) => void }) {
    const pathname = usePathname();
    const { currentUser, permissions, notifications } = useLayoutData();
    const { setOpen } = useCommandMenu();
    const { resolvedTheme } = useTheme();

    const [paperDark, setPaperDark] = useState(false);
    // Finestre e menu si aprono fuori dal contenitore (portal): data-paper-ui su <html> dà loro lo stile carta (app/globals.css)
    useEffect(() => {
        document.documentElement.setAttribute('data-paper-ui', '');
        return () => document.documentElement.removeAttribute('data-paper-ui');
    }, []);
    useEffect(() => { try { setPaperDark(window.localStorage.getItem(PAPER_THEME_KEY) === 'dark'); } catch { /* storage non disponibile */ } }, []);
    const toggleDark = () => setPaperDark((d) => { try { window.localStorage.setItem(PAPER_THEME_KEY, d ? 'light' : 'dark'); } catch { /* idem */ } return !d; });

    // La nuova interfaccia ha il suo tema (chiaro di default, scuro col bottone in fondo alla sidebar), indipendente da
    // quello della classica: mentre è montata decide lei la classe «dark» sull'html e la rimette com'era uscendo.
    useEffect(() => {
        const html = document.documentElement;
        const wasDark = html.classList.contains('dark');
        html.classList.toggle('dark', paperDark);
        html.style.colorScheme = paperDark ? 'dark' : 'light';
        html.dataset.paperTheme = paperDark ? 'dark' : 'light';
        return () => { html.classList.toggle('dark', wasDark || resolvedTheme === 'dark'); html.style.colorScheme = ''; delete html.dataset.paperTheme; };
    }, [resolvedTheme, paperDark]);

    const areas = useMemo(
        () => visibleAreas({ isAdmin: isAdminUser(currentUser), permissions: rolePermissions(currentUser?.role, permissions) })
            .filter((a) => !(a.id === 'report' && hidesReports(currentUser)))
            // Le account vedono Andamento clienti (solo i loro): l'area Report c'è anche senza il permesso dei report completi
            .concat(mansioneOf(currentUser) === 'Account' && !isAdminUser(currentUser) && !visibleAreas({ isAdmin: false, permissions: rolePermissions(currentUser?.role, permissions) }).some((a) => a.id === 'report')
                ? AREAS.filter((a) => a.id === 'report').map((a) => ({ ...a, href: '/andamento-clienti' }))
                : [])
            // Le Account non hanno «Ore e team»: la voce Report le porta ad Andamento clienti
            .map((a) => (a.id === 'report' && hidesTimeReport(currentUser) ? { ...a, href: '/andamento-clienti' } : a))
            // Sezioni personali (Siti): solo a chi è in elenco
            .concat(AREAS.filter((a) => a.personal && a.id === 'siti' && canSeeSiti(currentUser)))
            .sort((x, y) => AREAS.findIndex((a) => a.id === x.id) - AREAS.findIndex((a) => a.id === y.id)),
        [currentUser, permissions],
    );
    const active = areaOf(pathname, areas);
    const unread = notifications.filter((n) => !n.isRead).length;
    const unreadChat = (notifications ?? []).filter((n) => !n.isRead && n.link?.includes('/chat?conversationId=')).length;
    // Conversazioni WhatsApp da rispondere (solo per chi vede l'Inbox)
    const [waUnread, setWaUnread] = useState(0);
    const vedeWhatsapp = puoVedereInboxWhatsapp(currentUser?.role);
    useEffect(() => {
        if (!vedeWhatsapp) { setWaUnread(0); return; }
        // Il numero accanto a WhatsApp: le conversazioni da rispondere (ultimo messaggio del cliente, nessuno l'ha gestita)
        return onSnapshot(query(collection(db, 'waConversations'), where('lastDirection', '==', 'in')), (s) => setWaUnread(s.docs.filter((d) => needsReply(d.data())).length), () => setWaUnread(0));
    }, [vedeWhatsapp]);
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

    return (
        <div className="font-instrument flex min-h-screen w-full text-[#0F0F0D]" style={paperDark ? PAPER_TOKENS_DARK : PAPER_TOKENS}>
            <nav aria-label="Aree" data-paper-sidebar className="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col gap-1 bg-[#0F0F0D] px-3 py-[18px] text-[#F3F1EA]">
                <div className="flex items-center justify-between px-2.5 pb-4 pt-1.5">
                    <Link href="/cruscotto" className="text-base font-bold tracking-tight">W<span className="text-[#FFD21F]">[r]</span>Digital</Link>
                    <span className="text-[11px] font-semibold text-[#77746B]">HUB</span>
                </div>
                <button
                    type="button" onClick={() => setOpen(true)}
                    className="mb-3 flex h-10 items-center justify-between rounded-[10px] border border-[#2A2A26] bg-[#1C1C19] px-3 text-[13px] text-[#B8B5AC] hover:bg-[#232320] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]"
                >
                    <span className="flex items-center gap-2"><Search className="h-[15px] w-[15px]" />Cerca o fai</span>
                    <kbd className="font-instrument text-[11px] text-[#77746B]">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
                </button>
                {areas.map((a) => {
                    const isActive = active === a.id;
                    const sub = SUBMENU[a.id];
                    return (
                        <React.Fragment key={a.id}>
                            <Link
                                href={a.href} aria-current={isActive && !sub ? 'page' : undefined}
                                className={cn(
                                    'flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]',
                                    isActive ? 'bg-[#2A2A26] font-semibold text-white' : 'font-medium text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white',
                                )}
                            >
                                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={TONE[a.tone]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[a.id]}</svg>
                                {a.label}
                                {sub && <ChevronDown className={cn('ml-auto h-4 w-4 text-[#77746B] transition-transform', isActive && 'rotate-180')} aria-hidden="true" />}
                            </Link>
                            {/* Sotto-menu dell'area (Lavoro: Task e Calendario), aperto quando si è dentro l'area */}
                            {sub && isActive && (
                                <div className="mb-1 ml-[22px] flex flex-col gap-0.5 border-l border-[#2A2A26] pl-3">
                                    {sub.map((item) => {
                                        const on = item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`) || pathname.startsWith(`${m}?`));
                                        return (
                                            <Link key={item.href} href={item.href} aria-current={on ? 'page' : undefined}
                                                className={cn('flex h-8 items-center rounded-[8px] px-2.5 text-[13px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]', on ? 'font-semibold text-white' : 'text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white')}>
                                                {item.label}
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </React.Fragment>
                    );
                })}

                <div className="mt-auto flex flex-col gap-3">
                    {/* WhatsApp dei clienti: in prova, solo per chi amministra (lib/whatsapp/view.ts) */}
                    {vedeWhatsapp && (
                        <Link
                            href="/whatsapp" aria-current={pathname === '/whatsapp' ? 'page' : undefined}
                            className={cn(
                                'flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]',
                                pathname === '/whatsapp' ? 'bg-[#2A2A26] font-semibold text-white' : 'font-medium text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white',
                            )}
                        >
                            <MessageCircle className="h-[18px] w-[18px] text-[#25A35A]" aria-hidden="true" />
                            WhatsApp
                            {waUnread > 0 && <span className="ml-auto inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-[#25A35A] px-1.5 text-[11px] font-bold text-white">{waUnread > 99 ? '99+' : waUnread}</span>}
                        </Link>
                    )}
                    {/* La chat del team: la pagina classica dentro il nuovo contenitore */}
                    <Link
                        href="/chat" aria-current={pathname === '/chat' ? 'page' : undefined}
                        className={cn(
                            'flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]',
                            pathname === '/chat' ? 'bg-[#2A2A26] font-semibold text-white' : 'font-medium text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white',
                        )}
                    >
                        <MessageSquare className="h-[18px] w-[18px] text-[#1F8A5B]" aria-hidden="true" />
                        Chat
                        {unreadChat > 0 && <span className="ml-auto inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-[#1F8A5B] px-1.5 text-[11px] font-bold text-white">{unreadChat > 99 ? '99+' : unreadChat}</span>}
                    </Link>
                    <button
                        type="button" onClick={toggleDark} aria-pressed={paperDark}
                        className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-xs text-[#B8B5AC] hover:bg-[#1C1C19] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]"
                    >
                        <span>{paperDark ? 'Tema chiaro' : 'Tema scuro'}</span>
                        {paperDark ? <Sun className="h-4 w-4 text-[#FFD21F]" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <div className="flex items-center gap-2.5 px-2.5 py-2">
                        <Avatar className="h-[30px] w-[30px]"><AvatarImage src={getUserAvatar(currentUser)} alt="" /><AvatarFallback className="bg-[#FFD21F] text-[11px] font-bold text-[#0F0F0D]">{getInitials(currentUser?.name ?? '?')}</AvatarFallback></Avatar>
                        <span className="flex min-w-0 flex-col">
                            <span className="truncate text-[13px] font-semibold">{currentUser?.name}</span>
                            <span className="truncate text-[11px] text-[#77746B]">{currentUser?.role}</span>
                        </span>
                        {/* Le notifiche si leggono da qui: la campanella apre il pannello (stesso dell'interfaccia classica) */}
                        <NotificationCenter
                            trigger={
                                <button
                                    type="button"
                                    className="relative ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#B8B5AC] hover:bg-white/10 hover:text-white"
                                    aria-label={unread > 0 ? `${unread} notifiche non lette` : 'Notifiche'}
                                    title={unread > 0 ? `${unread} notifiche non lette` : 'Notifiche'}
                                >
                                    <Bell className={cn('h-4 w-4', unread > 0 && 'text-[#FFD21F]')} />
                                    {unread > 0 && (
                                        <span className="absolute -right-1 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#FFD21F] px-1 text-[10px] font-bold text-[#0F0F0D]">
                                            {unread > 99 ? '99+' : unread}
                                        </span>
                                    )}
                                </button>
                            }
                        />
                    </div>
                </div>
            </nav>

            <main data-paper-main className={cn('min-w-0 flex-1 bg-[#F3F1EA]', !(['/cruscotto', '/oggi', '/clienti', '/lavoro', '/contenuti', '/calendario', '/calendari', '/briefs', '/chat', '/whatsapp'].includes(pathname) || pathname.startsWith('/clienti/')) && 'p-6 pb-24')}>
                {/* Le pagine classiche dell'area Lavoro (Progetti, Assenze, Elenco) non hanno il menu delle sezioni: glielo mette il contenitore */}
                {['/projects', '/absences', '/tasks', '/admin/recurring-tasks', '/admin/recurring-projects'].some((p) => pathname === p || pathname.startsWith(`${p}/`)) && <LavoroNav className="mb-4" />}
                {['/documents', '/assets'].some((p) => pathname === p || pathname.startsWith(`${p}/`)) && <ContenutiNav className="mb-4" />}
                {pathname === '/briefs' && <ClientiNav className="px-6 pt-6" />}
                {hidesReports(currentUser) && isReportPath(pathname)
                    ? <div className="p-8 text-sm text-[#5A5850]">I report dei clienti non sono nel tuo spazio. <Link href="/oggi" className="font-semibold text-[#8A6A00] hover:underline">Torna a Oggi</Link></div>
                    : hidesTimeReport(currentUser) && (pathname === '/reports' || pathname.startsWith('/reports/'))
                        ? <div className="p-8 text-sm text-[#5A5850]">«Ore e team» non è nel tuo spazio: i tuoi report sono i KPI dei clienti che segui. <Link href="/andamento-clienti" className="font-semibold text-[#8A6A00] hover:underline">Vai ad Andamento clienti</Link></div>
                        : children}
            <QuickActions onSearch={() => setOpen(true)} />
            </main>
        </div>
    );
}

export { AREAS };
