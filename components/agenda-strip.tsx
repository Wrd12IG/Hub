'use client';

import React from 'react';
import Link from 'next/link';
import { useLayoutData } from '@/app/(app)/layout-context';
import { agendaNext, agendaToday, type AgendaItem } from '@/lib/agenda';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';

/** Chiave in localStorage: '0' = striscia chiusa (si ricorda per persona e browser). */
const OPEN_KEY = 'hub:agenda-strip:open';

/*
 * «In agenda»: le attività del calendario (riunioni, appuntamenti, giornate dal cliente) di oggi e dei prossimi giorni,
 * per la persona scelta (solo le sue: i calendari condivisi stanno nel Calendario) o per tutti. Si chiude a tendina.
 */
export function AgendaStrip({ now, userId, days = 7, compact = false, className }: { now: Date; userId: string | null; days?: number; compact?: boolean; className?: string }) {
    const { calendarActivities, users, clientsById } = useLayoutData();
    const usersById = React.useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const { calendars } = useSharedCalendars();
    const calById = React.useMemo(() => Object.fromEntries(calendars.map((c) => [c.id, c])), [calendars]);
    const today = agendaToday(calendarActivities, now, userId, { includeShared: false });
    const next = agendaNext(calendarActivities, now, days, userId, { includeShared: false });
    const [open, setOpen] = React.useState(true);
    React.useEffect(() => { try { setOpen(window.localStorage.getItem(OPEN_KEY) !== '0'); } catch { /* storage non disponibile */ } }, []);
    const toggle = () => { setOpen((v) => { try { window.localStorage.setItem(OPEN_KEY, v ? '0' : '1'); } catch { /* idem */ } return !v; }); };
    const summary = today.length === 0 && next.length === 0 ? 'niente in agenda' : [today.length ? `${today.length} oggi` : null, next.length ? `${next.length} nei prossimi ${days} giorni` : null].filter(Boolean).join(' · ');
    const fmtDay = (iso: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric' }).format(new Date(iso)).replace('.', '');

    const row = (a: AgendaItem, showDay: boolean) => {
        const people = a.userIds.map((id) => usersById[id]).filter(Boolean);
        const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
        return (
            <li key={a.id} className="flex items-center gap-3 py-1.5">
                <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: a.color ?? '#B8B5AC' }} aria-hidden="true" />
                <span className="w-[88px] shrink-0 text-xs font-semibold text-[#5A5850]">{showDay ? `${fmtDay(a.startIso)} · ` : ''}{a.when}</span>
                <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{a.title}</span>{a.calendarId && calById[a.calendarId] && <span className="shrink-0 rounded px-1.5 text-[11px] font-semibold" style={{ background: `${calById[a.calendarId].color ?? '#B8B5AC'}33`, color: '#0F0F0D' }}>{calById[a.calendarId].name}</span>}</span>
                    {(clients.length > 0 || a.notes) && <span className="truncate text-xs text-[#5A5850]">{clients.join(', ')}{clients.length && a.notes ? ' · ' : ''}{a.notes ?? ''}</span>}
                </span>
                {people.length > 0 && (!userId || people.length > 1) && (
                    <span className="ml-auto flex shrink-0 -space-x-1.5">{people.slice(0, 4).map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}{people.length > 4 && <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#ECE9E1] px-1 text-[10px] font-semibold ring-2 ring-white">+{people.length - 4}</span>}</span>
                )}
            </li>
        );
    };

    return (
        <section aria-label="In agenda" className={cn('rounded-2xl border border-[#DEDAD0] bg-white', compact ? 'px-4 py-3' : 'px-5 py-4', className)}>
            <div className="flex items-baseline justify-between gap-3">
                <button type="button" onClick={toggle} aria-expanded={open} className="flex min-w-0 items-baseline gap-2 text-left">
                    <span className={cn('inline-block text-xs text-[#5A5850] transition-transform', !open && '-rotate-90')} aria-hidden="true">▾</span>
                    <h2 className="whitespace-nowrap text-base font-semibold">In agenda</h2>
                    {!open && <span className="truncate text-sm text-[#5A5850]">{summary}</span>}
                </button>
                <span className="flex items-center gap-3 whitespace-nowrap text-sm font-semibold text-[#8A6A00]">
                    <Link href="/calendario?action=new-activity" className="hover:underline">+ attività</Link>
                    {!compact && <Link href="/calendari" className="hover:underline">Calendari condivisi</Link>}
                    <Link href="/calendario" className="hover:underline">Calendario</Link>
                </span>
            </div>
            {open && today.length === 0 && next.length === 0 && <p className="pt-1 text-sm text-[#5A5850]">Niente in agenda {userId ? 'per te' : ''} nei prossimi {days} giorni.</p>}
            {open && today.length > 0 && (
                <>
                    <span className="mt-1 block text-xs font-semibold text-[#8A6A00]">Oggi</span>
                    <ul className="divide-y divide-[#ECE9E1]">{today.map((a) => row(a, false))}</ul>
                </>
            )}
            {open && next.length > 0 && (
                <>
                    <span className="mt-2 block text-xs font-semibold text-[#5A5850]">Prossimi giorni</span>
                    <ul className="divide-y divide-[#ECE9E1]">{next.slice(0, compact ? 4 : 8).map((a) => row(a, true))}</ul>
                    {next.length > (compact ? 4 : 8) && <Link href="/calendario?view=agenda" className="mt-1 block text-xs font-semibold text-[#8A6A00] hover:underline">e altre {next.length - (compact ? 4 : 8)} nel calendario</Link>}
                </>
            )}
        </section>
    );
}
