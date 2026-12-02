'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play, Square } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { boardHeadline, buildBoard, COLUMN_LABEL, isLate, type ColumnId } from '@/lib/lavoro';
import { dueLabel, waitingDays } from '@/lib/oggi';
import type { Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';

/*
 * «Lavoro»: la lavagna dal mockup «Area staff · Lavoro». Quattro colonne, filtro per persona, timer dal pannello
 * dell'Hub. La scheda del task (stato, allegati, commenti) resta quella di /tasks: qui si guarda e si sceglie.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const PRIORITY_DOT: Record<string, string> = { Critica: 'bg-[#C4442A]', Alta: 'bg-[#F5C518]', Media: 'bg-[#B9BBC2]', Bassa: 'bg-[#DCD8CE]' };
const COLUMNS: ColumnId[] = ['todo', 'doing', 'review', 'client'];
/* Una tinta per colonna, con una logica: carta = da fare, ambra = in lavorazione da noi, blu = da approvare tra noi, viola = in mano al cliente, verde = chiuso. */
const COLUMN_TINT: Record<ColumnId, { head: string; dot: string; bg: string }> = {
    todo: { head: 'bg-[#F3F1EB]', dot: '#9A9DA6', bg: 'bg-white' },
    doing: { head: 'bg-[#FFF6D1]', dot: '#F5C518', bg: 'bg-[#FFFDF4]' },
    review: { head: 'bg-[#D6E1FB]', dot: '#2E63E8', bg: 'bg-[#F7F9FE]' },
    client: { head: 'bg-[#E6DDFA]', dot: '#7B4FE0', bg: 'bg-[#FBFAFE]' },
    done: { head: 'bg-[#E3F4EA]', dot: '#1F8A5B', bg: 'bg-[#F7FBF8]' },
};

export default function LavoroPage() {
    const { currentUser, isLoadingLayout, users, allTasks, isLoadingWorkData, clientsById, projectsById, activityTypes, startTimer, stopTimer, isTimerRunning } = useLayoutData();
    const router = useRouter();
    const [now, setNow] = useState<Date | null>(null);
    const [who, setWho] = useState<string | 'team' | null>(null);
    const [q, setQ] = useState('');
    const [showDone, setShowDone] = useState(false);

    useEffect(() => { setNow(new Date()); }, []);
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
        if (!needle) return allTasks;
        return allTasks.filter((t) => t.title.toLowerCase().includes(needle) || (clientsById[t.clientId]?.name ?? '').toLowerCase().includes(needle));
    }, [allTasks, q, clientsById]);
    const board = useMemo(() => (now ? buildBoard(filtered, who === 'team' ? null : who, now) : null), [filtered, who, now]);

    if (!now || isLoadingLayout || !currentUser || !board) return <div className="p-8 text-sm text-[#5F626B]">Sto preparando la lavagna…</div>;

    const mine = who === currentUser.id;

    const cardOf = (t: Task, col: ColumnId) => {
        const client = clientsById[t.clientId];
        const project = t.projectId ? projectsById[t.projectId] : undefined;
        const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
        const late = isLate(t, now);
        const running = isTimerRunning(t.id);
        const days = col === 'client' ? waitingDays(t, now) : null;
        const color = t.activityType ? typeColor[t.activityType] : undefined;
        return (
            <div
                key={t.id}
                className={cn('flex flex-col gap-2 rounded-xl border bg-white p-3 pl-3.5', late ? 'border-[#E8B4A6]' : 'border-[#ECE9E1]', running && 'ring-2 ring-[#F5C518]')}
                style={{ borderLeft: `4px solid ${color ?? '#DCD8CE'}` }}
            >
                <div className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                        <ClientMark client={client} size={24} />
                        <span className="truncate text-xs text-[#5F626B]">{client?.name ?? 'Senza cliente'}</span>
                    </span>
                    {!mine && assignee && <Avatar className="h-5 w-5"><AvatarImage src={getUserAvatar(assignee)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(assignee.name)}</AvatarFallback></Avatar>}
                </div>
                <Link href={`/tasks?taskId=${t.id}`} className="flex items-start gap-2 text-sm font-semibold leading-snug hover:underline">
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', PRIORITY_DOT[t.priority] ?? 'bg-[#B9BBC2]')} aria-label={`Priorità ${t.priority}`} />
                    <span>{t.title}</span>
                </Link>
                <span className="flex flex-wrap items-center gap-1.5">
                    {t.activityType && (
                        <span className="inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-semibold" style={{ background: color ? `${color}22` : '#ECE9E1', color: color ?? '#5F626B' }}>{t.activityType}</span>
                    )}
                    {project && <span className="truncate text-xs text-[#5F626B]">{project.name}</span>}
                </span>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className={cn('text-xs font-semibold', late ? 'text-[#C4442A]' : 'text-[#5F626B]')}>
                        {col === 'client' ? (days === null ? 'in attesa' : `fermo da ${days} g`) : col === 'done' ? 'chiuso' : (dueLabel(t.dueDate, now) || 'senza data')}
                    </span>
                    {col !== 'done' && col !== 'client' && (
                        running ? (
                            <button type="button" onClick={() => stopTimer(t.id)} className="inline-flex h-7 items-center gap-1 rounded-md bg-[#141518] px-2 text-xs font-semibold text-white"><Square className="h-3 w-3" />Ferma</button>
                        ) : (
                            <button type="button" onClick={() => startTimer(t)} className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DCD8CE] px-2 text-xs font-semibold hover:bg-[#FAF9F5]"><Play className="h-3 w-3" />Timer</button>
                        )
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="flex h-full flex-col gap-5 px-8 py-7 pb-10">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-2">
                    <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Lavoro</h1>
                    <p className="text-sm text-[#5F626B]">{isLoadingWorkData ? 'Sto leggendo i task…' : boardHeadline(board, mine ? 'mine' : 'team')}</p>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per titolo o cliente" aria-label="Cerca"
                        className="h-10 w-64 rounded-[10px] border border-[#DCD8CE] bg-white px-3 text-sm outline-none focus:border-[#F5C518] focus:ring-[3px] focus:ring-[#F5C518]/40"
                    />
                    <Link href="/tasks" className="inline-flex h-10 items-center rounded-[10px] bg-[#F5C518] px-3.5 text-sm font-semibold text-[#141518] hover:bg-[#E9BA12]">Nuovo task</Link>
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Di chi">
                <Chip active={mine} onClick={() => setWho(currentUser.id)}>I miei</Chip>
                <Chip active={who === 'team'} onClick={() => setWho('team')}>Tutta la squadra</Chip>
                <span className="mx-1 h-5 w-px bg-[#DCD8CE]" />
                {staff.map((u) => <Chip key={u.id} active={who === u.id} onClick={() => setWho(u.id)}>{u.name.split(' ')[0]}</Chip>)}
                <Link href="/tasks" className="ml-auto text-sm font-semibold text-[#8A6A00] hover:underline">Elenco completo, calendario e Gantt</Link>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {COLUMNS.map((col) => {
                    const items = board[col];
                    return (
                        <section key={col} aria-label={COLUMN_LABEL[col]} className={cn(card, 'flex min-h-[200px] flex-col overflow-hidden', COLUMN_TINT[col].bg)}>
                            <div className={cn('flex items-center justify-between border-b border-[#ECE9E1] px-4 py-3', COLUMN_TINT[col].head)}>
                                <h2 className="flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLUMN_TINT[col].dot }} />{COLUMN_LABEL[col]}</h2>
                                <span className="text-xs font-semibold text-[#5F626B]">{items.length}</span>
                            </div>
                            <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
                                {items.length === 0 && <p className="px-1 py-2 text-xs text-[#5F626B]">{col === 'done' ? 'Niente chiuso negli ultimi sette giorni.' : 'Vuoto.'}</p>}
                                {items.slice(0, 60).map((t) => cardOf(t, col))}
                                {items.length > 60 && <p className="px-1 text-xs text-[#5F626B]">e altri {items.length - 60}: <Link href="/tasks" className="font-semibold text-[#8A6A00]">elenco completo</Link></p>}
                            </div>
                        </section>
                    );
                })}
            </div>

            <section aria-label={COLUMN_LABEL.done} className={cn(card, 'overflow-hidden', COLUMN_TINT.done.bg)}>
                <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className={cn('flex w-full items-center justify-between px-4 py-3 text-left', COLUMN_TINT.done.head)}>
                    <span className="flex items-center gap-2 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLUMN_TINT.done.dot }} />{COLUMN_LABEL.done}<span className="text-xs font-semibold text-[#5F626B]">{board.done.length}</span></span>
                    <span className="text-xs font-semibold text-[#5F626B]">{showDone ? 'Nascondi' : 'Mostra'}</span>
                </button>
                {showDone && (
                    <div className="grid grid-cols-1 gap-2 p-3 md:grid-cols-2 xl:grid-cols-4">
                        {board.done.length === 0 && <p className="px-1 py-2 text-xs text-[#5F626B]">Niente chiuso negli ultimi sette giorni.</p>}
                        {board.done.slice(0, 40).map((t) => cardOf(t, 'done'))}
                    </div>
                )}
            </section>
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
