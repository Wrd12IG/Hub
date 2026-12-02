'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ExternalLink, MessageSquare, Paperclip, Pencil, Play, Square } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import type { Task } from '@/lib/data';
import { dueLabel, waitingDays } from '@/lib/oggi';
import { isWaitingOnClient } from '@/lib/task-model';
import { isLate } from '@/lib/lavoro';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { deleteTask, updateTask } from '@/lib/actions';
import { taskPeople } from '@/lib/task-people';
import { approvalAttachment, availableDecisions, DECISION_LABEL, needsAttachmentToSend, rejectionUpdate, type TaskDecision } from '@/lib/task-decisions';
import { playSound } from '@/lib/sounds';
import { isAdminUser } from '@/lib/roles';
import { Check, Copy, Send, Trash2, X } from 'lucide-react';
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
export function fmtMinutes(min: number): string {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    if (h === 0) return `${m} min`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

const STATUS_TONE: Record<string, string> = {
    'Da Fare': 'bg-[#F3F1EB] text-[#141518]', 'In Lavorazione': 'bg-[#FFF6D1] text-[#8A6A00]', 'In Approvazione': 'bg-[#D6E1FB] text-[#2E63E8]',
    'In Approvazione Cliente': 'bg-[#E6DDFA] text-[#7B4FE0]', 'Approvato': 'bg-[#E3F4EA] text-[#1F8A5B]', 'Annullato': 'bg-[#ECE9E1] text-[#5F626B]',
};

export function TaskDetailDrawer({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
    const { tasksById, users, clientsById, projectsById, activityTypes, currentUser, permissions, startTimer, stopTimer, isTimerRunning, refetchData } = useLayoutData();
    const [editing, setEditing] = useState(false);
    const [copying, setCopying] = useState(false); // Duplica: il modulo precompilato, si sistema e si salva
    const [chatting, setChatting] = useState(false);
    const [decision, setDecision] = useState<TaskDecision | null>(null);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({ url: '', name: '', reason: '', newDueDate: '', sendEmail: true });
    const isAdmin = isAdminUser(currentUser);
    const canApprove = isAdmin || (!!currentUser && (permissions[currentUser.role] || []).includes('_approve-tasks'));
    const task: Task | undefined = taskId ? tasksById[taskId] : undefined;
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const now = useMemo(() => new Date(), [taskId]); // eslint-disable-line react-hooks/exhaustive-deps -- «adesso» basta che sia quello dell'apertura

    if (!task) return <Dialog open={!!taskId} onOpenChange={(o) => !o && onClose()}><DialogContent><DialogTitle>Task</DialogTitle><p className="pt-2 text-sm text-[#5F626B]">Task non trovato.</p></DialogContent></Dialog>;

    const client = clientsById[task.clientId];
    const project = task.projectId ? projectsById[task.projectId] : undefined;
    const assignee = task.assignedUserId ? usersById[task.assignedUserId] : undefined;
    const others = taskPeople(task).slice(1).map((id) => usersById[id]).filter(Boolean);
    const creator = task.createdBy ? usersById[task.createdBy] : undefined;
    const decisions = availableDecisions(task, { canApprove, isAdmin });
    const openDecision = (d: TaskDecision) => { setForm({ url: '', name: '', reason: '', newDueDate: '', sendEmail: true }); setDecision(d); };
    /** Esegue la decisione scelta nella finestrella: stessa logica dell'elenco classico, scritta con updateTask/deleteTask. */
    const runDecision = async () => {
        if (!currentUser || !decision) return;
        setBusy(true);
        try {
            if (decision === 'send-approval' || decision === 'send-client') {
                const status = decision === 'send-client' ? 'In Approvazione Cliente' : 'In Approvazione';
                if (isTimerRunning(task.id)) stopTimer(task.id);
                const data: Partial<Task> = { status };
                if (needsAttachmentToSend(task)) {
                    const att = approvalAttachment(form.url, form.name, currentUser.id, new Date());
                    if (!att) { toast.error('Incolla un link valido (https://…) a ciò che va approvato.'); setBusy(false); return; }
                    data.attachments = [...(task.attachments || []), att];
                }
                await updateTask(task.id, data, currentUser.id, canApprove, true);
                toast.success(status === 'In Approvazione Cliente' ? 'Mandato al cliente.' : 'Mandato in approvazione.');
            } else if (decision === 'approve') {
                await updateTask(task.id, { status: 'Approvato', rejectionReason: '' }, currentUser.id, canApprove, form.sendEmail);
                playSound('task_approval');
                window.dispatchEvent(new Event('taskCompleted'));
                toast.success('Approvato', { description: task.title });
            } else if (decision === 'reject') {
                if (!form.reason.trim()) { toast.error('Scrivi il motivo: chi ci lavora deve sapere cosa cambiare.'); setBusy(false); return; }
                await updateTask(task.id, rejectionUpdate(task, form.reason, form.newDueDate || undefined), currentUser.id, canApprove, form.sendEmail);
                playSound('task_rejected');
                toast.warning('Rifiutato: torna in Da Fare', { description: task.title });
            } else if (decision === 'delete') {
                await deleteTask(task.id, currentUser.id);
                toast.success('Task eliminato.');
            }
            await refetchData('tasks');
            setDecision(null);
            if (decision === 'delete') onClose();
        } catch (e: any) {
            toast.error(e?.message || 'Non è andata: riprova.');
        } finally { setBusy(false); }
    };
    const type = activityTypes.find((a) => a.name === task.activityType || a.id === task.activityType);
    const spentMin = Math.round((task.timeSpent || 0) / 60);
    const estMin = task.estimatedDuration || 0;
    const over = estMin > 0 && spentMin > estMin;
    const pct = estMin > 0 ? Math.min(100, Math.round((spentMin / estMin) * 100)) : 0;
    const running = isTimerRunning(task.id);
    const desc = (task.description || '').replace(/<[^>]+>/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const waiting = isWaitingOnClient(task) ? waitingDays(task, now) : null;
    const closed = task.status === 'Approvato' || task.status === 'Annullato';

    return (
        <>
            <Dialog open={!!taskId && !editing && !copying} onOpenChange={(o) => !o && onClose()}>
                <DialogContent className="flex max-h-[92vh] w-[min(96vw,1040px)] max-w-none flex-col gap-0 overflow-y-auto border-[#DCD8CE] bg-[#F3F1EB] p-0 text-[#141518]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                    {/* testata */}
                    <div className="flex flex-col gap-3 border-b border-[#DCD8CE] bg-white px-6 pb-5 pt-6">
                        <div className="flex items-center gap-3">
                            <ClientMark client={client} size={36} />
                            <span className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-semibold">{client?.name ?? 'Senza cliente'}</span>
                                {project && <span className="truncate text-xs text-[#5F626B]">{project.name}</span>}
                            </span>
                            <span className={cn('ml-auto shrink-0 rounded-md px-2 py-1 text-xs font-semibold', STATUS_TONE[task.status] ?? 'bg-[#ECE9E1]')}>{task.status}</span>
                        </div>
                        <DialogTitle className="text-[24px] font-semibold leading-tight tracking-[-0.4px] text-[#141518]">{task.title}</DialogTitle>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F626B]">
                            {task.activityType && <span className="inline-flex h-6 items-center rounded-md px-2 font-semibold" style={{ background: type?.color ? `${type.color}22` : '#ECE9E1', color: type?.color ?? '#5F626B' }}>{task.activityType}</span>}
                            <span className={cn('rounded-md px-2 py-1 font-semibold', task.priority === 'Critica' ? 'bg-[#FBEFEC] text-[#C4442A]' : task.priority === 'Alta' ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#ECE9E1]')}>Priorità {task.priority}</span>
                            {task.publicationDate && <span>esce {dueLabel(task.publicationDate, now)}</span>}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                            {!closed && (running
                                ? <button type="button" onClick={() => stopTimer(task.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141518] px-3 text-sm font-semibold text-white"><Square className="h-3.5 w-3.5" />Ferma il timer</button>
                                : <button type="button" onClick={() => startTimer(task)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F5C518] px-3 text-sm font-semibold text-[#141518] hover:bg-[#E9BA12]"><Play className="h-3.5 w-3.5" />Timer</button>)}
                            <button type="button" onClick={() => setEditing(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCD8CE] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><Pencil className="h-3.5 w-3.5" />Modifica</button>
                            <button type="button" onClick={() => setChatting(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCD8CE] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><MessageSquare className="h-3.5 w-3.5" />Chat</button>
                            <button type="button" onClick={() => setCopying(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCD8CE] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]"><Copy className="h-3.5 w-3.5" />Duplica</button>
                            <span className="ml-auto flex flex-wrap gap-2">
                                {decisions.includes('approve') && <button type="button" onClick={() => openDecision('approve')} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1F8A5B] px-3 text-sm font-semibold text-white hover:bg-[#19744C]"><Check className="h-3.5 w-3.5" />Approva</button>}
                                {decisions.includes('reject') && <button type="button" onClick={() => openDecision('reject')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E8B4A6] bg-white px-3 text-sm font-semibold text-[#C4442A] hover:bg-[#FBEFEC]"><X className="h-3.5 w-3.5" />Rifiuta</button>}
                                {decisions.includes('send-approval') && <button type="button" onClick={() => openDecision('send-approval')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2E63E8] bg-white px-3 text-sm font-semibold text-[#2E63E8] hover:bg-[#EEF3FD]"><Send className="h-3.5 w-3.5" />In approvazione</button>}
                                {decisions.includes('send-client') && <button type="button" onClick={() => openDecision('send-client')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#7B4FE0] bg-white px-3 text-sm font-semibold text-[#7B4FE0] hover:bg-[#F3EEFC]"><Send className="h-3.5 w-3.5" />Al cliente</button>}
                                {decisions.includes('delete') && <button type="button" onClick={() => openDecision('delete')} aria-label="Elimina task" title="Elimina" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCD8CE] bg-white text-[#5F626B] hover:border-[#E8B4A6] hover:text-[#C4442A]"><Trash2 className="h-4 w-4" /></button>}
                            </span>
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
                            <section className={cn('flex flex-col gap-2 rounded-xl border border-[#DCD8CE] bg-white p-4')}>
                                <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">Tempo</span><span className={cn('text-sm', over ? 'font-semibold text-[#C4442A]' : 'text-[#5F626B]')}>{fmtMinutes(spentMin)}{estMin > 0 ? ` su ${fmtMinutes(estMin)} previste` : ' lavorate'}{over ? ` · oltre di ${fmtMinutes(spentMin - estMin)}` : estMin > 0 ? ` · ${pct}%` : ''}</span></div>
                                <div className="flex h-2 overflow-hidden rounded-full bg-[#ECE9E1]"><span className={cn('rounded-full', over ? 'bg-[#C4442A]' : pct >= 80 ? 'bg-[#F5C518]' : 'bg-[#1F8A5B]')} style={{ width: `${estMin > 0 ? pct : 100}%` }} /></div>
                            </section>
                        )}

                        {/* chi */}
                        <section className="grid grid-cols-2 gap-3">
                            <Person label="In carico a" user={assignee} />
                            <Person label="Assegnato da" user={creator} />
                        </section>
                        {others.length > 0 && (
                            <section className="flex flex-col gap-2 rounded-xl border border-[#DCD8CE] bg-white p-4">
                                <span className="text-xs text-[#5F626B]">Ci lavorano anche</span>
                                <div className="flex flex-wrap gap-2">
                                    {others.map((u) => (
                                        <span key={u.id} className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD8CE] py-0.5 pl-0.5 pr-2.5 text-sm">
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
                            <section className="rounded-xl border border-[#DCD8CE] bg-white p-4">
                                <span className="text-sm font-semibold">Descrizione</span>
                                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#3E424D]">{desc}</p>
                            </section>
                        )}
                        {task.rejectionReason && (
                            <section className="rounded-xl border border-[#E8B4A6] bg-[#FBEFEC] p-4">
                                <span className="text-sm font-semibold text-[#C4442A]">Motivo del rifiuto</span>
                                <p className="mt-1 text-sm leading-relaxed text-[#3E424D]">{task.rejectionReason}</p>
                            </section>
                        )}

                        {/* allegati */}
                        {task.attachments && task.attachments.length > 0 && (
                            <section className="rounded-xl border border-[#DCD8CE] bg-white p-4">
                                <span className="text-sm font-semibold">Allegati <span className="text-[#5F626B]">{task.attachments.length}</span></span>
                                <ul className="mt-2 flex flex-col gap-1.5">
                                    {task.attachments.map((a, i) => (
                                        <li key={i}><a href={a.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-2 text-sm text-[#8A6A00] hover:underline"><Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.filename || a.url}</span>{a.documentType === 'Approvazione' && <span className="shrink-0 rounded bg-[#E3F4EA] px-1.5 text-[11px] font-semibold text-[#1F8A5B]">approvazione</span>}</a></li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {/* commenti */}
                        <section className="rounded-xl border border-[#DCD8CE] bg-white p-4">
                            <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">Commenti <span className="text-[#5F626B]">{task.comments?.length ?? 0}</span></span><button type="button" onClick={() => setChatting(true)} className="text-sm font-semibold text-[#8A6A00] hover:underline">Scrivi</button></div>
                            {(!task.comments || task.comments.length === 0) ? <p className="mt-1 text-sm text-[#5F626B]">Nessun commento.</p> : (
                                <ul className="mt-2 flex flex-col gap-3">
                                    {[...task.comments].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp))).slice(-8).map((c) => {
                                        const u = usersById[c.userId];
                                        return (
                                            <li key={c.id} className="flex gap-2.5">
                                                <Avatar className="h-7 w-7"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[10px]">{getInitials(u?.name ?? '?')}</AvatarFallback></Avatar>
                                                <span className="flex min-w-0 flex-col"><span className="text-xs text-[#5F626B]">{u?.name ?? 'Qualcuno'} · {dueLabel(c.timestamp, now)}</span><span className="text-sm leading-snug">{c.text}</span></span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                        <p className="text-xs text-[#5F626B]">Gantt e dipendenze: <Link href={`/tasks?taskId=${task.id}&vista=classica`} className="font-semibold text-[#8A6A00] hover:underline">vista classica<ExternalLink className="ml-0.5 inline h-3 w-3" /></Link></p>
                      </div>
                    </div>
                </DialogContent>
            </Dialog>

            {decision && (
                <Dialog open onOpenChange={(o) => !o && !busy && setDecision(null)}>
                    <DialogContent className="max-w-md border-[#DCD8CE] bg-white text-[#141518]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                        <DialogTitle className="text-lg font-semibold">{DECISION_LABEL[decision]}</DialogTitle>
                        <p className="-mt-1 truncate text-sm text-[#5F626B]">{task.title}</p>
                        <div className="flex flex-col gap-3 pt-1">
                            {(decision === 'send-approval' || decision === 'send-client') && (needsAttachmentToSend(task) ? (
                                <>
                                    <p className="text-sm">Serve il link a ciò che va approvato (Drive, Canva, bozza del sito…).</p>
                                    <label className="flex flex-col gap-1 text-xs text-[#5F626B]">Link<input type="url" autoFocus value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" className="h-10 rounded-lg border border-[#DCD8CE] px-3 text-sm text-[#141518]" /></label>
                                    <label className="flex flex-col gap-1 text-xs text-[#5F626B]">Nome (facoltativo)<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bozza v2" className="h-10 rounded-lg border border-[#DCD8CE] px-3 text-sm text-[#141518]" /></label>
                                </>
                            ) : <p className="text-sm">{decision === 'send-client' ? 'Il task passa in «In attesa cliente» e chi segue il cliente riceve l\'avviso.' : 'Il task passa in «In Approvazione» con gli allegati già presenti.'}</p>)}
                            {decision === 'approve' && <p className="text-sm">Il task si chiude come <b>Approvato</b>{task.publicationDate ? ' e resta in programma per la pubblicazione' : ''}.</p>}
                            {decision === 'reject' && (
                                <>
                                    <label className="flex flex-col gap-1 text-xs text-[#5F626B]">Cosa va cambiato<textarea autoFocus rows={4} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="rounded-lg border border-[#DCD8CE] p-3 text-sm leading-relaxed text-[#141518]" /></label>
                                    <label className="flex flex-col gap-1 text-xs text-[#5F626B]">Nuova scadenza (facoltativa)<input type="date" value={form.newDueDate} onChange={(e) => setForm({ ...form, newDueDate: e.target.value })} className="h-10 rounded-lg border border-[#DCD8CE] px-3 text-sm text-[#141518]" /></label>
                                    <p className="text-xs text-[#5F626B]">Torna in Da Fare e gli allegati di approvazione vengono tolti.</p>
                                </>
                            )}
                            {decision === 'delete' && <p className="text-sm">Viene eliminato per tutti, con tempo registrato e commenti. <b>Non si può annullare.</b></p>}
                            {(decision === 'approve' || decision === 'reject') && (
                                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.sendEmail} onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })} className="h-4 w-4 accent-[#F5C518]" />Avvisa via mail chi ci lavora</label>
                            )}
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" disabled={busy} onClick={() => setDecision(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5F626B] hover:bg-[#F3F1EB]">Annulla</button>
                            <button type="button" disabled={busy} onClick={runDecision} className={cn('h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60', decision === 'delete' || decision === 'reject' ? 'bg-[#C4442A] hover:bg-[#A93A23]' : decision === 'approve' ? 'bg-[#1F8A5B] hover:bg-[#19744C]' : 'bg-[#141518] hover:bg-[#2B2D33]')}>{busy ? 'Un attimo…' : DECISION_LABEL[decision]}</button>
                        </div>
                    </DialogContent>
                </Dialog>
            )}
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
        <div className="flex flex-col gap-0.5 rounded-xl border border-[#DCD8CE] bg-white p-4">
            <span className="text-xs text-[#5F626B]">{label}</span>
            <span className={cn('text-sm font-semibold', tone === 'bad' && 'text-[#C4442A]', tone === 'warn' && 'text-[#8A6A00]')}>{value}</span>
        </div>
    );
}

function Person({ label, user }: { label: string; user?: { name: string; avatar?: string } }) {
    return (
        <div className="flex items-center gap-2.5 rounded-xl border border-[#DCD8CE] bg-white p-4">
            {user ? <Avatar className="h-8 w-8"><AvatarImage src={getUserAvatar(user)} alt="" /><AvatarFallback className="text-[10px]">{getInitials(user.name)}</AvatarFallback></Avatar> : <span className="h-8 w-8 rounded-full bg-[#ECE9E1]" />}
            <span className="flex min-w-0 flex-col"><span className="text-xs text-[#5F626B]">{label}</span><span className="truncate text-sm font-semibold">{user?.name ?? 'Nessuno'}</span></span>
        </div>
    );
}
