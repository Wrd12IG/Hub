'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { dueLabel, groupTasks, oggiHeadline, waitingDays } from '@/lib/oggi';
import { fmtMin } from '@/lib/lavoro';
import { localDay, nextMailDate, type CruscottoPayload } from '@/lib/cruscotto';
import type { Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { AgendaStrip } from '@/components/agenda-strip';
import { DecisionButtons, useTaskDecision } from '@/components/task-decision';
import { Play, Square } from 'lucide-react';

/*
 * «Oggi»: cosa devo fare io, adesso. Tre gruppi (scadute, oggi, entro sette giorni) con i colori dei mockup,
 * i task fermi dal cliente a lato, e la prossima data fissa. Si può guardare anche per un collega o per tutta la squadra.
 * I task vengono dal contesto già caricato; una sola chiamata a /api/cruscotto per la mail KPI e i post fermi.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';
const STATUS_TONE: Record<string, string> = {
    'Da Fare': 'bg-[#F3F1EB] text-[#141518]', 'In Lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'In Approvazione': 'bg-[#D6E1FB] text-[#2E63E8]', 'In Approvazione Cliente': 'bg-[#E6DDFA] text-[#7B4FE0]',
};
const GROUP_HINT: Record<string, string> = { Scadute: 'la data è passata: chiudile o sposta la scadenza', Oggi: 'in scadenza oggi', 'Entro sette giorni': 'in ordine di scadenza' };

function dateHeading(now: Date): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function OggiPage() {
    const { currentUser, isLoadingLayout, users, allTasks, isLoadingWorkData, clientsById, projectsById, activityTypes, startTimer, stopTimer, isTimerRunning } = useLayoutData();
    const { ask, decisionsFor, dialog: decisionDialog } = useTaskDecision();
    const { authFetch } = useAuthFetch();
    const router = useRouter();
    const [now, setNow] = useState<Date | null>(null);
    const [who, setWho] = useState<string | 'team' | null>(null);
    const [extra, setExtra] = useState<Pick<CruscottoPayload, 'mail' | 'pending'> | null>(null);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);

    useEffect(() => { setNow(new Date()); }, []);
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
    const typeColor = useMemo(() => { const m: Record<string, string> = {}; for (const a of activityTypes) if (a.color) { m[a.name] = a.color; m[a.id] = a.color; } return m; }, [activityTypes]);
    const groups = useMemo(() => (now ? groupTasks(allTasks, who === 'team' ? null : who, now) : null), [allTasks, who, now]);

    if (!now || isLoadingLayout || !currentUser || !groups) return <div className="p-8 text-sm text-[#5F626B]">Sto preparando la giornata…</div>;

    const mine = who === currentUser.id;
    const isTeam = who === 'team';
    const mailDate = extra ? nextMailDate(extra.mail.sendDay, now) : null;
    const mailSoon = mailDate ? (mailDate.getTime() - now.getTime()) / 86_400_000 <= 7 : false;
    const showAssignee = !mine;

    const row = (t: Task, tint: 'red' | 'amber' | 'none') => {
        const client = clientsById[t.clientId];
        const project = t.projectId ? projectsById[t.projectId] : undefined;
        const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
        const creator = t.createdBy ? usersById[t.createdBy] : undefined;
        const color = t.activityType ? typeColor[t.activityType] : undefined;
        const running = isTimerRunning(t.id);
        const estMin = t.estimatedDuration || 0;
        const spentMin = Math.round((t.timeSpent || 0) / 60);
        return (
            <div
                key={t.id} role="link" tabIndex={0} onClick={() => setOpenTaskId(t.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenTaskId(t.id); } }}
                aria-label={`Apri il task ${t.title}`}
                className={cn(
                    'grid w-full cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#ECE9E1] px-4 py-3 text-left last:border-b-0 hover:bg-[#FAF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]',
                    tint === 'red' && 'bg-[#FBEFEC]/60', tint === 'amber' && 'bg-[#FFF6D1]/50', running && 'ring-2 ring-inset ring-[#F5C518]',
                )}
                style={{ boxShadow: `inset 4px 0 0 ${color ?? '#DCD8CE'}` }}
            >
                <ClientMark client={client} size={36} />
                <span className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-[15px] font-semibold leading-snug">{t.title}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5F626B]">
                        <span className="truncate font-semibold text-[#141518]">{client?.name ?? 'Senza cliente'}</span>
                        {project && <span className="truncate">· {project.name}</span>}
                        {t.activityType && <span className="inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold" style={{ background: color ? `${color}22` : '#ECE9E1', color: color ?? '#5F626B' }}>{t.activityType}</span>}
                        <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold', STATUS_TONE[t.status] ?? 'bg-[#F3F1EB]')}>{t.status === 'In Approvazione Cliente' ? 'Attesa cliente' : t.status}</span>
                        {(t.priority === 'Critica' || t.priority === 'Alta') && <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-bold', t.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#FFF6D1] text-[#8A6A00]')}>{t.priority}</span>}
                        {estMin > 0 && <span>{spentMin ? `${fmtMin(spentMin)} su ` : ''}{fmtMin(estMin)}{spentMin ? '' : ' previste'}</span>}
                        {creator && creator.id !== assignee?.id && <span>· da {creator.name.split(' ')[0]}</span>}
                    </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                    <span className={cn('whitespace-nowrap text-xs font-semibold', tint === 'red' ? 'text-[#C4442A]' : tint === 'amber' ? 'text-[#8A6A00]' : 'text-[#5F626B]')}>{dueLabel(t.dueDate, now)}</span>
                    {showAssignee && (
                        <Avatar className="h-6 w-6" title={assignee?.name}><AvatarImage src={getUserAvatar(assignee)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(assignee?.name ?? '?')}</AvatarFallback></Avatar>
                    )}
                    <DecisionButtons task={t} decisions={decisionsFor(t).filter((d) => d !== 'delete' && d !== 'send-client')} ask={ask} compact />
                    {running ? (
                        <button type="button" onClick={(e) => { e.stopPropagation(); stopTimer(t.id); }} className="inline-flex h-7 items-center gap-1 rounded-md bg-[#141518] px-2 text-xs font-semibold text-white"><Square className="h-3 w-3" />Ferma</button>
                    ) : (
                        <button type="button" onClick={(e) => { e.stopPropagation(); startTimer(t); }} title="Avvia il timer" className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCD8CE] bg-white px-2 text-xs font-semibold hover:bg-[#FAF9F5]"><Play className="h-3 w-3" />Timer</button>
                    )}
                </span>
            </div>
        );
    };

    const group = (title: string, items: Task[], tint: 'red' | 'amber' | 'none', empty: string) => (
        <section aria-label={title} className={cn(card, 'overflow-hidden')}>
            <div className={cn('flex items-baseline justify-between px-4 py-2.5', tint === 'red' ? 'bg-[#FBEFEC]' : tint === 'amber' ? 'bg-[#FFF6D1]' : 'bg-[#F3F1EB]')}>
                <h2 className="flex items-baseline gap-2 text-sm font-semibold">{title}<span className="text-xs font-normal text-[#5F626B]">{GROUP_HINT[title]}</span></h2>
                <span className={cn('text-xs font-semibold', tint === 'red' && items.length ? 'text-[#C4442A]' : 'text-[#5F626B]')}>{items.length}</span>
            </div>
            {items.length === 0 ? <p className="border-t border-[#ECE9E1] px-4 py-3 text-sm text-[#5F626B]">{empty}</p> : <div className="border-t border-[#ECE9E1]">{items.map((t) => row(t, tint))}</div>}
        </section>
    );

    return (
        <div className="flex flex-col gap-5 px-8 py-7 pb-16">
            <header className="flex flex-col gap-3">
                <span className="text-sm text-[#5F626B]">{dateHeading(now)}</span>
                <h1 className="max-w-3xl text-[26px] font-semibold leading-[1.15] tracking-[-0.6px]">{isLoadingWorkData ? 'Sto leggendo i task…' : oggiHeadline(groups, mine ? 'mine' : 'team')}</h1>
                <div className="flex flex-wrap items-center gap-2 pt-1" role="group" aria-label="Di chi">
                    <Chip active={mine} onClick={() => setWho(currentUser.id)}>Le mie</Chip>
                    <Chip active={isTeam} onClick={() => setWho('team')}>Tutta la squadra</Chip>
                    <span className="mx-1 h-5 w-px bg-[#DCD8CE]" />
                    {staff.map((u) => <Chip key={u.id} active={who === u.id} onClick={() => setWho(u.id)}>{u.name.split(' ')[0]}</Chip>)}
                </div>
            </header>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="flex min-w-0 flex-col gap-4">
                    <AgendaStrip now={now} userId={isTeam ? null : who} compact />
                    {group('Scadute', groups.overdue, 'red', 'Niente di scaduto.')}
                    {group('Oggi', groups.today, 'amber', 'Niente in scadenza oggi.')}
                    {group('Entro sette giorni', groups.week, 'none', 'Settimana libera, per ora.')}
                    {groups.later > 0 && <p className="px-1 text-sm text-[#5F626B]">{groups.later === 1 ? 'Un altro task' : `Altri ${groups.later} task`} più in là o senza data: <Link href="/lavoro" className={link}>tutti in Lavoro</Link>.</p>}
                </div>

                <aside className="flex flex-col gap-4">
                    <section aria-label="Fermi dal cliente" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Fermi dal cliente</h2>
                            <span className="text-xs text-[#5F626B]">{groups.waitingClient.length}</span>
                        </div>
                        {groups.waitingClient.length === 0 && <p className="text-sm text-[#5F626B]">Nessun task aspetta il cliente da più di tre giorni.</p>}
                        {groups.waitingClient.slice(0, 6).map((t) => {
                            const days = waitingDays(t, now);
                            return (
                                <button key={t.id} type="button" onClick={() => setOpenTaskId(t.id)} className="grid w-full grid-cols-[44px_minmax(0,1fr)] items-start gap-3 text-left hover:underline">
                                    <span className={cn('text-sm font-semibold', (days ?? 0) >= 10 ? 'text-[#C4442A]' : 'text-[#8A6A00]')}>{days === null ? '—' : `${days} g`}</span>
                                    <span className="flex min-w-0 flex-col">
                                        <span className="truncate text-sm font-semibold">{t.title}</span>
                                        <span className="truncate text-xs text-[#5F626B]">{clientsById[t.clientId]?.name ?? ''}</span>
                                    </span>
                                </button>
                            );
                        })}
                        {groups.waitingClient.length > 6 && <span className="text-xs text-[#5F626B]">e altri {groups.waitingClient.length - 6}</span>}
                        <p className="text-xs leading-relaxed text-[#5F626B]">Un sollecito gentile dopo tre giorni, uno più deciso dopo dieci: il cliente non vede questa lista.</p>
                    </section>

                    {extra && (extra.pending.requested + extra.pending.changes) > 0 && (
                        <section aria-label="Post fermi" className={cn(card, 'flex flex-col gap-2 px-5 py-4')}>
                            <h2 className="text-base font-semibold">Post del PED fermi</h2>
                            <p className="text-sm text-[#3E424D]">
                                {extra.pending.requested ? `${extra.pending.requested} dal cliente` : ''}{extra.pending.requested && extra.pending.changes ? ', ' : ''}{extra.pending.changes ? `${extra.pending.changes} con modifiche da fare` : ''}, su {extra.pending.clients} {extra.pending.clients === 1 ? 'cliente' : 'clienti'}.
                            </p>
                            <Link href="/cruscotto#fermi" className={link}>Vedi per cliente</Link>
                        </section>
                    )}

                    {mailDate && extra && (
                        <section aria-label="Prossima data fissa" className={cn('flex flex-col gap-2 rounded-2xl px-5 py-4', mailSoon ? 'bg-[#141518] text-[#F3F1EB]' : 'border border-[#DCD8CE] bg-white')}>
                            <span className={cn('text-xs font-semibold', mailSoon ? 'text-[#B9BBC2]' : 'text-[#5F626B]')}>{localDay(mailDate) === localDay(now) ? 'Oggi' : new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(mailDate)}</span>
                            <span className="text-sm font-semibold">Parte la mail mensile dei KPI a {extra.mail.included} clienti</span>
                            {extra.mail.missingProfile.length > 0 ? (
                                <>
                                    <span className={cn('text-xs', mailSoon ? 'text-[#F7E7A6]' : 'text-[#C4442A]')}>{extra.mail.missingProfile.length} senza profilo: {extra.mail.missingProfile.map((c) => c.name).join(', ')}</span>
                                    <Link href="/admin/report-mensile" className={cn('text-xs font-semibold', mailSoon ? 'text-[#F5C518]' : 'text-[#8A6A00]')}>Sistemali ora</Link>
                                </>
                            ) : <span className={cn('text-xs', mailSoon ? 'text-[#B9BBC2]' : 'text-[#5F626B]')}>tutti hanno un profilo</span>}
                        </section>
                    )}
                </aside>
            </div>
            <TaskDetailDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
            {decisionDialog}
        </div>
    );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button" onClick={onClick} aria-pressed={active}
            className={cn(
                'h-8 rounded-full px-3 text-[13px] font-semibold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]',
                active ? 'bg-[#141518] text-white' : 'border border-[#DCD8CE] bg-white text-[#141518] hover:bg-[#FAF9F5]',
            )}
        >
            {children}
        </button>
    );
}

