'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Play, Square } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { boardHeadline, buildBoard, COLUMN_LABEL, dropPlan, isLate, type ColumnId } from '@/lib/lavoro';
import { updateTask } from '@/lib/actions';
import { toast } from 'sonner';
import { dueLabel, waitingDays } from '@/lib/oggi';
import type { Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { DecisionButtons, useTaskDecision } from '@/components/task-decision';
import { taskPeople } from '@/lib/task-people';
import { LavoroNav } from '@/components/lavoro-nav';
import { AgendaStrip } from '@/components/agenda-strip';

/*
 * «Lavoro»: la lavagna dal mockup «Area staff · Lavoro». Quattro colonne, filtro per persona, timer dal pannello
 * dell'Hub. La scheda del task (stato, allegati, commenti) resta quella di /tasks: qui si guarda e si sceglie.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const PRIORITY_DOT: Record<string, string> = { Critica: 'bg-[#C4442A]', Alta: 'bg-[#F5C518]', Media: 'bg-[#B9BBC2]', Bassa: 'bg-[#DCD8CE]' };
const COLUMNS: ColumnId[] = ['todo', 'doing', 'review', 'client'];
const selectCls = 'h-9 max-w-[220px] rounded-[10px] border border-[#DCD8CE] bg-white px-2.5 text-sm text-[#141518] outline-none focus:border-[#F5C518] focus:ring-[3px] focus:ring-[#F5C518]/40';
/* Una tinta per colonna, con una logica: carta = da fare, ambra = in lavorazione da noi, blu = da approvare tra noi, viola = in mano al cliente, verde = chiuso. */
const COLUMN_TINT: Record<ColumnId, { head: string; dot: string; bg: string }> = {
    todo: { head: 'bg-[#F3F1EB]', dot: '#9A9DA6', bg: 'bg-white' },
    doing: { head: 'bg-[#FFF6D1]', dot: '#F5C518', bg: 'bg-[#FFFDF4]' },
    review: { head: 'bg-[#D6E1FB]', dot: '#2E63E8', bg: 'bg-[#F7F9FE]' },
    client: { head: 'bg-[#E6DDFA]', dot: '#7B4FE0', bg: 'bg-[#FBFAFE]' },
    done: { head: 'bg-[#E3F4EA]', dot: '#1F8A5B', bg: 'bg-[#F7FBF8]' },
};

export default function LavoroPage() {
    const { currentUser, isLoadingLayout, users, allTasks, isLoadingWorkData, clientsById, projectsById, activityTypes, startTimer, stopTimer, isTimerRunning, refetchData } = useLayoutData();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [now, setNow] = useState<Date | null>(null);
    const [who, setWho] = useState<string | 'team' | null>(null);
    const [q, setQ] = useState('');
    const [clientFilter, setClientFilter] = useState<string>('');
    const [showDone, setShowDone] = useState(false);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);
    // Invia / Approva / Rifiuta direttamente dalla scheda, senza aprirla
    const { ask, decisionsFor, dialog: decisionDialog, canApprove } = useTaskDecision();
    // Trascinamento tra colonne (HTML5 nativo): la scheda porta con sé id e colonna di partenza
    const [dragging, setDragging] = useState<{ id: string; from: ColumnId } | null>(null);
    const [overCol, setOverCol] = useState<ColumnId | null>(null);

    useEffect(() => { setNow(new Date()); }, []);
    // Link diretto a un task (?taskId=…, da notifiche e dall'elenco classico): apre il dettaglio e pulisce l'indirizzo
    useEffect(() => {
        const id = searchParams.get('taskId');
        if (!id) return;
        setOpenTaskId(id);
        router.replace('/lavoro', { scroll: false });
    }, [searchParams, router]);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);
    useEffect(() => { if (currentUser && who === null) setWho(currentUser.id); }, [currentUser, who]);

    const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo' && u.id !== currentUser?.id), [users, currentUser]);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    // Il tipo di attività del task (salvato per nome) → il suo colore, quello scelto in Admin → Tipi di attività
    const typeColor = useMemo(() => {
        const m: Record<string, string> = {};
        for (const a of activityTypes) { if (a.color) { m[a.name] = a.color; m[a.id] = a.color; } }
        return m;
    }, [activityTypes]);
    const filtered = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return allTasks.filter((t) =>
            (!clientFilter || t.clientId === clientFilter) &&
            (!needle || t.title.toLowerCase().includes(needle) || (clientsById[t.clientId]?.name ?? '').toLowerCase().includes(needle)));
    }, [allTasks, q, clientFilter, clientsById]);
    // Solo i clienti che hanno task aperti, in ordine alfabetico: il menu resta corto e utile
    const clientOptions = useMemo(() => {
        const ids = new Set(allTasks.filter((t) => t.status !== 'Approvato' && t.status !== 'Annullato').map((t) => t.clientId));
        return Array.from(ids).map((cid) => clientsById[cid]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
    }, [allTasks, clientsById]);
    const board = useMemo(() => (now ? buildBoard(filtered, who === 'team' ? null : who, now) : null), [filtered, who, now]);

    const onDrop = async (to: ColumnId) => {
        const d = dragging; setDragging(null); setOverCol(null);
        if (!d || !currentUser) return;
        const t = allTasks.find((x) => x.id === d.id); if (!t) return;
        const plan = dropPlan(d.from, to, { canApprove });
        if (plan.kind === 'none') { if (plan.reason) toast.info(plan.reason); return; }
        if (plan.kind === 'ask') { ask(t, plan.decision); return; }
        try {
            await updateTask(t.id, { status: plan.status }, currentUser.id, canApprove, false);
            await refetchData('tasks');
            toast.success(`«${t.title}» → ${COLUMN_LABEL[to]}`);
        } catch (e: any) { toast.error(e?.message || 'Spostamento non riuscito'); }
    };

    if (!now || isLoadingLayout || !currentUser || !board) return <div className="p-8 text-sm text-[#5F626B]">Sto preparando la lavagna…</div>;

    const mine = who === currentUser.id;

    const cardOf = (t: Task, col: ColumnId) => {
        const client = clientsById[t.clientId];
        const project = t.projectId ? projectsById[t.projectId] : undefined;
        const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
        const people = taskPeople(t).map((id) => usersById[id]).filter(Boolean);
        const creator = t.createdBy ? usersById[t.createdBy] : undefined;
        const late = isLate(t, now);
        const running = isTimerRunning(t.id);
        const days = col === 'client' ? waitingDays(t, now) : null;
        const color = t.activityType ? typeColor[t.activityType] : undefined;
        // Nell'Hub timeSpent è in secondi (lo scrive il timer) e estimatedDuration in minuti (lo scrive il form del task)
        const spentMin = Math.round((t.timeSpent || 0) / 60);
        const estMin = t.estimatedDuration || 0;
        const over = estMin > 0 && spentMin > estMin;
        const pct = estMin > 0 ? Math.min(100, Math.round((spentMin / estMin) * 100)) : 0;
        const comments = t.comments?.length ?? 0;
        const attachments = t.attachments?.length ?? 0;
        const desc = (t.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const urgent = t.priority === 'Critica' || t.priority === 'Alta';
        const open = () => setOpenTaskId(t.id);
        return (
            <div
                key={t.id} role="link" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
                aria-label={`Apri il task ${t.title}`}
                draggable={col !== 'done'}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); setDragging({ id: t.id, from: col }); }}
                onDragEnd={() => { setDragging(null); setOverCol(null); }}
                className={cn('flex cursor-grab flex-col gap-3 rounded-xl border bg-white p-4 pl-[18px] transition-shadow hover:shadow-[0_2px_12px_rgba(20,21,24,0.08)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518] active:cursor-grabbing', late ? 'border-[#E8B4A6]' : 'border-[#ECE9E1]', running && 'ring-2 ring-[#F5C518]', dragging?.id === t.id && 'opacity-40')}
                style={{ borderLeft: `5px solid ${color ?? '#DCD8CE'}` }}
            >
                {/* chi: cliente e progetto */}
                <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                        <ClientMark client={client} size={30} />
                        <span className="flex min-w-0 flex-col">
                            <span className="truncate text-[13px] font-semibold">{client?.name ?? 'Senza cliente'}</span>
                            {project && <span className="truncate text-xs text-[#5F626B]">{project.name}</span>}
                        </span>
                    </span>
                    {urgent && <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold', t.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#FFF6D1] text-[#8A6A00]')}>{t.priority}</span>}
                </div>

                {/* cosa */}
                <div className="flex flex-col gap-1.5">
                    <span className="text-[17px] font-semibold leading-snug tracking-[-0.2px]">{t.title}</span>
                    {desc && <span className="line-clamp-2 text-[13px] leading-snug text-[#3E424D]">{desc}</span>}
                </div>

                {/* che tipo, quando esce, cosa c'è attaccato */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5F626B]">
                    {t.activityType && <span className="inline-flex h-6 items-center rounded-md px-2 text-[12px] font-semibold" style={{ background: color ? `${color}22` : '#ECE9E1', color: color ?? '#5F626B' }}>{t.activityType}</span>}
                    {t.publicationDate && <span>esce {dueLabel(t.publicationDate, now)}</span>}
                    {comments > 0 && <span title="Commenti">💬 {comments}</span>}
                    {attachments > 0 && <span title="Allegati">📎 {attachments}</span>}
                    {t.dependencies && t.dependencies.length > 0 && <span title="Aspetta altri task">⛓ {t.dependencies.length}</span>}
                </div>

                {/* tempo: linea del lavorato sul previsto */}
                {(estMin > 0 || spentMin > 0) && (
                    <div className="flex flex-col gap-1">
                        <div className="flex h-1.5 overflow-hidden rounded-full bg-[#ECE9E1]" aria-hidden="true">
                            <span className={cn('rounded-full', over ? 'bg-[#C4442A]' : pct >= 80 ? 'bg-[#F5C518]' : 'bg-[#1F8A5B]')} style={{ width: `${estMin > 0 ? pct : 100}%` }} />
                        </div>
                        <span className={cn('text-xs', over ? 'font-semibold text-[#C4442A]' : 'text-[#5F626B]')}>
                            {fmtMin(spentMin)}{estMin > 0 ? ` su ${fmtMin(estMin)} previste` : ' lavorate'}{over ? ` · oltre di ${fmtMin(spentMin - estMin)}` : estMin > 0 ? ` · ${pct}%` : ''}
                        </span>
                    </div>
                )}

                {/* quando, chi, timer */}
                <div className="flex items-center justify-between gap-2 border-t border-[#ECE9E1] pt-3">
                    <span className="flex min-w-0 flex-col gap-0.5">
                        <span className={cn('text-[13px] font-semibold', late ? 'text-[#C4442A]' : col === 'client' ? 'text-[#7B4FE0]' : 'text-[#141518]')}>
                            {col === 'client' ? (days === null ? 'in attesa del cliente' : `fermo da ${days} g`) : col === 'done' ? 'chiuso' : (dueLabel(t.dueDate, now) || 'senza scadenza')}
                        </span>
                        {creator && creator.id !== assignee?.id && <span className="truncate text-xs text-[#5F626B]">assegnato da {creator.name.split(' ')[0]}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                        {people.length > 0 && (
                            <span className="flex items-center gap-1.5" title={people.map((u) => u.name).join(', ')}>
                                <span className="flex -space-x-2">
                                    {people.slice(0, 3).map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}
                                    {people.length > 3 && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ECE9E1] text-[10px] font-semibold ring-2 ring-white">+{people.length - 3}</span>}
                                </span>
                                {!mine && people.length === 1 && <span className="text-xs text-[#5F626B]">{people[0].name.split(' ')[0]}</span>}
                            </span>
                        )}
                        {col !== 'done' && <DecisionButtons task={t} decisions={decisionsFor(t).filter((d) => d !== 'delete' && d !== 'send-client')} ask={ask} compact />}
                        {col !== 'done' && col !== 'client' && (
                            running ? (
                                <button type="button" onClick={(e) => { e.stopPropagation(); stopTimer(t.id); }} className="inline-flex h-8 items-center gap-1 rounded-md bg-[#141518] px-2.5 text-xs font-semibold text-white"><Square className="h-3 w-3" />Ferma</button>
                            ) : (
                                <button type="button" onClick={(e) => { e.stopPropagation(); startTimer(t); }} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DCD8CE] px-2.5 text-xs font-semibold hover:bg-[#FAF9F5]"><Play className="h-3 w-3" />Timer</button>
                            )
                        )}
                    </span>
                </div>
            </div>
        );
    };

    return (
        <div className="flex h-full flex-col gap-5 px-8 py-7 pb-10">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                        <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Lavoro</h1>
                        <p className="text-sm text-[#5F626B]">{isLoadingWorkData ? 'Sto leggendo i task…' : boardHeadline(board, mine ? 'mine' : 'team')}</p>
                    </div>
                    <LavoroNav />
                </div>
                <div className="flex items-center gap-2">
                    <input
                        value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un task" aria-label="Cerca"
                        className="h-10 w-64 rounded-[10px] border border-[#DCD8CE] bg-white px-3 text-sm outline-none focus:border-[#F5C518] focus:ring-[3px] focus:ring-[#F5C518]/40"
                    />
                    <Link href="/tasks" className="inline-flex h-10 items-center rounded-[10px] bg-[#F5C518] px-3.5 text-sm font-semibold text-[#141518] hover:bg-[#E9BA12]">Nuovo task</Link>
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Filtri">
                <span className="flex items-center gap-1.5" role="group" aria-label="Di chi">
                    <Chip active={mine} onClick={() => setWho(currentUser.id)}>I miei</Chip>
                    <Chip active={who === 'team'} onClick={() => setWho('team')}>Tutta la squadra</Chip>
                </span>
                <label className="flex items-center gap-2 text-sm text-[#5F626B]">
                    Persona
                    <select
                        value={mine || who === 'team' ? '' : (who ?? '')} onChange={(e) => setWho(e.target.value || currentUser.id)}
                        className={cn(selectCls, who && !mine && who !== 'team' && 'border-[#141518] font-semibold text-[#141518]')}
                    >
                        <option value="">tutte</option>
                        {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                </label>
                <label className="flex items-center gap-2 text-sm text-[#5F626B]">
                    Cliente
                    <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className={cn(selectCls, clientFilter && 'border-[#141518] font-semibold text-[#141518]')}>
                        <option value="">tutti</option>
                        {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </label>
                {(clientFilter || q || (!mine && who !== 'team')) && (
                    <button type="button" onClick={() => { setClientFilter(''); setQ(''); setWho(currentUser.id); }} className="text-sm font-semibold text-[#8A6A00] hover:underline">Azzera</button>
                )}
            </div>

            <AgendaStrip now={now} userId={who === 'team' ? null : who} compact />

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[repeat(4,minmax(340px,1fr))] xl:overflow-x-auto">
                {COLUMNS.map((col) => {
                    const items = board[col];
                    return (
                        <section
                            key={col} aria-label={COLUMN_LABEL[col]}
                            onDragOver={(e) => { if (dragging && dragging.from !== col) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overCol !== col) setOverCol(col); } }}
                            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol((c) => (c === col ? null : c)); }}
                            onDrop={(e) => { e.preventDefault(); onDrop(col); }}
                            className={cn(card, 'flex min-h-[200px] flex-col overflow-hidden transition-shadow', COLUMN_TINT[col].bg, overCol === col && 'ring-[3px] ring-[#F5C518]')}
                        >
                            <div className={cn('flex items-center justify-between border-b border-[#ECE9E1] px-4 py-3', COLUMN_TINT[col].head)}>
                                <h2 className="flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLUMN_TINT[col].dot }} />{COLUMN_LABEL[col]}</h2>
                                <span className="text-xs font-semibold text-[#5F626B]">{isLoadingWorkData && items.length === 0 ? '…' : items.length}</span>
                            </div>
                            <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
                                {isLoadingWorkData && items.length === 0 && (
                                    <div className="flex animate-pulse flex-col gap-3" aria-label="Sto leggendo i task">
                                        <div className="h-36 rounded-xl bg-[#ECE9E1]" /><div className="h-36 rounded-xl bg-[#ECE9E1]" />
                                    </div>
                                )}
                                {!isLoadingWorkData && items.length === 0 && <p className="px-1 py-2 text-xs text-[#5F626B]">Niente qui.</p>}
                                {items.slice(0, 60).map((t) => cardOf(t, col))}
                                {items.length > 60 && <p className="px-1 text-xs text-[#5F626B]">e altri {items.length - 60}: <Link href="/tasks" className="font-semibold text-[#8A6A00]">elenco completo</Link></p>}
                            </div>
                        </section>
                    );
                })}
            </div>

            <section aria-label={COLUMN_LABEL.done} className={cn(card, 'overflow-hidden', COLUMN_TINT.done.bg)}>
                <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className={cn('flex w-full items-center justify-between px-4 py-3 text-left', COLUMN_TINT.done.head)}>
                    <span className="flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLUMN_TINT.done.dot }} />{COLUMN_LABEL.done}<span className="text-xs font-semibold text-[#5F626B]">{isLoadingWorkData ? '…' : board.done.length}</span></span>
                    <span className="text-xs font-semibold text-[#5F626B]">{showDone ? 'Nascondi' : 'Mostra'}</span>
                </button>
                {showDone && (
                    <div className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {board.done.length === 0 && <p className="px-1 py-2 text-xs text-[#5F626B]">Niente chiuso negli ultimi sette giorni.</p>}
                        {board.done.slice(0, 40).map((t) => cardOf(t, 'done'))}
                    </div>
                )}
            </section>
            <TaskDetailDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
            {decisionDialog}
        </div>
    );
}

/** «2h30», «45 min»: i minuti come si dicono. */
function fmtMin(min: number): string {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    if (h === 0) return `${m} min`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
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
