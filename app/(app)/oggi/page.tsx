'use client';
import { rejectionOf } from '@/lib/task-decisions';
import { NewTaskButton } from '@/components/new-task-button';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { buildGiornata, dueLabel, groupTasks, oggiHeadlineParts, quickDueOptions, waitingDays, type DayBlock } from '@/lib/oggi';
import { localDay, nextMailDate, type CruscottoPayload } from '@/lib/cruscotto';
import { fmtMin } from '@/lib/lavoro';
import { updateTask } from '@/lib/actions';
import type { AgendaItem } from '@/lib/agenda';
import type { Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { DecisionButtons, useTaskDecision } from '@/components/task-decision';
import { FilterBar, PillSelect, Segmented } from '@/components/filter-bar';

/*
 * «Oggi»: cosa faccio adesso. Una sola lista della giornata in ordine di tempo (attività passate, i task di oggi, quelli
 * che aspettano la mia approvazione, le attività a venire), poi le scadute e i prossimi sette giorni. A destra le ore
 * della giornata, i task fermi dal cliente, i post del PED fermi per cliente e la prossima data fissa.
 * Logica pura in lib/oggi.ts; una sola chiamata a /api/cruscotto per mail KPI e post fermi.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';
const STATUS_TONE: Record<string, string> = {
    'Da Fare': 'bg-[#F3F1EB] text-[#141518]', 'In Lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'In Approvazione': 'bg-[#D6E1FB] text-[#2E63E8]', 'In Approvazione Cliente': 'bg-[#E6DDFA] text-[#7B4FE0]',
};
const WORK_DAY_MIN = 8 * 60;

function dateHeading(now: Date): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return `${s.charAt(0).toUpperCase() + s.slice(1)} · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export default function OggiPage() {
    const { currentUser, isLoadingLayout, users, allTasks, calendarActivities, isLoadingWorkData, clientsById, projectsById, activityTypes, startTimer, stopTimer, isTimerRunning, refetchData } = useLayoutData();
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
    const mailDate = extra ? nextMailDate(extra.mail.sendDay, now) : null;
    const mailSoon = mailDate ? (mailDate.getTime() - now.getTime()) / 86_400_000 <= 7 : false;
    const showAssignee = !mine;
    const headline = oggiHeadlineParts(groups, mine ? 'mine' : 'team');
    const runningTask = allTasks.find((t) => isTimerRunning(t.id));
    const totalMin = giornata.minutes.done + giornata.minutes.planned + giornata.minutes.activities;

    const moveDue = async (t: Task, iso: string, label: string) => {
        try { await updateTask(t.id, { dueDate: iso }, currentUser.id, canApprove, false); void refetchData('tasks'); toast.success(`«${t.title}» spostato a ${label.toLowerCase()}`); }
        catch (e: any) { toast.error(e?.message || 'Non sono riuscita a spostarlo'); }
    };

    /** Una riga task: cliente, titolo, metadati e azioni. `tone` colora lo sfondo; `compact` per i prossimi giorni. */
    const taskRow = (t: Task, opts: { tone?: 'red' | 'amber' | 'now' | 'approve'; compact?: boolean; move?: boolean } = {}) => {
        const client = clientsById[t.clientId];
        const project = t.projectId ? projectsById[t.projectId] : undefined;
        const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
        const creator = t.createdBy ? usersById[t.createdBy] : undefined;
        const color = t.activityType ? typeColor[t.activityType] : undefined;
        const running = isTimerRunning(t.id);
        const estMin = t.estimatedDuration || 0;
        const spentMin = Math.round((t.timeSpent || 0) / 60);
        const over = estMin > 0 && spentMin > estMin;
        const inApproval = t.status === 'In Approvazione' || t.status === 'In Approvazione Cliente';
        const due = dueLabel(t.dueDate, now);
        const lateDays = opts.tone === 'red' && t.dueDate ? Math.floor((now.getTime() - new Date(t.dueDate).getTime()) / 86_400_000) : 0;
        return (
            <div
                key={t.id} role="link" tabIndex={0} onClick={() => setOpenTaskId(t.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenTaskId(t.id); } }}
                aria-label={`Apri il task ${t.title}`}
                className={cn(
                    'grid w-full cursor-pointer items-center gap-3 border-b border-[#ECE9E1] py-2.5 pl-3 pr-4 text-left last:border-b-0 hover:bg-[#FAF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]',
                    opts.compact ? 'grid-cols-[28px_minmax(0,1fr)_auto]' : 'grid-cols-[34px_minmax(0,1fr)_auto]',
                    opts.tone === 'red' && 'bg-[#FBEFEC]/50', opts.tone === 'now' && running && 'bg-[#FFF6D1]',
                )}
                style={{ boxShadow: `inset 4px 0 0 ${opts.tone === 'approve' ? '#2E63E8' : opts.tone === 'red' ? '#C4442A' : (color ?? '#DCD8CE')}` }}
            >
                <ClientMark client={client} size={opts.compact ? 28 : 34} />
                <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className={cn('truncate font-semibold leading-snug', opts.compact ? 'text-sm' : 'text-[15px]')}>{t.title}</span>
                        {rejectionOf(t) && <span className="inline-flex h-5 shrink-0 items-center rounded bg-[#FBEFEC] px-1.5 text-[11px] font-bold text-[#C4442A]" title={rejectionOf(t)!.reason}>↩ Rifiutato{rejectionOf(t)!.times > 1 ? ` ×${rejectionOf(t)!.times}` : ''}</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5F626B]">
                        <span className="truncate font-semibold text-[#141518]">{client?.name ?? 'Senza cliente'}</span>
                        {project && !opts.compact && <span className="truncate">· {project.name}</span>}
                        {t.activityType && <span className="inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold" style={{ background: color ? `${color}22` : '#ECE9E1', color: color ?? '#5F626B' }}>{t.activityType}</span>}
                        {(t.status !== 'Da Fare' || !opts.compact) && <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold', STATUS_TONE[t.status] ?? 'bg-[#F3F1EB]')}>{t.status === 'In Approvazione Cliente' ? 'Attesa cliente' : t.status}</span>}
                        {(t.priority === 'Critica' || t.priority === 'Alta') && <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-bold', t.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#FFF6D1] text-[#8A6A00]')}>{t.priority}</span>}
                        {estMin > 0 && <span className={cn(over && 'font-semibold text-[#C4442A]')}>{spentMin ? `${fmtMin(spentMin)} su ` : ''}{fmtMin(estMin)}{spentMin ? (over ? ` · oltre di ${fmtMin(spentMin - estMin)}` : ` · ${Math.round((spentMin / estMin) * 100)}%`) : ' previste'}</span>}
                        {inApproval && (t.attachments?.length ?? 0) > 0 && <span>📎 {t.attachments!.length}</span>}
                        {creator && creator.id !== assignee?.id && opts.tone !== 'approve' && <span>· da {creator.name.split(' ')[0]}</span>}
                        {opts.tone === 'approve' && assignee && <span>· fatto da {assignee.name.split(' ')[0]}</span>}
                    </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {due && <span className={cn('mr-1 whitespace-nowrap text-xs font-semibold', opts.tone === 'red' ? 'text-[#C4442A]' : opts.tone === 'now' ? 'text-[#8A6A00]' : 'text-[#5F626B]')}>{due}{lateDays > 1 ? ` · ${lateDays} g` : ''}</span>}
                    {showAssignee && opts.tone !== 'approve' && (
                        <Avatar className="h-6 w-6" title={assignee?.name}><AvatarImage src={getUserAvatar(assignee)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(assignee?.name ?? '?')}</AvatarFallback></Avatar>
                    )}
                    <DecisionButtons task={t} decisions={decisionsFor(t).filter((d) => d !== 'delete' && d !== 'send-client')} ask={ask} compact />
                    {!inApproval && (running ? (
                        <button type="button" onClick={() => stopTimer(t.id)} className="inline-flex h-7 items-center gap-1 rounded-md bg-[#141518] px-2 text-xs font-semibold text-white"><Square className="h-3 w-3" />Ferma</button>
                    ) : (
                        <button type="button" onClick={() => startTimer(t)} title="Avvia il timer" aria-label="Avvia il timer" className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCD8CE] bg-white px-2 text-xs font-semibold hover:bg-[#FAF9F5]"><Play className="h-3 w-3" />{opts.compact ? '' : 'Timer'}</button>
                    ))}
                    {opts.move && (
                        <Popover>
                            <PopoverTrigger asChild><button type="button" className="inline-flex h-7 items-center rounded-md border border-[#DCD8CE] bg-white px-2 text-xs font-semibold hover:bg-[#FAF9F5]">Sposta</button></PopoverTrigger>
                            <PopoverContent align="end" className="w-56 border-[#DCD8CE] bg-white p-2 text-[#141518]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                                <p className="px-2 pb-1 text-xs text-[#5F626B]">Nuova scadenza</p>
                                {quickDueOptions(now).map((o) => <button key={o.label} type="button" onClick={() => moveDue(t, o.iso, o.label)} className="block w-full rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-[#F3F1EB]">{o.label}</button>)}
                                <label className="mt-1 block border-t border-[#ECE9E1] px-2 pt-2 text-xs text-[#5F626B]">Oppure una data
                                    <input type="date" min={localDay(now)} onChange={(e) => { if (e.target.value) moveDue(t, new Date(`${e.target.value}T00:00:00`).toISOString(), e.target.value); }} className="mt-1 h-8 w-full rounded-md border border-[#DCD8CE] px-2 text-sm text-[#141518]" />
                                </label>
                            </PopoverContent>
                        </Popover>
                    )}
                </span>
            </div>
        );
    };

    /** Una riga attività: orario, titolo, calendario/risorsa, persone. */
    const activityRow = (a: AgendaItem, past: boolean) => {
        const cal = a.calendarId ? calById[a.calendarId] : undefined;
        const color = cal?.color || a.color || '#0E8A7E';
        const people = a.userIds.map((id) => usersById[id]).filter(Boolean);
        const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
        return (
            <Link key={a.id} href={`/calendario?day=${a.day}`} className={cn('grid w-full grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#ECE9E1] py-2.5 pl-3 pr-4 last:border-b-0 hover:brightness-[0.98]', past ? 'bg-[#F7FBF9]' : 'bg-[#F2FAF8]')} style={{ boxShadow: `inset 4px 0 0 ${color}` }}>
                <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg text-white" style={{ background: color }} aria-hidden="true"><span className="text-[13px] font-bold">{(cal?.name ?? a.title).slice(0, 1).toUpperCase()}</span></span>
                <span className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-sm font-semibold leading-snug">{a.title}{a.resource ? <span className="font-normal text-[#5F626B]"> · {a.resource}</span> : null}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5F626B]">
                        <span className="inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold" style={{ background: `${color}26`, color: '#141518' }}>{cal?.name ?? 'Personale'}</span>
                        <span>{a.when}</span>{clients.length > 0 && <span>· {clients.join(', ')}</span>}
                        {people.length > 0 && <span className="flex -space-x-1.5">{people.slice(0, 4).map((u) => <Avatar key={u.id} className="h-5 w-5 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}</span>}
                    </span>
                </span>
                <span className="text-xs font-semibold text-[#5F626B]">{past ? 'fatta ✓' : 'apri'}</span>
            </Link>
        );
    };

    const block = (b: DayBlock) => (
        <div key={b.id} className="grid grid-cols-[104px_minmax(0,1fr)] border-t border-[#ECE9E1] first:border-t-0">
            <div className="relative pl-4 pr-3 pt-3 text-xs font-semibold leading-tight text-[#5F626B] after:absolute after:bottom-0 after:right-0 after:top-0 after:w-px after:bg-[#ECE9E1]">{b.label}</div>
            <div className="flex min-w-0 flex-col">
                {b.activities.map((a) => activityRow(a, b.id === 'done'))}
                {b.tasks.map((t) => taskRow(t, { tone: b.id === 'approve' ? 'approve' : b.id === 'waiting' ? 'amber' : 'now' }))}
                {b.id === 'now' && b.tasks.length === 0 && <p className="px-4 py-3 text-sm text-[#5F626B]">Niente in scadenza oggi{giornata.blocks.some((x) => x.id === 'later') ? ': restano le attività qui sotto.' : '.'}</p>}
            </div>
        </div>
    );

    const section = (title: string, hint: string, count: number, tone: 'red' | 'none', children: React.ReactNode) => (
        <section aria-label={title} className={cn(card, 'overflow-hidden')}>
            <div className={cn('flex items-baseline justify-between px-4 py-2.5', tone === 'red' ? 'bg-[#FBEFEC]' : 'bg-[#F3F1EB]')}>
                <h2 className="flex items-baseline gap-2 text-sm font-semibold">{title}<span className="text-xs font-normal text-[#5F626B]">{hint}</span></h2>
                <span className={cn('text-xs font-semibold', tone === 'red' && count ? 'text-[#C4442A]' : 'text-[#5F626B]')}>{count}</span>
            </div>
            {children}
        </section>
    );

    const weekShown = groups.week.slice(0, 5);
    const pendingByClient = (extra?.pending.byClient ?? []).slice().sort((a, b) => (b.requested + b.changes) - (a.requested + a.changes)).slice(0, 4);

    return (
        <div className="flex flex-col gap-5 px-8 py-7 pb-16">
            <header className="flex flex-col gap-2">
                <span className="text-sm text-[#5F626B]">{dateHeading(now)}</span>
                <h1 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.6px]">{isLoadingWorkData ? 'Sto leggendo i task…' : headline.main}</h1>
                {headline.rest && !isLoadingWorkData && <p className="text-base text-[#5F626B]">{headline.rest}</p>}
            </header>

            <FilterBar>
                <Segmented value={mine ? 'mine' : isTeam ? 'team' : 'other'} onChange={(v) => setWho(v === 'team' ? 'team' : currentUser.id)}
                    options={[{ value: 'mine', label: 'Le mie' }, { value: 'team', label: 'Tutta la squadra' }, ...(who && !mine && !isTeam ? [{ value: 'other', label: usersById[who]?.name.split(' ')[0] ?? 'Persona' }] : [])]} />
                <PillSelect label="Persona" allLabel="tutte" value={mine || isTeam ? '' : (who ?? '')} onChange={(v) => setWho(v || currentUser.id)} options={staff.map((u) => ({ value: u.id, label: u.name }))} />
                <span className="flex-1" />
                <NewTaskButton className="h-9 rounded-full text-[13px]">+ Nuovo task</NewTaskButton>
                <Link href="/calendario?action=new-activity" className="inline-flex h-9 items-center rounded-full border border-[#DCD8CE] bg-white px-3.5 text-[13px] font-semibold hover:bg-[#FAF9F5]">+ Attività</Link>
            </FilterBar>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="flex min-w-0 flex-col gap-4">
                    {section(mine ? 'La tua giornata' : isTeam ? 'La giornata della squadra' : `La giornata di ${usersById[who!]?.name.split(' ')[0] ?? ''}`, 'attività e scadenze di oggi, in ordine', giornata.count, 'none',
                        <div className="flex flex-col">{giornata.blocks.map(block)}</div>)}

                    {section('Scadute', 'la data è passata: chiudile o sposta la scadenza', groups.overdue.length, 'red',
                        groups.overdue.length === 0 ? <p className="px-4 py-3 text-sm text-[#5F626B]">Niente di scaduto.</p> : <div>{groups.overdue.map((t) => taskRow(t, { tone: 'red', move: true }))}</div>)}

                    {section('Prossimi sette giorni', 'in ordine di scadenza', groups.week.length, 'none',
                        groups.week.length === 0 ? <p className="px-4 py-3 text-sm text-[#5F626B]">Settimana libera, per ora.</p> : (
                            <div>
                                {weekShown.map((t) => taskRow(t, { compact: true }))}
                                {groups.week.length > weekShown.length && <p className="px-4 py-2.5 text-xs text-[#5F626B]">e {groups.week.length - weekShown.length === 1 ? 'un altro' : `altri ${groups.week.length - weekShown.length}`} entro sette giorni · <Link href="/calendario?view=agenda" className="font-semibold text-[#8A6A00] hover:underline">vedi nel calendario</Link></p>}
                            </div>
                        ))}
                    {groups.later > 0 && <p className="px-1 text-sm text-[#5F626B]">{groups.later === 1 ? 'Un altro task' : `Altri ${groups.later} task`} più in là o senza data: <Link href="/lavoro" className={link}>tutti in Lavoro</Link>.</p>}
                </div>

                <aside className="flex flex-col gap-4">
                    <section aria-label="Oggi in numeri" className={cn(card, 'flex flex-col gap-2 px-5 py-4')}>
                        <span className="text-xs text-[#5F626B]">Oggi in numeri</span>
                        <span className="text-[28px] font-semibold leading-none tracking-[-0.6px]">{totalMin ? fmtMin(totalMin) : '0 min'}<span className="ml-1.5 text-[13px] font-normal text-[#5F626B]">{mine ? 'previste su 8 h' : 'previste'}</span></span>
                        <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-[#ECE9E1]" aria-hidden="true">
                            <span className="bg-[#1F8A5B]" style={{ width: `${Math.min(100, (giornata.minutes.done / WORK_DAY_MIN) * 100)}%` }} />
                            <span className="bg-[#F5C518]" style={{ width: `${Math.min(100, (giornata.minutes.planned / WORK_DAY_MIN) * 100)}%` }} />
                            <span className="bg-[#0E8A7E]" style={{ width: `${Math.min(100, (giornata.minutes.activities / WORK_DAY_MIN) * 100)}%` }} />
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5F626B]">
                            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[#1F8A5B] align-middle" />fatto {fmtMin(giornata.minutes.done)}</span>
                            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[#F5C518] align-middle" />task {fmtMin(giornata.minutes.planned)}</span>
                            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[#0E8A7E] align-middle" />attività {fmtMin(giornata.minutes.activities)}</span>
                        </div>
                        {runningTask && <p className="pt-1 text-xs text-[#5F626B]">Timer attivo su <button type="button" onClick={() => setOpenTaskId(runningTask.id)} className="font-semibold text-[#141518] hover:underline">{runningTask.title}</button>.</p>}
                    </section>

                    <section aria-label="Fermi dal cliente" className={cn(card, 'overflow-hidden')}>
                        <div className="flex items-baseline justify-between bg-[#F3F1EB] px-4 py-2.5"><h2 className="text-sm font-semibold">Fermi dal cliente</h2><span className="text-xs font-semibold text-[#5F626B]">{groups.waitingClient.length}</span></div>
                        {groups.waitingClient.length === 0 && <p className="px-4 py-3 text-sm text-[#5F626B]">Nessun task aspetta il cliente da più di tre giorni.</p>}
                        {groups.waitingClient.slice(0, 6).map((t) => {
                            const days = waitingDays(t, now);
                            return (
                                <button key={t.id} type="button" onClick={() => setOpenTaskId(t.id)} className="grid w-full grid-cols-[40px_minmax(0,1fr)] items-center gap-3 border-t border-[#ECE9E1] px-4 py-2.5 text-left hover:bg-[#FAF9F5]">
                                    <span className={cn('text-sm font-bold', (days ?? 0) >= 10 ? 'text-[#C4442A]' : 'text-[#8A6A00]')}>{days === null ? '—' : `${days} g`}</span>
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{t.title}</span><span className="truncate text-xs text-[#5F626B]">{clientsById[t.clientId]?.name ?? ''}</span></span>
                                </button>
                            );
                        })}
                        {groups.waitingClient.length > 6 && <p className="border-t border-[#ECE9E1] px-4 py-2 text-xs text-[#5F626B]">e altri {groups.waitingClient.length - 6}</p>}
                        <p className="border-t border-[#ECE9E1] px-4 py-2.5 text-xs leading-relaxed text-[#5F626B]">Un sollecito gentile dopo tre giorni, uno più deciso dopo dieci: il cliente non vede questa lista.</p>
                    </section>

                    {extra && pendingByClient.length > 0 && (
                        <section aria-label="Post fermi" className={cn(card, 'overflow-hidden')}>
                            <div className="flex items-baseline justify-between bg-[#F3F1EB] px-4 py-2.5"><h2 className="text-sm font-semibold">Post del PED fermi</h2><span className="text-xs font-semibold text-[#5F626B]">{extra.pending.requested + extra.pending.changes}</span></div>
                            {pendingByClient.map((c) => (
                                <Link key={c.clientId} href={`/clienti/${c.clientId}`} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-t border-[#ECE9E1] px-4 py-2.5 hover:bg-[#FAF9F5]">
                                    <span className="text-sm font-bold text-[#8A6A00]">{c.requested + c.changes}</span>
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{c.name}</span><span className="truncate text-xs text-[#5F626B]">{c.changes ? `${c.changes} con modifiche da fare` : ''}{c.changes && c.requested ? ' · ' : ''}{c.requested ? `${c.requested} in attesa di risposta` : ''}</span></span>
                                    <span className="text-xs font-semibold text-[#8A6A00]">apri</span>
                                </Link>
                            ))}
                            {extra.pending.byClient.length > pendingByClient.length && <Link href="/cruscotto#fermi" className="block border-t border-[#ECE9E1] px-4 py-2 text-xs font-semibold text-[#8A6A00] hover:underline">e altri {extra.pending.byClient.length - pendingByClient.length} clienti</Link>}
                        </section>
                    )}

                    {mailDate && extra && (
                        <section data-paper-keep={mailSoon || undefined} aria-label="Prossima data fissa" className={cn('flex flex-col gap-1.5 rounded-2xl px-5 py-4', mailSoon ? 'bg-[#141518] text-[#F3F1EB]' : 'border border-[#DCD8CE] bg-white')}>
                            <span className={cn('text-xs font-semibold', mailSoon ? 'text-[#B9BBC2]' : 'text-[#5F626B]')}>{localDay(mailDate) === localDay(now) ? 'Oggi' : new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(mailDate)}</span>
                            <span className="text-base font-semibold">Parte la mail mensile dei KPI a {extra.mail.included} clienti</span>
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
