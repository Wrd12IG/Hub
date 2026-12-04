'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { assignedByMe, buildGiornata, buildTimeline, HANDED_LABEL, handedState, type HandedState, dueLabel, groupTasks, oggiTitle, quickDueOptions, waitingDays, weekByDay, WORKDAY_MIN } from '@/lib/oggi';
import { isAllDay } from '@/lib/activity-people';
import { localDay, nextMailDate, type CruscottoPayload } from '@/lib/cruscotto';
import { fmtMin } from '@/lib/lavoro';
import { updateTask } from '@/lib/actions';
import { clientColor } from '@/lib/client-color';
import { rejectionOf } from '@/lib/task-decisions';
import type { AgendaItem } from '@/lib/agenda';
import type { Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { DecisionButtons, useTaskDecision } from '@/components/task-decision';
import { FilterBar, PillSelect, Segmented } from '@/components/filter-bar';
import { NewTaskButton } from '@/components/new-task-button';

/*
 * «Oggi» (versione del mockup del 4 dicembre): in testa una frase che racconta la giornata; sotto la giornata come
 * linea oraria (attività del calendario), «Da chiudere» (scaduti e di oggi, dal più vecchio), da approvare, prossimi
 * giorni raggruppati per giorno. A destra: Oggi in numeri, fermi dal cliente, post del PED fermi, prossima data fissa.
 * Logica pura in lib/oggi.ts; una sola chiamata a /api/cruscotto per mail KPI e post fermi.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const link = 'font-semibold text-[#8A6A00] hover:underline';
const STATUS_TONE: Record<string, string> = {
    'In Lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'In Approvazione': 'bg-[#D6E1FB] text-[#2E63E8]', 'In Approvazione Cliente': 'bg-[#E6DDFA] text-[#7B4FE0]',
};
const HANDED_TONE: Record<HandedState, string> = {
    assegnato: 'bg-[#F3F1EB] text-[#5F626B]', 'in-lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'segnato-fatto': 'bg-[#E3F3EA] text-[#1F8A5B]', approvato: 'bg-[#E3F3EA] text-[#1F8A5B]',
};
const STATUS_LABEL: Record<string, string> = { 'In Lavorazione': 'In lavorazione', 'In Approvazione': 'In approvazione', 'In Approvazione Cliente': 'Attesa cliente' };

function dateHeading(now: Date): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return `${s.charAt(0).toUpperCase() + s.slice(1)} · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
function dayHeading(day: string): string {
    const d = new Date(`${day}T12:00:00`);
    return new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
}
function lateLabel(t: Task, now: Date): string {
    if (!t.dueDate) return '';
    const days = Math.floor((new Date(localDay(now)).getTime() - new Date(localDay(new Date(t.dueDate))).getTime()) / 86_400_000);
    if (days <= 0) return dueLabel(t.dueDate, now);
    return days === 1 ? 'ieri' : `${days} g fa`;
}

function SectionHead({ title, hint, count, tone }: { title: string; hint?: string; count?: number; tone?: 'red' }) {
    return (
        <div className="flex items-baseline gap-2.5 border-b border-[#ECE9E1] px-5 py-3.5">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {hint && <span className="text-xs text-[#7E818A]">{hint}</span>}
            {count !== undefined && <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs font-bold', tone === 'red' && count ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#F3F1EB] text-[#5F626B]')}>{count}</span>}
        </div>
    );
}

export default function OggiPage() {
    const { currentUser, isLoadingLayout, users, allTasks, calendarActivities, isLoadingWorkData, clientsById, activityTypes, startTimer, stopTimer, isTimerRunning, refetchData } = useLayoutData();
    const { authFetch } = useAuthFetch();
    const { calendars } = useSharedCalendars();
    const router = useRouter();
    const [now, setNow] = useState<Date | null>(null);
    const [who, setWho] = useState<string | 'team' | null>(null);
    const [extra, setExtra] = useState<Pick<CruscottoPayload, 'mail' | 'pending'> | null>(null);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);
    const { ask, decisionsFor, dialog: decisionDialog, canApprove } = useTaskDecision();

    useEffect(() => { setNow(new Date()); const id = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(id); }, []);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);
    useEffect(() => { if (currentUser && who === null) setWho(currentUser.id); }, [currentUser, who]);
    useEffect(() => {
        if (!currentUser || currentUser.role === 'Cliente') return;
        authFetch('/api/cruscotto', { cache: 'no-store' }).then(async (r) => { if (r.ok) setExtra(await r.json()); }).catch(() => { /* la pagina vive senza */ });
    }, [currentUser, authFetch]);

    const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo' && u.id !== currentUser?.id), [users, currentUser]);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const calById = useMemo(() => Object.fromEntries(calendars.map((c) => [c.id, c])), [calendars]);
    const typeColor = useMemo(() => { const m: Record<string, string> = {}; for (const a of activityTypes) if (a.color) { m[a.name] = a.color; m[a.id] = a.color; } return m; }, [activityTypes]);
    const userId = who === 'team' ? null : who;
    const groups = useMemo(() => (now ? groupTasks(allTasks, userId, now) : null), [allTasks, userId, now]);
    const giornata = useMemo(() => (now && groups ? buildGiornata(allTasks, calendarActivities, userId, now, { canApprove, todayTasks: groups.today }) : null), [allTasks, calendarActivities, userId, now, canApprove, groups]);

    if (!now || isLoadingLayout || !currentUser || !groups || !giornata) return <div className="p-8 text-sm text-[#5F626B]">Sto preparando la giornata…</div>;

    const mine = who === currentUser.id;
    const isTeam = who === 'team';
    const agenda = giornata.blocks.flatMap((b) => b.activities);
    const approveBlock = giornata.blocks.find((b) => b.id === 'approve');
    const approveIds = new Set((approveBlock?.tasks ?? []).map((t) => t.id));
    const handed = mine ? assignedByMe(allTasks, currentUser.id, now).filter((t) => !approveIds.has(t.id)) : [];
    const title = oggiTitle(groups, agenda, mine || !isTeam ? 'mine' : 'team', { clientName: (id) => clientsById[id]?.name, waitingDays: (t) => waitingDays(t, now) });
    const timeline = buildTimeline(agenda, now);
    const toClose = [...groups.overdue, ...groups.today];
    const week = weekByDay(groups.week);
    const mailDate = extra ? nextMailDate(extra.mail.sendDay, now) : null;
    const mailSoon = mailDate ? (mailDate.getTime() - now.getTime()) / 86_400_000 <= 7 : false;
    const runningTask = allTasks.find((t) => isTimerRunning(t.id));
    const m = giornata.minutes;
    const totalMin = m.done + m.planned + m.activities;
    const scale = Math.max(totalMin, WORKDAY_MIN);
    const activityLegend = agenda.length === 1 ? `${agenda[0].title.toLowerCase()}${isAllDay(agenda[0].startIso, agenda[0].endIso) ? ' tutto il giorno' : ''}` : 'attività in calendario';

    const moveDue = async (t: Task, iso: string, label: string) => {
        try { await updateTask(t.id, { dueDate: iso }, currentUser.id, canApprove, false); void refetchData('tasks'); toast.success(`«${t.title}» spostato a ${label.toLowerCase()}`); }
        catch (e: any) { toast.error(e?.message || 'Non sono riuscita a spostarlo'); }
    };

    const moveButton = (t: Task) => (
        <Popover>
            <PopoverTrigger asChild><button type="button" className="inline-flex h-8 items-center rounded-lg border border-[#DCD8CE] bg-white px-3 text-[13px] font-semibold hover:bg-[#FAF9F5]">Sposta</button></PopoverTrigger>
            <PopoverContent align="end" className="w-56 border-[#DCD8CE] bg-white p-2 text-[#141518]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                <p className="px-2 pb-1 text-xs text-[#5F626B]">Nuova scadenza</p>
                {quickDueOptions(now).map((o) => <button key={o.label} type="button" onClick={() => moveDue(t, o.iso, o.label)} className="block w-full rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-[#F3F1EB]">{o.label}</button>)}
                <label className="mt-1 block border-t border-[#ECE9E1] px-2 pt-2 text-xs text-[#5F626B]">Oppure una data
                    <input type="date" min={localDay(now)} onChange={(e) => { if (e.target.value) moveDue(t, new Date(`${e.target.value}T00:00:00`).toISOString(), e.target.value); }} className="mt-1 h-8 w-full rounded-md border border-[#DCD8CE] px-2 text-sm text-[#141518]" />
                </label>
            </PopoverContent>
        </Popover>
    );

    /**
     * Una riga task. `kind`: «close» (Da chiudere: scadenza in evidenza, Timer come azione principale, Sposta),
     * «approve» (da approvare: chi l'ha fatto), «week» (prossimi giorni: compatta, solo apri/manda e timer).
     */
    const taskRow = (t: Task, kind: 'close' | 'approve' | 'week') => {
        const client = clientsById[t.clientId];
        const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
        const creator = t.createdBy ? usersById[t.createdBy] : undefined;
        const running = isTimerRunning(t.id);
        const estMin = t.estimatedDuration || 0;
        const spentMin = Math.round((t.timeSpent || 0) / 60);
        const over = estMin > 0 && spentMin > estMin;
        const inApproval = t.status === 'In Approvazione' || t.status === 'In Approvazione Cliente';
        const rejected = rejectionOf(t);
        const late = kind === 'close' && groups.overdue.includes(t);
        const tColor = t.activityType ? typeColor[t.activityType] : undefined;
        const decisions = decisionsFor(t).filter((d) => d !== 'delete' && d !== 'send-client');
        return (
            <div
                key={`${kind}-${t.id}`} role="link" tabIndex={0} onClick={() => setOpenTaskId(t.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenTaskId(t.id); } }}
                aria-label={`Apri il task ${t.title}`}
                className={cn('relative grid cursor-pointer grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#ECE9E1] py-3 pl-5 pr-5 last:border-b-0 hover:bg-[#FAF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]', running && 'bg-[#FFF6D1]/50')}
            >
                <span aria-hidden="true" className="absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r" style={{ background: clientColor(client) ?? '#DCD8CE' }} />
                <ClientMark client={client} size={38} />
                <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[15px] font-semibold leading-snug">{t.title}</span>
                        {rejected && <span className="inline-flex h-5 shrink-0 items-center rounded bg-[#FBEFEC] px-1.5 text-[11px] font-bold text-[#C4442A]" title={rejected.reason}>↩ Rifiutato{rejected.times > 1 ? ` ×${rejected.times}` : ''}</span>}
                        {(t.priority === 'Critica' || t.priority === 'Alta') && <span className={cn('inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[11px] font-bold', t.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#FFF6D1] text-[#8A6A00]')}>{t.priority}</span>}
                    </span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#5F626B]">
                        <span className="truncate font-semibold text-[#141518]">{client?.name ?? 'Senza cliente'}</span>
                        {STATUS_TONE[t.status] && kind !== 'week' && <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold', STATUS_TONE[t.status])}>{STATUS_LABEL[t.status]}</span>}
                        {t.activityType && <span style={tColor ? { color: tColor } : undefined}>· {t.activityType}</span>}
                        {estMin > 0 && <span className={cn(over && 'font-semibold text-[#C4442A]')}>· {spentMin ? `${fmtMin(spentMin)} su ${fmtMin(estMin)}` : fmtMin(estMin)}</span>}
                        {(t.attachments?.length ?? 0) > 0 && inApproval && <span>· 📎 {t.attachments!.length}</span>}
                        {kind === 'approve' ? (assignee && <span>· fatto da {assignee.name.split(' ')[0]}</span>) : (creator && creator.id !== assignee?.id && <span>· da {creator.name.split(' ')[0]}</span>)}
                        {rejected && kind === 'close' && <span className="truncate text-[#C4442A]">· «{rejected.reason}»</span>}
                    </span>
                </span>
                <span className="flex shrink-0 items-center gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {kind !== 'week' && <span className={cn('min-w-[56px] whitespace-nowrap text-right text-[13px] font-semibold', late ? 'text-[#C4442A]' : 'text-[#5F626B]')}>{late ? lateLabel(t, now) : 'oggi'}</span>}
                    {!mine && kind !== 'approve' && (
                        <Avatar className="h-7 w-7" title={assignee?.name}><AvatarImage src={getUserAvatar(assignee)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(assignee?.name ?? '?')}</AvatarFallback></Avatar>
                    )}
                    {!inApproval && kind === 'close' && (running ? (
                        <button type="button" onClick={() => stopTimer(t.id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#141518] px-3 text-[13px] font-semibold text-white"><Square className="h-3 w-3" />Ferma</button>
                    ) : (
                        <button type="button" onClick={() => startTimer(t)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#F5C518] px-3 text-[13px] font-semibold text-[#141518] hover:bg-[#E9BA12]"><Play className="h-3 w-3 fill-current" />Timer</button>
                    ))}
                    <DecisionButtons task={t} decisions={decisions} ask={ask} compact />
                    {!inApproval && kind === 'week' && (running ? (
                        <button type="button" onClick={() => stopTimer(t.id)} aria-label="Ferma il timer" className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#141518] text-white"><Square className="h-3 w-3" /></button>
                    ) : (
                        <button type="button" onClick={() => startTimer(t)} aria-label="Avvia il timer" title="Avvia il timer" className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCD8CE] bg-white hover:bg-[#FAF9F5]"><Play className="h-3 w-3" /></button>
                    ))}
                    {kind === 'close' && moveButton(t)}
                </span>
            </div>
        );
    };

    const eventChip = (a: AgendaItem, style: React.CSSProperties, band: boolean) => {
        const cal = a.calendarId ? calById[a.calendarId] : undefined;
        const color = cal?.color || a.color || '#7B4FE0';
        const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
        const people = a.userIds.map((id) => usersById[id]?.name.split(' ')[0]).filter(Boolean);
        const label = [a.title, clients[0], band ? 'tutto il giorno' : a.when, people.length > 1 ? `con ${people.filter((p) => p !== currentUser.name.split(' ')[0]).join(', ')}` : ''].filter(Boolean).join(' · ');
        return (
            <Link key={a.id} href={`/calendario?day=${a.day}`} title={label}
                className="absolute flex h-7 items-center overflow-hidden whitespace-nowrap rounded-lg border px-2.5 text-[12px] font-semibold hover:brightness-95"
                style={{ ...style, background: `${color}26`, borderColor: `${color}66`, color: '#141518' }}>
                <span className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />{label}
            </Link>
        );
    };

    const hours = Array.from({ length: timeline.endH - timeline.startH }, (_, i) => timeline.startH + i);
    const laneCount = timeline.bands.length + timeline.lanes.length;
    const weekRowsMax = 8;
    let weekShown = 0;

    return (
        <div className="flex flex-col gap-6 px-8 py-7 pb-16">
            <header className="flex flex-col gap-1.5">
                <span className="text-sm text-[#7E818A]">{dateHeading(now)}</span>
                {isLoadingWorkData ? <h1 className="text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">Sto leggendo i task…</h1> : (
                    <h1 className="max-w-4xl text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">
                        {title.before}{title.red && <span className="text-[#C4442A]">{title.red}</span>}{title.after}
                        {title.line2 && <><br /><span className="font-semibold">{title.line2}</span></>}
                    </h1>
                )}
                {title.sub && !isLoadingWorkData && <p className="text-[15px] text-[#5F626B]">{title.sub}</p>}
            </header>

            <FilterBar>
                <Segmented value={mine ? 'mine' : isTeam ? 'team' : 'other'} onChange={(v) => setWho(v === 'team' ? 'team' : currentUser.id)}
                    options={[{ value: 'mine', label: 'Le mie' }, { value: 'team', label: 'Tutta la squadra' }, ...(who && !mine && !isTeam ? [{ value: 'other', label: usersById[who]?.name.split(' ')[0] ?? 'Persona' }] : [])]} />
                <PillSelect label="Persona" allLabel="tutte" value={mine || isTeam ? '' : (who ?? '')} onChange={(v) => setWho(v || currentUser.id)} options={staff.map((u) => ({ value: u.id, label: u.name }))} />
                <span className="flex-1" />
                <NewTaskButton className="h-10 rounded-[10px] text-[13px]">+ Nuovo task</NewTaskButton>
                <Link href="/calendario?action=new-activity" className="inline-flex h-10 items-center rounded-[10px] border border-[#DCD8CE] bg-white px-3.5 text-[13px] font-semibold hover:bg-[#FAF9F5]">+ Attività</Link>
            </FilterBar>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div className="flex min-w-0 flex-col gap-5">
                    {/* ───── La giornata: linea oraria ───── */}
                    <section aria-label="La giornata" className={cn(card, 'px-5 pb-4 pt-4')}>
                        <div className="mb-3 flex items-baseline justify-between gap-3">
                            <h2 className="text-[15px] font-semibold">La giornata</h2>
                            <span className="text-xs text-[#7E818A]">{timeline.startH}:00 – {timeline.endH}:00 · attività del calendario</span>
                        </div>
                        <div className="grid text-[11px] text-[#7E818A]" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>{hours.map((h) => <span key={h}>{h}</span>)}</div>
                        <div className="relative mt-1.5 rounded-lg" style={{ height: Math.max(1, laneCount) * 34 + 8, backgroundImage: `repeating-linear-gradient(90deg, transparent 0 calc(100% / ${hours.length} - 1px), #ECE9E1 calc(100% / ${hours.length} - 1px) calc(100% / ${hours.length}))` }}>
                            {timeline.bands.map((a, i) => eventChip(a, { left: 0, right: 0, top: 4 + i * 34 }, true))}
                            {timeline.lanes.map((lane, li) => lane.map((s) => eventChip(s.item, { left: `${s.left}%`, width: `${s.width}%`, top: 4 + (timeline.bands.length + li) * 34 }, false)))}
                            {laneCount === 0 && <span className="absolute inset-0 flex items-center px-3 text-sm text-[#7E818A]">Niente in calendario oggi.</span>}
                            {timeline.nowPct !== null && (
                                <span aria-hidden="true" className="absolute -bottom-1 -top-1 w-0.5 bg-[#C4442A]" style={{ left: `${timeline.nowPct}%` }}>
                                    <span className="absolute -bottom-4 -translate-x-1/2 text-[10px] font-bold text-[#C4442A]">{String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</span>
                                </span>
                            )}
                        </div>
                        <div className="h-3" />
                    </section>

                    {/* ───── Da chiudere ───── */}
                    <section aria-label="Da chiudere" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title="Da chiudere" hint="scaduti e in scadenza oggi, dal più vecchio" count={toClose.length} tone={groups.overdue.length ? 'red' : undefined} />
                        {toClose.length === 0 ? <p className="px-5 py-4 text-sm text-[#5F626B]">Niente di scaduto né in scadenza oggi.</p> : toClose.map((t) => taskRow(t, 'close'))}
                    </section>

                    {/* ───── Da approvare ───── */}
                    {approveBlock && approveBlock.tasks.length > 0 && (
                        <section aria-label="Da approvare" className={cn(card, 'overflow-hidden')}>
                            <SectionHead title="Da approvare" hint={mine ? 'task che hai assegnato tu, in approvazione' : 'in approvazione'} count={approveBlock.tasks.length} />
                            {approveBlock.tasks.map((t) => taskRow(t, 'approve'))}
                        </section>
                    )}

                    {/* ───── Assegnati da te ───── */}
                    {handed.length > 0 && (
                        <section aria-label="Assegnati da te" className={cn(card, 'overflow-hidden')}>
                            <SectionHead title="Assegnati da te" hint="i task che hai dato ad altri e a che punto sono" count={handed.length} />
                            {handed.slice(0, 12).map((t) => {
                                const st = handedState(t);
                                const client = clientsById[t.clientId];
                                const people = [t.assignedUserId, ...(t.assignedUserIds ?? [])].filter((id, i, a): id is string => !!id && id !== currentUser.id && a.indexOf(id) === i);
                                const overdue = st !== 'approvato' && st !== 'segnato-fatto' && !!t.dueDate && localDay(new Date(t.dueDate)) < localDay(now);
                                return (
                                    <button key={t.id} type="button" onClick={() => setOpenTaskId(t.id)} className="relative grid w-full grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#ECE9E1] py-3 pl-5 pr-5 text-left last:border-b-0 hover:bg-[#FAF9F5]">
                                        <span aria-hidden="true" className="absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r" style={{ background: clientColor(client) ?? '#DCD8CE' }} />
                                        <ClientMark client={client} size={38} />
                                        <span className="flex min-w-0 flex-col gap-1">
                                            <span className="truncate text-[15px] font-semibold leading-snug">{t.title}</span>
                                            <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[12.5px] text-[#5F626B]">
                                                <span className="truncate font-semibold text-[#141518]">{client?.name ?? 'Senza cliente'}</span>
                                                <span>· a {people.map((id) => usersById[id]?.name.split(' ')[0] ?? '?').join(', ')}</span>
                                                {t.dueDate && <span className={cn(overdue && 'font-semibold text-[#C4442A]')}>· {overdue ? `scaduto ${lateLabel(t, now)}` : `scade ${dueLabel(t.dueDate, now)}`}</span>}
                                            </span>
                                        </span>
                                        <span className="flex items-center gap-2">
                                            {people.slice(0, 2).map((id) => (
                                                <Avatar key={id} className="h-7 w-7" title={usersById[id]?.name}><AvatarImage src={getUserAvatar(usersById[id])} alt="" /><AvatarFallback className="text-[9px]">{getInitials(usersById[id]?.name ?? '?')}</AvatarFallback></Avatar>
                                            ))}
                                            <span className={cn('inline-flex h-6 items-center whitespace-nowrap rounded-md px-2 text-[12px] font-semibold', HANDED_TONE[st])}>{HANDED_LABEL[st]}</span>
                                        </span>
                                    </button>
                                );
                            })}
                            {handed.length > 12 && <p className="px-5 py-2.5 text-xs text-[#5F626B]">e altri {handed.length - 12} · <Link href="/lavoro" className={link}>tutti in Lavoro</Link></p>}
                        </section>
                    )}

                    {/* ───── Prossimi giorni ───── */}
                    <section aria-label="Prossimi giorni" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title="Prossimi giorni" hint="raggruppati per giorno" count={groups.week.length} />
                        {groups.week.length === 0 && <p className="px-5 py-4 text-sm text-[#5F626B]">Settimana libera, per ora.</p>}
                        {week.map((g) => {
                            if (weekShown >= weekRowsMax) return null;
                            const rows = g.tasks.slice(0, weekRowsMax - weekShown);
                            weekShown += rows.length;
                            return (
                                <div key={g.day}>
                                    <div className="border-b border-[#ECE9E1] bg-[#FAF9F5] px-5 py-2 text-[11.5px] font-bold uppercase tracking-[0.3px] text-[#7E818A]">{dayHeading(g.day)}{g.minutes ? ` · ${fmtMin(g.minutes)} previsti` : ''}</div>
                                    {rows.map((t) => taskRow(t, 'week'))}
                                </div>
                            );
                        })}
                        {(groups.week.length > weekShown || groups.later > 0) && (
                            <p className="border-t border-[#ECE9E1] px-5 py-3 text-[13px] text-[#5F626B]">
                                {groups.week.length > weekShown && <>e {groups.week.length - weekShown === 1 ? 'un altro' : `altri ${groups.week.length - weekShown}`} entro sette giorni · <Link href="/calendario?view=agenda" className={link}>vedi nel calendario</Link></>}
                                {groups.week.length > weekShown && groups.later > 0 && ' · '}
                                {groups.later > 0 && <>{groups.later === 1 ? 'un altro' : `altri ${groups.later}`} più in là: <Link href="/lavoro" className={link}>tutti in Lavoro</Link></>}
                            </p>
                        )}
                    </section>
                </div>

                <aside className="flex flex-col gap-5">
                    {/* ───── Oggi in numeri ───── */}
                    <section aria-label="Oggi in numeri" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <span className="text-[13px] text-[#7E818A]">Oggi in numeri</span>
                        <span className="text-[32px] font-semibold leading-none tracking-[-1px]">{totalMin ? fmtMin(totalMin) : '0 min'}{mine && <span className="ml-2 text-sm font-medium tracking-normal text-[#5F626B]">su 8 h</span>}</span>
                        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[#ECE9E1]" aria-hidden="true">
                            {m.done > 0 && <span className="bg-[#1F8A5B]" style={{ width: `${(m.done / scale) * 100}%` }} />}
                            {m.planned > 0 && <span className="bg-[#F5C518]" style={{ width: `${(m.planned / scale) * 100}%` }} />}
                            {m.activities > 0 && <span className="bg-[#7B4FE0]" style={{ width: `${(m.activities / scale) * 100}%` }} />}
                        </div>
                        <div className="flex flex-col gap-1.5 text-[13px] text-[#5F626B]">
                            <span className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#1F8A5B]" />fatto<b className="ml-auto font-semibold text-[#141518]">{fmtMin(m.done)}</b></span>
                            <span className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#F5C518]" />task che restano<b className="ml-auto font-semibold text-[#141518]">{fmtMin(m.planned)}</b></span>
                            <span className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#7B4FE0]" /><span className="truncate">{activityLegend}</span><b className="ml-auto font-semibold text-[#141518]">{fmtMin(m.activities)}</b></span>
                        </div>
                        {mine && totalMin > WORKDAY_MIN && <p className="text-xs leading-relaxed text-[#7E818A]">Giornata piena{groups.overdue.length ? ': i task scaduti non ci stanno. Spostane qualcuno o chiedi una mano.' : '.'}</p>}
                        {runningTask && <p className="text-xs text-[#5F626B]">Timer attivo su <button type="button" onClick={() => setOpenTaskId(runningTask.id)} className="font-semibold text-[#141518] hover:underline">{runningTask.title}</button>.</p>}
                    </section>

                    {/* ───── Fermi dal cliente ───── */}
                    <section aria-label="Fermi dal cliente" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title="Fermi dal cliente" count={groups.waitingClient.length} />
                        {groups.waitingClient.length === 0 && <p className="px-5 py-4 text-sm text-[#5F626B]">Nessun task aspetta il cliente da più di tre giorni.</p>}
                        {groups.waitingClient.slice(0, 5).map((t) => {
                            const days = waitingDays(t, now);
                            return (
                                <div key={t.id} className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-3 border-b border-[#ECE9E1] px-5 py-3.5 last:border-b-0">
                                    <span className={cn('flex flex-col text-[22px] font-bold leading-none', (days ?? 0) >= 10 ? 'text-[#C4442A]' : 'text-[#8A6A00]')}>{days ?? '—'}<span className="mt-1 text-[11px] font-medium text-[#7E818A]">giorni</span></span>
                                    <span className="flex min-w-0 flex-col gap-0.5">
                                        <span className="truncate text-sm font-semibold">{t.title}</span>
                                        <span className="truncate text-xs font-semibold text-[#5F626B]">{clientsById[t.clientId]?.name ?? ''}</span>
                                        <button type="button" onClick={() => setOpenTaskId(t.id)} className="mt-1.5 w-fit rounded-lg border border-[#DCD8CE] bg-white px-2.5 py-1 text-xs font-semibold hover:bg-[#FAF9F5]">Apri e sollecita</button>
                                    </span>
                                </div>
                            );
                        })}
                        {groups.waitingClient.length > 5 && <p className="px-5 py-2.5 text-xs text-[#5F626B]">e altri {groups.waitingClient.length - 5}</p>}
                    </section>

                    {/* ───── Post del PED fermi ───── */}
                    {extra && extra.pending.byClient.length > 0 && (
                        <section aria-label="Post fermi" className={cn(card, 'overflow-hidden')}>
                            <SectionHead title="Post del PED fermi" count={extra.pending.requested + extra.pending.changes} />
                            {extra.pending.byClient.slice().sort((a, b) => (b.requested + b.changes) - (a.requested + a.changes)).slice(0, 4).map((c) => (
                                <Link key={c.clientId} href={`/clienti/${c.clientId}`} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3 border-b border-[#ECE9E1] px-5 py-2.5 last:border-b-0 hover:bg-[#FAF9F5]">
                                    <span className="text-base font-bold text-[#8A6A00]">{c.requested + c.changes}</span>
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{c.name}</span><span className="truncate text-xs text-[#5F626B]">{c.changes ? `${c.changes} con modifiche` : ''}{c.changes && c.requested ? ' · ' : ''}{c.requested ? `${c.requested} in attesa di risposta` : ''}</span></span>
                                </Link>
                            ))}
                        </section>
                    )}

                    {/* ───── Prossima data fissa ───── */}
                    {mailDate && extra && currentUser.role === 'Amministratore' && (
                        <section data-paper-keep={mailSoon || undefined} aria-label="Prossima data fissa" className={cn('flex flex-col gap-1.5 rounded-2xl px-5 py-4', mailSoon ? 'bg-[#141518] text-[#F3F1EB]' : card)}>
                            <span className={cn('text-xs', mailSoon ? 'text-[#B9BBC2]' : 'text-[#7E818A]')}>{localDay(mailDate) === localDay(now) ? 'Oggi' : new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(mailDate)}</span>
                            <span className="text-[17px] font-semibold leading-snug">Parte la mail mensile dei KPI a {extra.mail.included} clienti</span>
                            {extra.mail.missingProfile.length > 0 ? (
                                <span className={cn('text-xs', mailSoon ? 'text-[#F7E7A6]' : 'text-[#C4442A]')}>{extra.mail.missingProfile.length} senza profilo: {extra.mail.missingProfile.map((c) => c.name).join(', ')} · <Link href="/admin/report-mensile" className={cn('font-semibold', mailSoon ? 'text-[#F5C518]' : 'text-[#8A6A00]')}>sistemali</Link></span>
                            ) : <span className={cn('text-xs', mailSoon ? 'text-[#B9BBC2]' : 'text-[#5F626B]')}>tutti hanno un profilo · <Link href="/cruscotto" className={cn('font-semibold underline', mailSoon ? 'text-[#F3F1EB]' : 'text-[#8A6A00]')}>controlla nel Cruscotto</Link></span>}
                        </section>
                    )}
                </aside>
            </div>
            <TaskDetailDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
            {decisionDialog}
        </div>
    );
}
