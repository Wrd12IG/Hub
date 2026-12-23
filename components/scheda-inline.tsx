'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useLayoutData } from '@/app/(app)/layout-context';
import { agendaBetween } from '@/lib/agenda';
import { dueLabel } from '@/lib/oggi';
import { localDay } from '@/lib/cruscotto';
import { isClosedTask } from '@/lib/task-model';
import { rejectionOf } from '@/lib/task-decisions';
import type { EditorialContent, Task } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { NewTaskButton } from '@/components/new-task-button';
import { chiuso, giornoDi, titoloDi } from '@/lib/contenuti';
import { updateEditorialContent } from '@/lib/actions';
import { toast } from 'sonner';

/*
 * Le sezioni Lavoro e Contenuti della scheda cliente, disegnate dentro la scheda invece di rimandare ad altre pagine:
 * i task del cliente per stato, i progetti, le prossime attività; i contenuti del mese con stato e approvazione.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';

const COLUMNS: { status: Task['status'][]; label: string; dot: string }[] = [
    { status: ['Da Fare'], label: 'Da fare', dot: '#B8B5AC' },
    { status: ['In Lavorazione'], label: 'In lavorazione', dot: '#FFD21F' },
    { status: ['In Approvazione'], label: 'In approvazione', dot: '#2E63E8' },
    { status: ['In Approvazione Cliente'], label: 'Attesa cliente', dot: '#7B4FE0' },
];

function Head({ title, hint, right }: { title: string; hint?: string; right?: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#ECE9E1] px-5 py-4">
            <h2 className="text-base font-semibold">{title}</h2>
            {hint && <span className="text-[13px] text-[#77746B]">{hint}</span>}
            {right && <span className="ml-auto flex items-center gap-3">{right}</span>}
        </div>
    );
}

/* ─────────────────────────────── Lavoro ─────────────────────────────── */

