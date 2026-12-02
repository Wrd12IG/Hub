'use client';

import React from 'react';
import Link from 'next/link';
import { useLayoutData } from '@/app/(app)/layout-context';
import { agendaNext, agendaToday, type AgendaItem } from '@/lib/agenda';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';

/*
 * «In agenda»: le attività del calendario (riunioni, appuntamenti, giornate dal cliente) di oggi e dei prossimi giorni,
 * per la persona scelta o per tutti. Le attività si creano e si modificano nel Calendario; qui si vedono.
 */
export function AgendaStrip({ now, userId, days = 7, compact = false, className }: { now: Date; userId: string | null; days?: number; compact?: boolean; className?: string }) {
    const { calendarActivities, users, clientsById } = useLayoutData();
    const usersById = React.useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const { calendars } = useSharedCalendars();
    const calById = React.useMemo(() => Object.fromEntries(calendars.map((c) => [c.id, c])), [calendars]);
    const today = agendaToday(calendarActivities, now, userId);
    const next = agendaNext(calendarActivities, now, days, userId);
    const fmtDay = (iso: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric' }).format(new Date(iso)).replace('.', '');

    const row = (a: AgendaItem, showDay: boolean) => {
        const people = a.userIds.map((id) => usersById[id]).filter(Boolean);
        const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
        return (
            <li key={a.id} className="flex items-center gap-3 py-1.5">
                <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: a.color ?? '#B9BBC2' }} aria-hidden="true" />
                <span className="w-[88px] shrink-0 text-xs font-semibold text-[#5F626B]">{showDay ? `${fmtDay(a.startIso)} · ` : ''}{a.when}</span>
                <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{a.title}</span>{a.calendarId && calById[a.calendarId] && <span className="shrink-0 rounded px-1.5 text-[11px] font-semibold" style={{ background: `${calById[a.calendarId].color ?? '#B9BBC2'}33`, color: '#141518' }}>{calById[a.calendarId].name}</span>}</span>
                    {(clients.length > 0 || a.notes) && <span className="truncate text-xs text-[#5F626B]">{clients.join(', ')}{clients.length && a.notes ? ' · ' : ''}{a.notes ?? ''}</span>}
                </span>
                {people.length > 0 && (!userId || people.length > 1) && (
                    <span className="ml-auto flex shrink-0 -space-x-1.5">{people.slice(0, 4).map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}{people.length > 4 && <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#ECE9E1] px-1 text-[10px] font-semibold ring-2 ring-white">+{people.length - 4}</span>}</span>
                )}
            </li>
        );
    };

    return (
        <section aria-label="In agenda" className={cn('rounded-2xl border border-[#DCD8CE] bg-white', compact ? 'px-4 py-3' : 'px-5 py-4', className)}>
            <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold">In agenda</h2>
                <span className="flex items-center gap-3">
                    <Link href="/calendario?action=new-activity" className="text-sm font-semibold text-[#8A6A00] hover:underline">Nuova attività</Link>
                    <Link href="/calendari" className="text-sm font-semibold text-[#8A6A00] hover:underline">Calendari condivisi</Link>
                    <Link href="/calendario" className="text-sm font-semibold text-[#8A6A00] hover:underline">Calendario</Link>
                </span>
            </div>
            {today.length === 0 && next.length === 0 && <p className="pt-1 text-sm text-[#5F626B]">Niente in agenda {userId ? 'per te' : ''} nei prossimi {days} giorni.</p>}
            {today.length > 0 && (
                <>
                    <span className="mt-1 block text-xs font-semibold text-[#8A6A00]">Oggi</span>
                    <ul className="divide-y divide-[#ECE9E1]">{today.map((a) => row(a, false))}</ul>
                </>
            )}
            {next.length > 0 && (
                <>
                    <span className="mt-2 block text-xs font-semibold text-[#5F626B]">Prossimi giorni</span>
                    <ul className="divide-y divide-[#ECE9E1]">{next.slice(0, compact ? 4 : 8).map((a) => row(a, true))}</ul>
                    {next.length > (compact ? 4 : 8) && <Link href="/calendario?view=agenda" className="mt-1 block text-xs font-semibold text-[#8A6A00] hover:underline">e altre {next.length - (compact ? 4 : 8)} nel calendario</Link>}
                </>
            )}
        </section>
    );
}
