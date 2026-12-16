'use client';

import { updateTask } from '@/lib/actions';
import React, { useEffect, useMemo, useState } from 'react';
import { htmlToPlain, looksLikeHtml, textToHtml } from '@/lib/html-plain';
import { sanitizeHtml } from '@/lib/sanitize-html';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ExternalLink, MessageSquare, Paperclip, Pencil, Play, Square } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import type { Task } from '@/lib/data';
import { dueLabel, waitingDays } from '@/lib/oggi';
import { isWaitingOnClient } from '@/lib/task-model';
import { isLate } from '@/lib/lavoro';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { rejectionHistory } from '@/lib/task-decisions';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { taskPeople } from '@/lib/task-people';
import { fmtMin } from '@/lib/lavoro';
import { DecisionButtons, useTaskDecision } from '@/components/task-decision';
import { Copy } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { TaskChat } from '@/components/task-chat';

const TaskForm = dynamic(() => import('@/components/task-form'), { ssr: false });

/*
 * Il dettaglio di un task dentro la nuova interfaccia: una finestra al centro (come quella classica), senza tornare all'elenco.
 * Legge dal contesto (il task è già in memoria), modifica col TaskForm esistente, chatta col TaskChat esistente.
 * Approva, rifiuta, manda in approvazione (con link se serve) ed elimina: regole in lib/task-decisions.ts.
 */

/** «2h30», «45 min» dai secondi (timeSpent) o dai minuti (estimatedDuration). */
export const fmtMinutes = fmtMin;