export function LavoroInline({ clientId, onOpenTask }: { clientId: string; onOpenTask: (id: string) => void }) {
    const { allTasks, users, calendarActivities, projectsById } = useLayoutData();
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const [now] = useState(() => new Date());
    const tasks = useMemo(() => allTasks.filter((t) => t.clientId === clientId), [allTasks, clientId]);
    const open = tasks.filter((t) => !isClosedTask(t));
    const done30 = tasks.filter((t) => t.status === 'Approvato' && Date.parse((t as any).statusChangedAt ?? (t as any).updatedAt ?? '') > now.getTime() - 30 * 86_400_000).length;
    const overdue = open.filter((t) => t.dueDate && localDay(new Date(t.dueDate)) < localDay(now)).length;
    const clientProjects = useMemo(() => Object.values(projectsById ?? {}).filter((p: any) => p.clientId === clientId), [projectsById, clientId]) as any[];
    const agenda = useMemo(() => {
        const from = new Date(now); from.setHours(0, 0, 0, 0);
        return agendaBetween(calendarActivities, from, new Date(from.getTime() + 15 * 86_400_000), null).filter((a) => a.clientIds.includes(clientId)).slice(0, 8);
    }, [calendarActivities, clientId, now]);

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                <span className="text-sm"><b className="text-2xl font-semibold">{open.length}</b> <span className="text-[#5A5850]">task aperti</span></span>
                <span className="text-sm"><b className={cn('text-2xl font-semibold', overdue > 0 && 'text-[#C4442A]')}>{overdue}</b> <span className="text-[#5A5850]">scaduti</span></span>
                <span className="text-sm"><b className="text-2xl font-semibold text-[#1F8A5B]">{done30}</b> <span className="text-[#5A5850]">chiusi negli ultimi 30 giorni</span></span>
                <span className="flex-1" />
                <NewTaskButton defaultClientId={clientId} className="h-9 rounded-[10px] text-[13px]">+ Nuovo task</NewTaskButton>
                <Link href={`/lavoro?cliente=${clientId}`} className={link}>Apri nella Lavagna</Link>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
                {COLUMNS.map((col) => {
                    const list = open.filter((t) => col.status.includes(t.status)).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
                    return (
                        <section key={col.label} aria-label={col.label} className={cn(card, 'flex flex-col overflow-hidden')}>
                            <div className="flex items-center gap-2 border-b border-[#ECE9E1] px-4 py-3">
                                <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: col.dot }} />
                                <span className="text-sm font-semibold">{col.label}</span>
                                <span className="ml-auto text-xs font-bold text-[#77746B]">{list.length}</span>
                            </div>
                            {list.length === 0 && <p className="px-4 py-3 text-sm text-[#77746B]">Niente qui.</p>}
                            {list.slice(0, 8).map((t) => {
                                const a = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
                                const late = t.dueDate && localDay(new Date(t.dueDate)) < localDay(now);
                                const rej = rejectionOf(t);
                                return (
                                    <button key={t.id} type="button" onClick={() => onOpenTask(t.id)} className="flex flex-col gap-1 border-b border-[#ECE9E1] px-4 py-2.5 text-left last:border-b-0 hover:bg-[#FAF9F5]">
                                        <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug">{t.title}</span>
                                        <span className="flex items-center gap-2 text-xs text-[#5A5850]">
                                            {a && <Avatar className="h-5 w-5"><AvatarImage src={getUserAvatar(a)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(a.name)}</AvatarFallback></Avatar>}
                                            <span className="truncate">{a?.name.split(' ')[0] ?? 'nessuno'}</span>
                                            {t.dueDate && <span className={cn('ml-auto shrink-0 font-semibold', late && 'text-[#C4442A]')}>{dueLabel(t.dueDate, now)}</span>}
                                        </span>
                                        {rej && <span className="text-[11px] font-semibold text-[#C4442A]">↩ rifiutato: «{rej.reason}»</span>}
                                    </button>
                                );
                            })}
                            {list.length > 8 && <Link href={`/lavoro?cliente=${clientId}`} className="px-4 py-2.5 text-xs font-semibold text-[#8A6A00] hover:underline">e altri {list.length - 8}</Link>}
                        </section>
                    );
                })}
            </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <section aria-label="Progetti" className={cn(card, 'overflow-hidden')}>
                    <Head title="Progetti" hint={`${clientProjects.length}`} right={<Link href={`/projects`} className={link}>Progetti</Link>} />
                    {clientProjects.length === 0 && <p className="px-5 py-4 text-sm text-[#77746B]">Nessun progetto.</p>}
                    {clientProjects.sort((a, b) => Number(a.status === 'Completato') - Number(b.status === 'Completato')).slice(0, 6).map((p) => {
                        const pt = tasks.filter((t) => t.projectId === p.id);
                        const closed = pt.filter((t) => t.status === 'Approvato').length;
                        const pct = pt.length ? Math.round((closed / pt.length) * 100) : 0;
                        return (
                            <Link key={p.id} href={`/projects?projectId=${p.id}`} className="grid grid-cols-[minmax(0,1fr)_120px] items-center gap-4 border-b border-[#ECE9E1] px-5 py-3 last:border-b-0 hover:bg-[#FAF9F5]">
                                <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{p.name}</span><span className="text-xs text-[#77746B]">{p.status}{p.endDate ? ` · fine ${new Date(p.endDate).toLocaleDateString('it-IT')}` : ''}</span></span>
                                <span className="flex flex-col gap-1"><span className="h-1.5 overflow-hidden rounded-full bg-[#F3F1EA]"><span className="block h-full rounded-full bg-[#1F8A5B]" style={{ width: `${pct}%` }} /></span><span className="text-right text-[11px] text-[#77746B]">{closed}/{pt.length} task</span></span>
                            </Link>
                        );
                    })}
                </section>

                <section aria-label="Prossime attività" className={cn(card, 'overflow-hidden')}>
                    <Head title="In calendario" hint="prossimi 15 giorni" right={<Link href={`/calendario?view=agenda`} className={link}>Calendario</Link>} />
                    {agenda.length === 0 && <p className="px-5 py-4 text-sm text-[#77746B]">Niente in calendario per questo cliente.</p>}
                    {agenda.map((a) => (
                        <Link key={a.id} href={`/calendario?day=${a.day}`} className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 border-b border-[#ECE9E1] px-5 py-2.5 last:border-b-0 hover:bg-[#FAF9F5]">
                            <span className="text-xs font-semibold text-[#5A5850]">{new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${a.day}T12:00:00`))}</span>
                            <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{a.title}</span><span className="truncate text-xs text-[#77746B]">{[a.when, a.userIds.map((u) => usersById[u]?.name.split(' ')[0]).filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span></span>
                        </Link>
                    ))}
                </section>
            </div>
        </div>
    );
}

/* ─────────────────────────────── Contenuti ─────────────────────────────── */

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const shift = (m: string, n: number) => { const [y, mm] = m.split('-').map(Number); return monthKey(new Date(y, mm - 1 + n, 1)); };

function approvalChip(c: EditorialContent): { label: string; cls: string } | null {
    const st = (c as any).approval?.status;
    if (st === 'requested') return { label: 'aspetta il cliente', cls: 'bg-[#E6DDFA] text-[#7B4FE0]' };
    if (st === 'changes') return { label: 'modifiche chieste', cls: 'bg-[#FBEFEC] text-[#C4442A]' };
    if (st === 'approved') return { label: 'approvato', cls: 'bg-[#E3F3EA] text-[#1F8A5B]' };
    return null;
}

export function ContenutiInline({ clientId }: { clientId: string }) {
    const [month, setMonth] = useState(() => monthKey(new Date()));
    const [items, setItems] = useState<EditorialContent[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let off = false;
        setItems(null); setError(null);
        getDocs(query(collection(db, 'editorialContents'), where('clientId', '==', clientId)))
            .then((snap) => { if (!off) setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as EditorialContent))); })
            .catch((e) => { if (!off) setError(e?.message || 'Impossibile leggere il piano'); });
        return () => { off = true; };
    }, [clientId]);

    const inMonth = useMemo(() => (items ?? []).filter((c) => (giornoDi(c.publicationDate) ?? '').startsWith(month)).sort((a, b) => (a.publicationDate ?? '').localeCompare(b.publicationDate ?? '')), [items, month]);
    const pianoHref = `/contenuti?vista=mese&cliente=${encodeURIComponent(clientId)}&mese=${month}`;
    const published = inMonth.filter((c) => c.status === 'Pubblicato').length;
    const waiting = inMonth.filter((c) => (c as any).approval?.status === 'requested').length;
    const changes = inMonth.filter((c) => (c as any).approval?.status === 'changes').length;
    const noMedia = inMonth.filter((c) => !chiuso(c.status) && !(c.imageUrls?.length) && !(c as any).videoUrl).length;
    const label = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00`));
    // Calendario del cliente: le bozze ci vanno solo se lo decidiamo noi (calendarioCliente); il resto lo vede già
    const bozzaNascosta = (c: EditorialContent) => (c.status || 'Bozza') === 'Bozza' && (c as any).approval?.status !== 'changes';
    const nelCalendario = (c: EditorialContent) => !bozzaNascosta(c) || c.calendarioCliente === true;
    const daMostrare = inMonth.filter((c) => !nelCalendario(c));
    const [salvando, setSalvando] = useState(false);
    const mostraMese = async (on: boolean) => {
        const target = on ? daMostrare : inMonth.filter((c) => bozzaNascosta(c) && c.calendarioCliente);
        if (!target.length) return;
        setSalvando(true);
        try {
            await Promise.all(target.map((c) => updateEditorialContent(c.id, { calendarioCliente: on })));
            const ids = new Set(target.map((c) => c.id));
            setItems((prev) => (prev ?? []).map((c) => (ids.has(c.id) ? { ...c, calendarioCliente: on } : c)));
            toast.success(on ? `${target.length} ${target.length === 1 ? 'contenuto messo' : 'contenuti messi'} nel calendario del cliente` : 'Bozze tolte dal calendario del cliente');
        } catch (e: any) { toast.error(e?.message || 'Non riuscito'); } finally { setSalvando(false); }
    };
    const byDay: { day: string; list: EditorialContent[] }[] = [];
    for (const c of inMonth) { const d = giornoDi(c.publicationDate) ?? ''; const g = byDay.find((x) => x.day === d); if (g) g.list.push(c); else byDay.push({ day: d, list: [c] }); }


    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                <div className="flex items-center gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]">
                    <button type="button" onClick={() => setMonth(shift(month, -1))} aria-label="Mese prima" className="h-7 w-7 rounded-full text-sm hover:bg-[#F3F1EA]">‹</button>
                    <span className="min-w-[130px] text-center text-[13px] font-semibold capitalize">{label}</span>
                    <button type="button" onClick={() => setMonth(shift(month, 1))} aria-label="Mese dopo" className="h-7 w-7 rounded-full text-sm hover:bg-[#F3F1EA]">›</button>
                </div>
                <span className="text-sm"><b className="text-2xl font-semibold">{items ? inMonth.length : '…'}</b> <span className="text-[#5A5850]">nel piano</span></span>
                <span className="text-sm"><b className="text-2xl font-semibold text-[#1F8A5B]">{published}</b> <span className="text-[#5A5850]">pubblicati</span></span>
                <span className="text-sm"><b className={cn('text-2xl font-semibold', waiting > 0 && 'text-[#7B4FE0]')}>{waiting}</b> <span className="text-[#5A5850]">aspettano il cliente</span></span>
                <span className="text-sm"><b className={cn('text-2xl font-semibold', changes > 0 && 'text-[#C4442A]')}>{changes}</b> <span className="text-[#5A5850]">con modifiche</span></span>
                <span className="text-sm"><b className={cn('text-2xl font-semibold', noMedia > 0 && 'text-[#8A6A00]')}>{noMedia}</b> <span className="text-[#5A5850]">senza grafica</span></span>
                <span className="flex-1" />
                {items && inMonth.length > 0 && (daMostrare.length > 0
                    ? <button type="button" disabled={salvando} onClick={() => mostraMese(true)} title="Le bozze le vede solo con giorno, titolo, formato e canali" className="inline-flex h-9 items-center rounded-[10px] border border-[#DEDAD0] bg-white px-3.5 text-[13px] font-semibold hover:bg-[#FAF9F5] disabled:opacity-60">Mostra il mese al cliente ({daMostrare.length})</button>
                    : <button type="button" disabled={salvando} onClick={() => mostraMese(false)} title="Toglie dal calendario del cliente le bozze che ci avevi messo" className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-semibold text-[#1F8A5B] hover:bg-[#E3F3EA] disabled:opacity-60"><span aria-hidden className="h-2 w-2 rounded-full bg-[#1F8A5B]" />Il cliente vede tutto il mese</button>)}
                <Link href={pianoHref} className="inline-flex h-9 items-center rounded-[10px] bg-[#FFD21F] px-3.5 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F0C30F]">Apri il piano editoriale</Link>
            </div>

            <div className="grid grid-cols-1 items-start gap-5">
                <section aria-label="Contenuti del mese" className={cn(card, 'overflow-hidden')}>
                    {error && <p className="px-5 py-4 text-sm text-[#C4442A]">{error}</p>}
                    {!items && !error && <p className="px-5 py-4 text-sm text-[#5A5850]">Sto leggendo il piano…</p>}
                    {items && inMonth.length === 0 && <p className="px-5 py-6 text-sm text-[#5A5850]">Nessun contenuto a {label}. <Link href={pianoHref} className={link}>Aggiungili nel piano editoriale</Link></p>}
                    {byDay.map((g) => (
                        <div key={g.day}>
                            <div className="border-b border-[#ECE9E1] bg-[#FAF9F5] px-5 py-2 text-xs font-semibold capitalize text-[#77746B]">{g.day ? new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${g.day}T12:00:00`)) : 'Senza data'}</div>
                            {g.list.map((c) => {
                                const ap = approvalChip(c);
                                const img = c.imageUrls?.[0];
                                return (
                                    <Link key={c.id} href={pianoHref} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#ECE9E1] px-5 py-2.5 last:border-b-0 hover:bg-[#FAF9F5]">
                                        {img ? <img src={img} alt="" className="h-12 w-12 rounded-lg object-cover" loading="lazy" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#F3F1EA] text-[10px] font-semibold text-[#77746B]">senza grafica</span>}
                                        <span className="flex min-w-0 flex-col gap-0.5">
                                            <span className="truncate text-sm font-semibold">{titoloDi(c)}</span>
                                            <span className="truncate text-xs text-[#77746B]">{[c.format, c.status].filter(Boolean).join(' · ')}{(c as any).approval?.comment ? ` · «${(c as any).approval.comment}»` : ''}</span>
                                        </span>
                                        <span className="flex items-center gap-1.5">
                                            {!nelCalendario(c) && <span className="whitespace-nowrap rounded-full bg-[#F3F1EA] px-2 py-0.5 text-[11px] font-semibold text-[#77746B]" title="Il cliente non lo vede nel suo calendario">nascosto al cliente</span>}
                                            {ap && <span className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold', ap.cls)}>{ap.label}</span>}
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </section>

            </div>
        </div>
    );
}
