'use client';
import { NewTaskButton, NewTaskDialog } from '@/components/new-task-button';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { buildItems, calendarioHeadline, dayLabel, daysBetween, DEFAULT_SHOW, monthGrid, monthLabel, weekDays, type DayItem, type ItemKind, type ViewMode } from '@/lib/calendario';
import { localDay } from '@/lib/cruscotto';
import type { CalendarActivity, Task } from '@/lib/data';
import { deleteCalendarActivity } from '@/lib/actions';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { CalendarActivityForm } from '@/components/calendar-activity-form';
import { LavoroNav } from '@/components/lavoro-nav';
import { Divider, FilterBar, PillSelect, ResetLink, Segmented, Toggle } from '@/components/filter-bar';

/*
 * «Calendario»: scadenze dei task, attività (personali e dei calendari condivisi), assenze e uscite dei contenuti, nel
 * tema «carta» della nuova interfaccia. Mese, settimana o agenda; filtri a chip in alto; si crea un'attività cliccando
 * un giorno. Logica pura in lib/calendario.ts.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const KIND_LABEL: Record<ItemKind, string> = { task: 'Scadenze', activity: 'Attività', absence: 'Assenze', publication: 'Uscite contenuti' };
const KIND_DOT: Record<ItemKind, string> = { task: '#FFD21F', activity: '#0E8A7E', absence: '#C4442A', publication: '#2E63E8' };
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const MAX_PER_CELL = 4;

export default function CalendarioPage() {
    const { currentUser, isLoadingLayout, users, allTasks, absences, calendarActivities, isLoadingWorkData, isLoadingCalendarData, clientsById, activityTypes, refetchData, requestTaskHistory } = useLayoutData();
    const { calendars } = useSharedCalendars();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [now, setNow] = useState<Date | null>(null);
    const [anchor, setAnchor] = useState<Date | null>(null);
    const [view, setView] = useState<ViewMode>('month');
    const [who, setWho] = useState<string | 'team' | null>(null);
    const [clientFilter, setClientFilter] = useState('');
    const [calendarFilter, setCalendarFilter] = useState('all');
    const [show, setShow] = useState(DEFAULT_SHOW);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);
    const [dayOpen, setDayOpen] = useState<string | null>(null);
    const [creating, setCreating] = useState<{ day: string; calendarId?: string } | null>(null);
    // Clic su un giorno: si sceglie se aggiungere un task (scadenza quel giorno) o un'attività
    const [askDay, setAskDay] = useState<string | null>(null);
    const [taskDay, setTaskDay] = useState<string | null>(null);
    const [editing, setEditing] = useState<CalendarActivity | null>(null);
    const [copying, setCopying] = useState<CalendarActivity | null>(null); // Duplica: il modulo precompilato, si cambia il giorno e si salva
    const [deleting, setDeleting] = useState<CalendarActivity | null>(null);

    useEffect(() => { const d = new Date(); setNow(d); setAnchor(d); }, []);
    // Mesi di più di ~70 giorni fa: i task chiusi e le attività di allora non sono tra quelli caricati di base → si chiede lo storico
    useEffect(() => { if (anchor && anchor.getTime() < Date.now() - 70 * 86_400_000) requestTaskHistory(); }, [anchor, requestTaskHistory]);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);
    useEffect(() => { if (currentUser && who === null) setWho(currentUser.id); }, [currentUser, who]);
    // Arrivi: ?action=new-activity[&calendar=ID][&day=yyyy-MM-dd], ?calendar=ID (filtro), ?view=week|agenda
    useEffect(() => {
        if (!now) return;
        const action = searchParams.get('action'); const cal = searchParams.get('calendar'); const v = searchParams.get('view'); const day = searchParams.get('day');
        if (cal) setCalendarFilter(cal);
        if (v === 'week' || v === 'agenda' || v === 'month') setView(v);
        if (action === 'new-activity') setCreating({ day: day ?? localDay(now), calendarId: cal ?? undefined });
        if (action || cal || v || day) router.replace('/calendario', { scroll: false });
    }, [searchParams, router, now]);

    const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo' && u.id !== currentUser?.id), [users, currentUser]);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const calById = useMemo(() => Object.fromEntries(calendars.map((c) => [c.id, c])), [calendars]);
    const typeColor = useMemo(() => {
        const m: Record<string, string> = {};
        for (const a of activityTypes) if (a.color) { m[a.name] = a.color; m[a.id] = a.color; }
        return m;
    }, [activityTypes]);
    const clientOptions = useMemo(() => {
        const ids = new Set<string>();
        for (const t of allTasks) if (t.status !== 'Approvato' && t.status !== 'Annullato') ids.add(t.clientId);
        for (const a of calendarActivities) for (const id of a.clientIds || (a.clientId ? [a.clientId] : [])) ids.add(id);
        return Array.from(ids).map((id) => clientsById[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
    }, [allTasks, calendarActivities, clientsById]);

    const items = useMemo(() => (now ? buildItems(
        { tasks: allTasks, activities: calendarActivities, absences },
        { userId: who === 'team' ? null : who, clientId: clientFilter || null, calendarId: calendarFilter, show, sharedVisibleToAll: true }, now,
    ) : new Map<string, DayItem[]>()), [allTasks, calendarActivities, absences, who, clientFilter, calendarFilter, show, now]);

    if (!now || !anchor || isLoadingLayout || !currentUser) return <div className="p-8 text-sm text-[#5A5850]">Sto preparando il calendario…</div>;

    const mine = who === currentUser.id;
    const today = localDay(now);
    const grid = monthGrid(anchor.getFullYear(), anchor.getMonth());
    const week = weekDays(anchor);
    const agendaDays = daysBetween(localDay(anchor), localDay(new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 30)));
    const visibleDays = view === 'month' ? grid.flat().filter((d) => d.inMonth).map((d) => d.day) : view === 'week' ? week : agendaDays;
    const periodLabel = view === 'month' ? monthLabel(anchor.getFullYear(), anchor.getMonth())
        : view === 'week' ? `${dayLabel(week[0], { weekday: false })} – ${dayLabel(week[6], { weekday: false })}`
        : `Dal ${dayLabel(agendaDays[0], { weekday: false })}`;
    const move = (dir: -1 | 1) => {
        const a = new Date(anchor);
        if (view === 'month') a.setMonth(a.getMonth() + dir, 1); else a.setDate(a.getDate() + dir * (view === 'week' ? 7 : 30));
        setAnchor(a);
    };
    const openItem = (it: DayItem) => {
        if (it.kind === 'task' || it.kind === 'publication') setOpenTaskId((it.source as Task).id);
        else if (it.kind === 'activity') setEditing(it.source as CalendarActivity);
        else router.push('/absences');
    };
    const colorOf = (it: DayItem) => it.kind === 'task' ? (typeColor[(it.source as Task).activityType ?? ''] ?? '#DEDAD0') : it.kind === 'activity' ? (it.calendarId && calById[it.calendarId]?.color) || it.color || '#0E8A7E' : it.color || '#DEDAD0';
    const toggleShow = (k: ItemKind) => setShow((s) => ({ ...s, [k]: !s[k] }));
    const isDefault = mine && !clientFilter && calendarFilter === 'all' && JSON.stringify(show) === JSON.stringify(DEFAULT_SHOW);

    /** Una voce dentro la cella del mese / colonna della settimana. */
    const pill = (it: DayItem, dense: boolean) => {
        const client = it.clientId ? clientsById[it.clientId] : undefined;
        const people = it.userIds.map((id) => usersById[id]).filter(Boolean);
        const color = colorOf(it);
        const isActivityLike = it.kind === 'activity' || it.kind === 'absence';
        return (
            <button
                key={it.id} type="button" onClick={() => openItem(it)} title={`${it.title}${client ? ` · ${client.name}` : ''}${it.when ? ` · ${it.when}` : ''}${people.length ? ` · ${people.map((u) => u.name).join(', ')}` : ''}`}
                className={cn(
                    'flex w-full items-center gap-1.5 rounded-md px-1.5 text-left text-[12px] leading-[22px] hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]',
                    isActivityLike ? 'text-[#0F0F0D]' : 'bg-[#F3F1EA] text-[#0F0F0D]',
                    it.kind === 'task' && it.late && 'bg-[#FBEFEC] text-[#C4442A]',
                    it.kind === 'absence' && 'italic',
                    !it.isStart && 'rounded-l-none', !it.isEnd && 'rounded-r-none',
                )}
                style={isActivityLike ? { background: `${color}26`, borderLeft: it.isStart ? `3px solid ${color}` : undefined } : { borderLeft: `3px solid ${color}` }}
            >
                {it.when && <span className="shrink-0 font-semibold tabular-nums">{it.when.replace(/^(dalle|fino alle) /, '').slice(0, 5)}</span>}
                {it.kind === 'task' && client && !dense && <ClientMark client={client} size={16} />}
                <span className="min-w-0 flex-1 truncate">{it.kind === 'task' && client && dense ? <span className="font-semibold">{client.name.split(' ')[0]} · </span> : null}{it.title}{it.kind === 'activity' && (it.source as CalendarActivity).resource ? <span className="text-[#5A5850]"> · {(it.source as CalendarActivity).resource}</span> : null}</span>
                {people.length > 0 && !mine && <span className="shrink-0 text-[10px] font-semibold text-[#5A5850]">{people.length === 1 ? getInitials(people[0].name) : `${people.length}p`}</span>}
            </button>
        );
    };

    /** Una riga completa (agenda e pannello del giorno). */
    /** La scheda della vista Settimana: più grande della pillola del mese, con cliente, tipo/stato, orario e persone. */
    const weekCard = (it: DayItem) => {
        const client = it.clientId ? clientsById[it.clientId] : undefined;
        const people = it.userIds.map((id) => usersById[id]).filter(Boolean);
        const color = colorOf(it);
        const task = it.kind === 'task' ? (it.source as Task) : null;
        const act = it.kind === 'activity' ? (it.source as CalendarActivity) : null;
        const cal = it.calendarId ? calById[it.calendarId] : undefined;
        return (
            <button
                key={it.id} type="button" onClick={() => openItem(it)}
                className={cn('flex w-full flex-col gap-1.5 rounded-xl border border-[#ECE9E1] bg-white p-2.5 text-left hover:shadow-[0_2px_10px_rgba(20,21,24,0.08)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]', it.kind === 'activity' && 'bg-[#F7FBF9]', it.kind === 'absence' && 'bg-[#FBEFEC]/40', it.late && 'border-[#E8B4A6]')}
                style={{ borderLeft: `4px solid ${color}` }}
            >
                <span className="flex items-start gap-2">
                    {client ? <ClientMark client={client} size={22} /> : it.kind === 'activity' ? <span className="mt-0.5 h-[22px] w-[22px] shrink-0 rounded-md" style={{ background: color }} /> : null}
                    <span className="flex min-w-0 flex-col">
                        <span className={cn('line-clamp-2 text-[13px] font-semibold leading-snug', it.late && 'text-[#C4442A]')}>{it.title}</span>
                        {client && <span className="truncate text-[11px] text-[#5A5850]">{client.name}</span>}
                    </span>
                </span>
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-[#5A5850]">
                    {it.when && <span className="font-semibold text-[#0F0F0D]">{it.when}</span>}
                    {act?.resource && <span className="rounded bg-[#F3F1EA] px-1.5 font-semibold text-[#0F0F0D]">{act.resource}</span>}
                    {cal && <span className="rounded px-1.5 font-semibold" style={{ background: `${cal.color ?? '#B8B5AC'}33`, color: '#0F0F0D' }}>{cal.name}</span>}
                    {task?.activityType && <span className="rounded px-1.5 font-semibold" style={{ background: `${color}22`, color }}>{task.activityType}</span>}
                    {task && task.status !== 'Da Fare' && <span className="rounded bg-[#F3F1EA] px-1.5 font-semibold text-[#0F0F0D]">{task.status === 'In Approvazione Cliente' ? 'Attesa cliente' : task.status}</span>}
                    {it.kind === 'publication' && <span className="rounded bg-[#D6E1FB] px-1.5 font-semibold text-[#2E63E8]">esce</span>}
                    {people.length > 0 && <span className="ml-auto flex -space-x-1.5">{people.slice(0, 3).map((u) => <Avatar key={u.id} className="h-5 w-5 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}{people.length > 3 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ECE9E1] px-1 text-[9px] font-semibold ring-2 ring-white">+{people.length - 3}</span>}</span>}
                </span>
            </button>
        );
    };

    const row = (it: DayItem) => {
        const client = it.clientId ? clientsById[it.clientId] : undefined;
        const people = it.userIds.map((id) => usersById[id]).filter(Boolean);
        const color = colorOf(it);
        return (
            <li key={it.id}>
                <button type="button" onClick={() => openItem(it)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[#FAF9F5]">
                    <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
                    <span className="w-[92px] shrink-0 text-xs font-semibold text-[#5A5850]">{it.when ?? (it.kind === 'task' ? 'scadenza' : it.kind === 'publication' ? 'esce' : 'tutto il giorno')}</span>
                    {client && <ClientMark client={client} size={24} />}
                    <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-2"><span className={cn('truncate text-sm font-semibold', it.late && 'text-[#C4442A]')}>{it.title}</span>{it.kind === 'activity' && (it.source as CalendarActivity).resource && <span className="shrink-0 rounded-full bg-[#F3F1EA] px-2 text-[11px] font-semibold">{(it.source as CalendarActivity).resource}</span>}</span>
                        <span className="truncate text-xs text-[#5A5850]">
                            {client?.name}{client && (it.calendarId || it.status) ? ' · ' : ''}
                            {it.calendarId && calById[it.calendarId]?.name}{it.kind === 'task' && it.status}
                        </span>
                    </span>
                    {people.length > 0 && (
                        <span className="flex shrink-0 -space-x-1.5" title={people.map((u) => u.name).join(', ')}>
                            {people.slice(0, 4).map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}
                        </span>
                    )}
                </button>
            </li>
        );
    };

    const dayItems = dayOpen ? items.get(dayOpen) ?? [] : [];

    return (
        <div className="flex h-full flex-col gap-5 px-8 py-7 pb-10">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                        <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Calendario</h1>
                        <p className="text-sm text-[#5A5850]">{isLoadingWorkData || isLoadingCalendarData ? 'Sto leggendo il calendario…' : calendarioHeadline(items, visibleDays, now, mine ? 'mine' : 'team')}</p>
                    </div>
                    <LavoroNav />
                </div>
                <div className="flex items-center gap-2">
                    <NewTaskButton className="border border-[#DEDAD0] bg-white hover:bg-[#FAF9F5]">Nuovo task</NewTaskButton>
                    <button type="button" onClick={() => setCreating({ day: today })} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#FFD21F] px-3.5 text-sm font-semibold text-[#0F0F0D] hover:bg-[#F0C30F]"><Plus className="h-4 w-4" />Nuova attività</button>
                </div>
            </header>

            {/* periodo e vista */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => move(-1)} aria-label="Periodo precedente" className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#DEDAD0] bg-white hover:bg-[#FAF9F5]"><ChevronLeft className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setAnchor(new Date(now))} className="h-9 rounded-[10px] border border-[#DEDAD0] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]">Oggi</button>
                    <button type="button" onClick={() => move(1)} aria-label="Periodo successivo" className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#DEDAD0] bg-white hover:bg-[#FAF9F5]"><ChevronRight className="h-4 w-4" /></button>
                    <h2 className="ml-2 text-lg font-semibold tracking-[-0.3px]">{periodLabel}</h2>
                </div>
                <Segmented value={view} onChange={(v) => setView(v as ViewMode)} options={[{ value: 'month', label: 'Mese' }, { value: 'week', label: 'Settimana' }, { value: 'agenda', label: 'Agenda' }]} />
            </div>

            {/* filtri */}
            <FilterBar>
                <Segmented value={mine ? 'mine' : who === 'team' ? 'team' : 'other'} onChange={(v) => setWho(v === 'team' ? 'team' : currentUser.id)}
                    options={[{ value: 'mine', label: 'I miei' }, { value: 'team', label: 'Tutta la squadra' }, ...(who && !mine && who !== 'team' ? [{ value: 'other', label: usersById[who]?.name.split(' ')[0] ?? 'Persona' }] : [])]} />
                <PillSelect label="Persona" allLabel="tutte" value={mine || who === 'team' ? '' : (who ?? '')} onChange={(v) => setWho(v || currentUser.id)} options={staff.map((u) => ({ value: u.id, label: u.name }))} />
                <PillSelect label="Cliente" allLabel="tutti" value={clientFilter} onChange={setClientFilter} options={clientOptions.map((c) => ({ value: c.id, label: c.name }))} />
                <PillSelect label="Calendario" allLabel="tutto" value={calendarFilter} onChange={setCalendarFilter} options={[{ value: 'all', label: 'tutto' }, { value: 'personale', label: 'solo personali' }, ...calendars.map((c) => ({ value: c.id, label: c.name }))]} />
                <Divider />
                {(Object.keys(KIND_LABEL) as ItemKind[]).map((k) => <Toggle key={k} on={show[k]} onClick={() => toggleShow(k)} color={KIND_DOT[k]}>{KIND_LABEL[k]}</Toggle>)}
                {!isDefault && <ResetLink onClick={() => { setWho(currentUser.id); setClientFilter(''); setCalendarFilter('all'); setShow(DEFAULT_SHOW); }} />}
            </FilterBar>

            {/* mese */}
            {view === 'month' && (
                <div className={cn(card, 'overflow-hidden')}>
                    <div className="grid grid-cols-7 border-b border-[#ECE9E1] bg-[#F3F1EA] text-xs font-semibold text-[#5A5850]">
                        {WEEKDAYS.map((d) => <div key={d} className="px-3 py-2">{d}</div>)}
                    </div>
                    {grid.map((weekRow, wi) => (
                        <div key={wi} className="grid grid-cols-7 border-b border-[#ECE9E1] last:border-b-0">
                            {weekRow.map(({ day, inMonth }, di) => {
                                const list = items.get(day) ?? [];
                                const extra = list.length - MAX_PER_CELL;
                                const isToday = day === today;
                                const weekend = di >= 5;
                                return (
                                    <div
                                        key={day} role="button" tabIndex={0} aria-label={`${dayLabel(day)}: ${list.length} voci`}
                                        onClick={() => (list.length ? setDayOpen(day) : setAskDay(day))}
                                        onKeyDown={(e) => { if (e.key === 'Enter') (list.length ? setDayOpen(day) : setAskDay(day)); }}
                                        className={cn('group flex min-h-[128px] cursor-pointer flex-col gap-1 border-r border-[#ECE9E1] p-1.5 last:border-r-0', !inMonth && 'bg-[#FAF9F5] text-[#8C897F]', weekend && inMonth && 'bg-[#FCFBF8]', isToday && 'bg-[#FFF6D1]/50')}
                                    >
                                        <div className="flex items-center justify-between px-1">
                                            <span className={cn('inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[13px] font-semibold', isToday && 'bg-[#0F0F0D] text-white')}>{Number(day.slice(-2))}</span>
                                            <button type="button" onClick={(e) => { e.stopPropagation(); setAskDay(day); }} aria-label={`Aggiungi il ${dayLabel(day)}`} className="invisible inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5A5850] hover:bg-[#ECE9E1] group-hover:visible"><Plus className="h-3.5 w-3.5" /></button>
                                        </div>
                                        {list.slice(0, MAX_PER_CELL).map((it) => <span key={it.id} onClick={(e) => e.stopPropagation()}>{pill(it, true)}</span>)}
                                        {extra > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setDayOpen(day); }} className="mt-auto self-start rounded-md px-1.5 text-[12px] font-semibold text-[#8A6A00] hover:bg-[#FFF6D1]">+{extra} altr{extra === 1 ? 'a' : 'e'}</button>}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            )}

            {/* settimana */}
            {view === 'week' && (
                <div className={cn(card, 'grid grid-cols-7 overflow-hidden')}>
                    {week.map((day, i) => {
                        const list = items.get(day) ?? [];
                        const isToday = day === today;
                        return (
                            <div key={day} className={cn('flex min-h-[420px] flex-col gap-2 border-r border-[#ECE9E1] p-2 last:border-r-0', i >= 5 && 'bg-[#FCFBF8]', isToday && 'bg-[#FFF6D1]/50')}>
                                <div className="mb-1 flex items-center justify-between px-1">
                                    <span className="text-xs font-semibold text-[#5A5850]">{WEEKDAYS[i]} <span className={cn('ml-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[13px] text-[#0F0F0D]', isToday && 'bg-[#0F0F0D] text-white')}>{Number(day.slice(-2))}</span></span>
                                    <button type="button" onClick={() => setAskDay(day)} aria-label={`Aggiungi il ${dayLabel(day)}`} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5A5850] hover:bg-[#ECE9E1]"><Plus className="h-3.5 w-3.5" /></button>
                                </div>
                                {list.map(weekCard)}
                                {/* Tutto lo spazio libero del giorno: un clic chiede se aggiungere un task o un'attività */}
                                <button type="button" onClick={() => setAskDay(day)} aria-label={`Aggiungi il ${dayLabel(day)}`} tabIndex={-1}
                                    className="flex min-h-[48px] flex-1 items-start justify-center rounded-lg pt-2 text-xs text-transparent transition-colors hover:bg-[#ECE9E1]/60 hover:text-[#77746B]">
                                    + Aggiungi
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* agenda */}
            {view === 'agenda' && (
                <div className="flex flex-col gap-3">
                    {agendaDays.filter((d) => (items.get(d) ?? []).length > 0).length === 0 && <div className={cn(card, 'p-5 text-sm text-[#5A5850]')}>Niente in programma nei prossimi 30 giorni con questi filtri.</div>}
                    {agendaDays.map((d) => {
                        const list = items.get(d) ?? [];
                        if (!list.length) return null;
                        return (
                            <section key={d} className={cn(card, 'overflow-hidden')}>
                                <div className={cn('flex items-center justify-between px-5 py-2.5 text-sm font-semibold', d === today ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#F3F1EA]')}>
                                    <span>{dayLabel(d)}{d === today ? ' · oggi' : ''}</span>
                                    <button type="button" onClick={() => setAskDay(d)} className="text-xs font-semibold text-[#8A6A00] hover:underline">+ aggiungi</button>
                                </div>
                                <ul className="divide-y divide-[#ECE9E1] p-1">{list.map(row)}</ul>
                            </section>
                        );
                    })}
                </div>
            )}

            {/* pannello del giorno */}
            <Dialog open={!!dayOpen} onOpenChange={(o) => !o && setDayOpen(null)}>
                <DialogContent className="max-w-xl border-[#DEDAD0] bg-white text-[#0F0F0D]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                    <DialogTitle className="text-lg font-semibold">{dayOpen ? dayLabel(dayOpen) : ''}</DialogTitle>
                    <ul className="-mx-1 max-h-[60vh] divide-y divide-[#ECE9E1] overflow-y-auto">{dayItems.map(row)}</ul>
                    <div className="flex justify-end pt-1">
                        <button type="button" onClick={() => { const d = dayOpen!; setDayOpen(null); setTaskDay(d); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><Plus className="h-4 w-4" />Nuovo task</button>
                        <button type="button" onClick={() => { const d = dayOpen!; setDayOpen(null); setCreating({ day: d }); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FFD21F] px-3 text-sm font-semibold hover:bg-[#F0C30F]"><Plus className="h-4 w-4" />Nuova attività</button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* nuova attività */}
            <Dialog open={!!creating} onOpenChange={(o) => !o && setCreating(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogTitle>Nuova attività</DialogTitle>
                    {creating && <CalendarActivityForm initialDate={new Date(`${creating.day}T12:00:00`)} defaultCalendarId={creating.calendarId} onSuccess={() => { setCreating(null); refetchData('calendarActivities'); }} onCancel={() => setCreating(null)} />}
                </DialogContent>
            </Dialog>

            {/* modifica attività */}
            <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <div className="flex items-center justify-between pr-6">
                        <DialogTitle>Modifica attività</DialogTitle>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={() => { setCopying(editing); setEditing(null); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-2.5 text-xs font-semibold text-[#5A5850] hover:border-[#B8B5AC] hover:text-[#0F0F0D]"><Copy className="h-3.5 w-3.5" />Duplica</button>
    <button type="button" onClick={() => { setDeleting(editing); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-2.5 text-xs font-semibold text-[#5A5850] hover:border-[#E8B4A6] hover:text-[#C4442A]"><Trash2 className="h-3.5 w-3.5" />Elimina</button>
                        </div>
                    </div>
                    {editing && <CalendarActivityForm key={editing.id} activity={editing} onSuccess={() => { setEditing(null); refetchData('calendarActivities'); }} onCancel={() => setEditing(null)} />}
                </DialogContent>
            </Dialog>

            {/* clic su un giorno: task o attività? */}
            <Dialog open={!!askDay} onOpenChange={(o) => !o && setAskDay(null)}>
                <DialogContent className="max-w-sm">
                    <DialogTitle className="text-lg font-semibold">{askDay ? dayLabel(askDay) : ''}</DialogTitle>
                    <p className="-mt-1 text-sm text-[#5A5850]">Cosa vuoi aggiungere?</p>
                    <div className="mt-2 grid grid-cols-2 gap-3">
                        <button type="button" autoFocus onClick={() => { setTaskDay(askDay); setAskDay(null); }} className="flex flex-col items-start gap-1 rounded-xl border border-[#DEDAD0] bg-white p-4 text-left hover:border-[#B8B5AC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]">
                            <span className="text-[15px] font-semibold">Task</span>
                            <span className="text-[13px] text-[#5A5850]">Un lavoro con scadenza in questo giorno</span>
                        </button>
                        <button type="button" onClick={() => { setCreating({ day: askDay! }); setAskDay(null); }} className="flex flex-col items-start gap-1 rounded-xl border border-[#DEDAD0] bg-white p-4 text-left hover:border-[#B8B5AC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]">
                            <span className="text-[15px] font-semibold">Attività</span>
                            <span className="text-[13px] text-[#5A5850]">Un appuntamento con orario, come uno shooting</span>
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
            <NewTaskDialog open={!!taskDay} onClose={() => setTaskDay(null)} initialDate={taskDay ? new Date(`${taskDay}T12:00:00`) : undefined} />

            {/* duplica attività */}
            <Dialog open={!!copying} onOpenChange={(o) => !o && setCopying(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogTitle className="sr-only">Duplica attività</DialogTitle>
                    {copying && <CalendarActivityForm key={`copia-${copying.id}`} copyFrom={copying} onSuccess={() => { setCopying(null); refetchData('calendarActivities'); }} onCancel={() => setCopying(null)} />}
                </DialogContent>
            </Dialog>

            {/* conferma eliminazione */}
            <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
                <DialogContent className="max-w-md border-[#DEDAD0] bg-white text-[#0F0F0D]">
                    <DialogTitle className="text-lg font-semibold">Eliminare l'attività?</DialogTitle>
                    <p className="text-sm">«{deleting?.title}» sparisce dal calendario di tutti. Non si può annullare.</p>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setDeleting(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5A5850] hover:bg-[#F3F1EA]">Annulla</button>
                        <button type="button" onClick={async () => {
                            if (!deleting) return;
                            try { await deleteCalendarActivity(deleting.id); await refetchData('calendarActivities'); toast.success('Attività eliminata'); setDeleting(null); setEditing(null); }
                            catch (e: any) { toast.error(e?.message || 'Non è andata: riprova.'); }
                        }} className="h-9 rounded-lg bg-[#C4442A] px-4 text-sm font-semibold text-white hover:bg-[#A93A23]">Elimina</button>
                    </div>
                </DialogContent>
            </Dialog>

            <TaskDetailDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
        </div>
    );
}