const STATUS_TONE: Record<string, string> = {
    'Da Fare': 'bg-[#F3F1EA] text-[#0F0F0D]', 'In Lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'In Approvazione': 'bg-[#D6E1FB] text-[#2E63E8]',
    'In Approvazione Cliente': 'bg-[#E6DDFA] text-[#7B4FE0]', 'Approvato': 'bg-[#E3F4EA] text-[#1F8A5B]', 'Annullato': 'bg-[#ECE9E1] text-[#5A5850]',
};

/** Un motivo lungo (es. la risposta del cliente incollata) si legge chiuso a 6 righe, con «Leggi tutto». */
function MotivoLungo({ testo }: { testo: string }) {
    const [aperto, setAperto] = useState(false);
    const lungo = testo.length > 400 || testo.split('\n').length > 7;
    return (
        <div>
            <p className={cn('whitespace-pre-wrap text-sm leading-relaxed text-[#3F3D38]', lungo && !aperto && 'line-clamp-6')}>{testo}</p>
            {lungo && <button type="button" onClick={() => setAperto((v) => !v)} className="mt-1 text-[13px] font-semibold text-[#C4442A] hover:underline">{aperto ? 'Riduci' : 'Leggi tutto'}</button>}
        </div>
    );
}

export function TaskDetailDrawer({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
    const { tasksById, users, clientsById, projectsById, activityTypes, currentUser, startTimer, stopTimer, isTimerRunning, refetchData, isLoadingWorkData, requestTaskHistory } = useLayoutData();
    const [editing, setEditing] = useState(false);
    const [copying, setCopying] = useState(false); // Duplica: il modulo precompilato, si sistema e si salva
    const [chatting, setChatting] = useState(false);
    const { ask, decisionsFor, dialog: decisionDialog } = useTaskDecision((_, d) => { if (d === 'delete') onClose(); });
    const task: Task | undefined = taskId ? tasksById[taskId] : undefined;
    // Task aperto da un link vecchio (chiuso da più di 90 giorni, non tra quelli caricati di base): si carica lo storico
    useEffect(() => { if (taskId && !task && !isLoadingWorkData) requestTaskHistory(); }, [taskId, task, isLoadingWorkData, requestTaskHistory]);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const rifiuti = task ? rejectionHistory(task) : [];
    const now = useMemo(() => new Date(), [taskId]); // eslint-disable-line react-hooks/exhaustive-deps -- «adesso» basta che sia quello dell'apertura

    if (!task) return <Dialog open={!!taskId} onOpenChange={(o) => !o && onClose()}><DialogContent><DialogTitle>Task</DialogTitle><p className="pt-2 text-sm text-[#5A5850]">Task non trovato.</p></DialogContent></Dialog>;

    const client = clientsById[task.clientId];
    const project = task.projectId ? projectsById[task.projectId] : undefined;
    const assignee = task.assignedUserId ? usersById[task.assignedUserId] : undefined;
    const others = taskPeople(task).slice(1).map((id) => usersById[id]).filter(Boolean);
    const creator = task.createdBy ? usersById[task.createdBy] : undefined;
    const decisions = decisionsFor(task);
    const type = activityTypes.find((a) => a.name === task.activityType || a.id === task.activityType);
    const spentMin = Math.round((task.timeSpent || 0) / 60);
    const estMin = task.estimatedDuration || 0;
    const over = estMin > 0 && spentMin > estMin;
    const pct = estMin > 0 ? Math.min(100, Math.round((spentMin / estMin) * 100)) : 0;
    const running = isTimerRunning(task.id);
    const desc = htmlToPlain(task.description);
    // La descrizione si mostra con la sua formattazione (grassetti, corsivi, elenchi, link, titoli), ripulita da script;
    // «Copia» copia il testo semplice.
    const descHtml = desc ? sanitizeHtml(looksLikeHtml(task.description) ? task.description! : textToHtml(task.description)) : '';
    const waiting = isWaitingOnClient(task) ? waitingDays(task, now) : null;
    const closed = task.status === 'Approvato' || task.status === 'Annullato';

    return (
        <>
            <Dialog open={!!taskId && !editing && !copying} onOpenChange={(o) => !o && onClose()}>
                <DialogContent className="flex max-h-[92vh] w-[min(96vw,1040px)] max-w-none flex-col gap-0 overflow-y-auto border-[#DEDAD0] bg-[#F3F1EA] p-0 text-[#0F0F0D]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                    {/* testata */}
                    <div className="flex flex-col gap-3 border-b border-[#DEDAD0] bg-white px-6 pb-5 pt-6">
                        <div className="flex items-center gap-3">
                            <ClientMark client={client} size={36} />
                            <span className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-semibold">{client?.name ?? 'Senza cliente'}</span>
                                {project && <span className="truncate text-xs text-[#5A5850]">{project.name}</span>}
                            </span>
                            <span className={cn('ml-auto shrink-0 rounded-md px-2 py-1 text-xs font-semibold', STATUS_TONE[task.status] ?? 'bg-[#ECE9E1]')}>{task.status}</span>
                        </div>
                        <DialogTitle className="text-[24px] font-semibold leading-tight tracking-[-0.4px] text-[#0F0F0D]">{task.title}</DialogTitle>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5850]">
                            {task.activityType && <span className="inline-flex h-6 items-center rounded-md px-2 font-semibold" style={{ background: type?.color ? `${type.color}22` : '#ECE9E1', color: type?.color ?? '#5A5850' }}>{task.activityType}</span>}
                            <span className={cn('rounded-md px-2 py-1 font-semibold', task.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : task.priority === 'Alta' ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#ECE9E1]')}>Priorità {task.priority}</span>
                            {task.publicationDate && <span>esce {dueLabel(task.publicationDate, now)}</span>}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                            {!closed && (running
                                ? <button type="button" onClick={() => stopTimer(task.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F0F0D] px-3 text-sm font-semibold text-white"><Square className="h-3.5 w-3.5" />Ferma il timer</button>
                                : <button type="button" onClick={() => startTimer(task)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FFD21F] px-3 text-sm font-semibold text-[#0F0F0D] hover:bg-[#F0C30F]"><Play className="h-3.5 w-3.5" />Timer</button>)}
                            <button type="button" onClick={() => setEditing(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><Pencil className="h-3.5 w-3.5" />Modifica</button>
                            <button type="button" onClick={() => setChatting(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><MessageSquare className="h-3.5 w-3.5" />Chat</button>
                            <button type="button" onClick={() => setCopying(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><Copy className="h-3.5 w-3.5" />Duplica</button>
                            <span className="ml-auto"><DecisionButtons task={task} decisions={decisions} ask={ask} /></span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                      <div className="flex flex-col gap-4">
                        {/* quando e quanto */}
                        <section className="grid grid-cols-2 gap-3">
                            <Fact label="Scadenza" value={dueLabel(task.dueDate, now) || 'senza scadenza'} tone={isLate(task, now) ? 'bad' : undefined} />
                            <Fact label={waiting !== null ? 'Dal cliente' : 'Creato'} value={waiting !== null ? `fermo da ${waiting} g` : task.createdAt ? dueLabel(task.createdAt, now) : '—'} tone={waiting !== null && waiting >= 3 ? 'warn' : undefined} />
                        </section>
                        {(estMin > 0 || spentMin > 0) && (
                            <section className={cn('flex flex-col gap-2 rounded-xl border border-[#DEDAD0] bg-white p-4')}>
                                <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">Tempo</span><span className={cn('text-sm', over ? 'font-semibold text-[#C4442A]' : 'text-[#5A5850]')}>{fmtMinutes(spentMin)}{estMin > 0 ? ` su ${fmtMinutes(estMin)} previste` : ' lavorate'}{over ? ` · oltre di ${fmtMinutes(spentMin - estMin)}` : estMin > 0 ? ` · ${pct}%` : ''}</span></div>
                                <div className="flex h-2 overflow-hidden rounded-full bg-[#ECE9E1]"><span className={cn('rounded-full', over ? 'bg-[#C4442A]' : pct >= 80 ? 'bg-[#FFD21F]' : 'bg-[#1F8A5B]')} style={{ width: `${estMin > 0 ? pct : 100}%` }} /></div>
                            </section>
                        )}

                        {/* nato da un brief del cliente: dove va quando lo approvi (lib/brief-flow.ts) */}
                        {task.briefId && (
                            <section className="flex flex-col gap-2 rounded-xl border border-[#DEDAD0] bg-white p-4">
                                <span className="text-sm font-semibold">Dal brief del cliente</span>
                                <span className="text-xs text-[#5A5850]">
                                    {task.editorialContentId ? 'Approvato: è già nel PED del cliente.'
                                        : task.status === 'In Approvazione Cliente' ? 'Approvato da voi: ora lo deve approvare il cliente, in «Consegne».'
                                        : 'Quando lo approvi:'}
                                </span>
                                {!task.editorialContentId && task.status !== 'In Approvazione Cliente' && task.status !== 'Approvato' && (
                                    <span role="group" aria-label="Dove va quando lo approvi" className="inline-flex h-9 w-fit items-center rounded-full border border-[#DEDAD0] bg-white p-0.5">
                                        {[{ v: true, l: 'Post → va sul PED' }, { v: false, l: 'Va al cliente' }].map((o) => (
                                            <button key={o.l} type="button" aria-pressed={!!task.isPost === o.v}
                                                onClick={() => currentUser && updateTask(task.id, { isPost: o.v }, currentUser.id)}
                                                className={cn('h-8 rounded-full px-3 text-[12px] font-semibold', !!task.isPost === o.v ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>
                                                {o.l}
                                            </button>
                                        ))}
                                    </span>
                                )}
                            </section>
                        )}

                        {/* chi */}
                        <section className="grid grid-cols-2 gap-3">
                            <Person label="In carico a" user={assignee} />
                            <Person label="Assegnato da" user={creator} />
                        </section>
                        {others.length > 0 && (
                            <section className="flex flex-col gap-2 rounded-xl border border-[#DEDAD0] bg-white p-4">
                                <span className="text-xs text-[#5A5850]">Ci lavorano anche</span>
                                <div className="flex flex-wrap gap-2">
                                    {others.map((u) => (
                                        <span key={u.id} className="inline-flex items-center gap-1.5 rounded-full border border-[#DEDAD0] py-0.5 pl-0.5 pr-2.5 text-sm">
                                            <Avatar className="h-6 w-6"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>{u.name}
                                        </span>
                                    ))}
                                </div>
                            </section>
                        )}
                      </div>
                      <div className="flex flex-col gap-4">

                        {/* cosa */}
                        {desc && (
                            <section className="rounded-xl border border-[#DEDAD0] bg-white p-4">
                                <div className="flex items-center justify-between">
                                    <span className="text-sm font-semibold">Descrizione</span>
                                    <button
                                        type="button" title="Copia la descrizione"
                                        onClick={async () => { try { await navigator.clipboard.writeText(desc); toast.success('Descrizione copiata'); } catch { toast.error('Non sono riuscita a copiare'); } }}
                                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#DEDAD0] px-2 text-xs font-semibold text-[#5A5850] hover:bg-[#FAF9F5] hover:text-[#0F0F0D]"
                                    ><Copy className="h-3 w-3" />Copia</button>
                                </div>
                                <div
                                    className="mt-2 break-words text-sm leading-relaxed text-[#3F3D38] [&_a]:font-medium [&_a]:text-[#8A6A00] [&_a]:underline [&_b]:font-semibold [&_b]:text-[#141518] [&_blockquote]:border-l-2 [&_blockquote]:border-[#DCD8CE] [&_blockquote]:pl-3 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-[#F3F1EB] [&_code]:px-1 [&_em]:italic [&_h1]:mb-1 [&_h1]:mt-3 [&_h1]:text-base [&_h1]:font-semibold [&_h1]:text-[#141518] [&_h2]:mb-1 [&_h2]:mt-3 [&_h2]:text-[15px] [&_h2]:font-semibold [&_h2]:text-[#141518] [&_h3]:mb-1 [&_h3]:mt-2 [&_h3]:font-semibold [&_i]:italic [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p:empty]:hidden [&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_s]:line-through [&_strong]:font-semibold [&_strong]:text-[#141518] [&_u]:underline [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
                                    dangerouslySetInnerHTML={{ __html: descHtml }}
                                    onClick={(e) => { const a = (e.target as HTMLElement).closest('a'); if (a && a.getAttribute('href')) { e.preventDefault(); window.open(a.getAttribute('href')!, '_blank', 'noopener,noreferrer'); } }}
                                />
                            </section>
                        )}
                        {rifiuti.length > 0 && (() => {
                            // Quante volte è stato rifiutato davvero: la cronologia c'è solo dal 16 dicembre 2026, prima si teneva l'ultimo motivo
                            const volte = Math.max(rifiuti.length, task.reworkCount ?? 0);
                            const persi = volte - rifiuti.filter((r) => r.at).length - (rifiuti.some((r) => !r.at) ? 1 : 0);
                            return (
                                <section aria-label="Rifiuti" className="rounded-xl border border-[#E8B4A6] bg-[#FBEFEC] p-4">
                                    <p className="text-sm font-semibold text-[#C4442A]">{volte === 1 ? 'Rifiutato 1 volta' : `Rifiutato ${volte} volte`}</p>
                                    <ol className="mt-2 flex flex-col gap-3">
                                        {rifiuti.map((r, i) => {
                                            const chi = r.byClient ? 'dal cliente' : r.byName || (r.byUserId ? usersById[r.byUserId]?.name : '') || '';
                                            const quando = r.at ? new Date(r.at).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                                            return (
                                                <li key={i} className={cn('flex flex-col gap-1', i > 0 && 'border-t border-[#F0CFC6] pt-3')}>
                                                    <p className="text-[13px] font-semibold text-[#0F0F0D]">
                                                        {i === 0 ? 'Ultimo motivo' : `Motivo precedente`}
                                                        {(quando || chi) && <span className="font-normal text-[#8A3B2A]"> · {[quando, chi].filter(Boolean).join(' · ')}</span>}
                                                    </p>
                                                    <MotivoLungo testo={r.reason} />
                                                </li>
                                            );
                                        })}
                                    </ol>
                                    {persi > 0 && <p className="mt-3 text-xs text-[#8A3B2A]">{persi === 1 ? 'Del rifiuto precedente' : `Dei ${persi} rifiuti precedenti`} non è rimasto il motivo: l'Hub tiene la cronologia completa solo da adesso.</p>}
                                </section>
                            );
                        })()}

                        {/* allegati */}
                        {task.attachments && task.attachments.length > 0 && (
                            <section className="rounded-xl border border-[#DEDAD0] bg-white p-4">
                                <span className="text-sm font-semibold">Allegati <span className="text-[#5A5850]">{task.attachments.length}</span></span>
                                <ul className="mt-2 flex flex-col gap-1.5">
                                    {task.attachments.map((a, i) => (
                                        <li key={i}><a href={a.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-2 text-sm text-[#8A6A00] hover:underline"><Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.filename || a.url}</span>{a.documentType === 'Approvazione' && <span className="shrink-0 rounded bg-[#E3F4EA] px-1.5 text-[11px] font-semibold text-[#1F8A5B]">approvazione</span>}</a></li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {/* commenti */}
                        <section className="rounded-xl border border-[#DEDAD0] bg-white p-4">
                            <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">Commenti <span className="text-[#5A5850]">{task.comments?.length ?? 0}</span></span><button type="button" onClick={() => setChatting(true)} className="text-sm font-semibold text-[#8A6A00] hover:underline">Scrivi</button></div>
                            {(!task.comments || task.comments.length === 0) ? <p className="mt-1 text-sm text-[#5A5850]">Nessun commento.</p> : (
                                <ul className="mt-2 flex flex-col gap-3">
                                    {[...task.comments].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))).slice(-8).map((c) => {
                                        const u = usersById[c.userId];
                                        return (
                                            <li key={c.id} className="flex gap-2.5">
                                                <Avatar className="h-7 w-7"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[10px]">{getInitials(u?.name ?? '?')}</AvatarFallback></Avatar>
                                                <span className="flex min-w-0 flex-col"><span className="text-xs text-[#5A5850]">{u?.name ?? 'Qualcuno'} · {dueLabel(c.timestamp, now)}</span><span className="text-sm leading-snug">{c.text}</span></span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                        <p className="text-xs text-[#5A5850]">Gantt e dipendenze: <Link href={`/tasks?taskId=${task.id}&vista=classica`} className="font-semibold text-[#8A6A00] hover:underline">vista classica<ExternalLink className="ml-0.5 inline h-3 w-3" /></Link></p>
                      </div>
                    </div>
                </DialogContent>
            </Dialog>

            {decisionDialog}
            {copying && (
                <Dialog open onOpenChange={(o) => !o && setCopying(false)}>
                    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                        <DialogTitle>Duplica: {task.title}</DialogTitle>
                        <p className="-mt-2 text-sm text-muted-foreground">Sistema titolo, scadenza e chi ci lavora, poi crea la copia. Tempo, commenti e allegati non si copiano.</p>
                        <TaskForm copyOf={task} onSuccess={async () => { setCopying(false); await refetchData('tasks'); toast.success('Copia creata'); onClose(); }} onCancel={() => setCopying(false)} />
                    </DialogContent>
                </Dialog>
            )}
            {editing && (
                <Dialog open onOpenChange={(o) => !o && setEditing(false)}>
                    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                        <DialogTitle>Modifica task: {task.title}</DialogTitle>
                        <TaskForm task={task} onSuccess={async () => { setEditing(false); await refetchData('tasks'); }} onCancel={() => setEditing(false)} />
                    </DialogContent>
                </Dialog>
            )}
            {chatting && currentUser && (
                <TaskChat task={task} users={usersById} isOpen onClose={() => setChatting(false)} onMessageSent={async () => { setChatting(false); await refetchData('tasks'); }} />
            )}
        </>
    );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: 'bad' | 'warn' }) {
    return (
        <div className="flex flex-col gap-0.5 rounded-xl border border-[#DEDAD0] bg-white p-4">
            <span className="text-xs text-[#5A5850]">{label}</span>
            <span className={cn('text-sm font-semibold', tone === 'bad' && 'text-[#C4442A]', tone === 'warn' && 'text-[#8A6A00]')}>{value}</span>
        </div>
    );
}

function Person({ label, user }: { label: string; user?: { name: string; avatar?: string } }) {
    return (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#DEDAD0] bg-white p-4">
            {user ? <Avatar className="h-8 w-8"><AvatarImage src={getUserAvatar(user)} alt="" /><AvatarFallback className="text-[10px]">{getInitials(user.name)}</AvatarFallback></Avatar> : <span className="h-8 w-8 rounded-full bg-[#ECE9E1]" />}
            <span className="flex min-w-0 flex-col"><span className="text-xs text-[#5A5850]">{label}</span><span className="truncate text-sm font-semibold">{user?.name ?? 'Nessuno'}</span></span>
        </div>
    );
}
