'use client';

import React, { useState } from 'react';
import { Check, Send, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import type { Task } from '@/lib/data';
import { deleteTask, updateTask } from '@/lib/actions';
import { approvalAttachment, availableDecisions, DECISION_LABEL, needsAttachmentToSend, rejectionUpdate, type TaskDecision } from '@/lib/task-decisions';
import { playSound } from '@/lib/sounds';
import { isAdminUser } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

/*
 * Le decisioni su un task (manda in approvazione, al cliente, approva, rifiuta, elimina) con la loro finestrella di
 * conferma, usabili sia dal dettaglio sia dalle schede della Lavagna. Le regole sono in lib/task-decisions.ts.
 */

const EMPTY_FORM = { url: '', name: '', reason: '', newDueDate: '', sendEmail: true };

export function useTaskDecision(onDone?: (task: Task, decision: TaskDecision) => void) {
    const { currentUser, permissions, stopTimer, isTimerRunning, refetchData } = useLayoutData();
    // 'choose-send' = l'utente ha cliccato «manda»: si sceglie se in approvazione interna o al cliente
    const [pending, setPending] = useState<{ task: Task; decision: TaskDecision | 'choose-send' } | null>(null);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const isAdmin = isAdminUser(currentUser);
    const canApprove = isAdmin || (!!currentUser && (permissions[currentUser.role] || []).includes('_approve-tasks'));

    /** Manda in approvazione senza finestrella quando non serve chiedere nulla; il toast permette di annullare. */
    const sendNow = async (task: Task, decision: 'send-approval' | 'send-client') => {
        if (!currentUser) return;
        const status = decision === 'send-client' ? 'In Approvazione Cliente' : 'In Approvazione';
        const previous = task.status;
        if (isTimerRunning(task.id)) stopTimer(task.id);
        try {
            await updateTask(task.id, { status }, currentUser.id, canApprove, true);
            void refetchData('tasks');
            toast.success(status === 'In Approvazione Cliente' ? 'Mandato al cliente' : 'Mandato in approvazione', {
                description: task.title,
                action: { label: 'Annulla', onClick: async () => { try { await updateTask(task.id, { status: previous }, currentUser.id, canApprove, false); void refetchData('tasks'); toast('Rimesso in ' + previous); } catch { toast.error('Non sono riuscito ad annullare'); } } },
            });
            onDone?.(task, decision);
        } catch (e: any) { toast.error(e?.message || 'Non è andata: riprova.'); }
    };
    const ask = (task: Task, decision: TaskDecision) => {
        // «Manda»: se si può mandare anche al cliente, prima si sceglie dove (approvazione interna o cliente)
        if (decision === 'send-approval' && availableDecisions(task, { canApprove, isAdmin }).includes('send-client')) {
            setForm(EMPTY_FORM); setPending({ task, decision: 'choose-send' }); return;
        }
        if ((decision === 'send-approval' || decision === 'send-client') && !needsAttachmentToSend(task)) { void sendNow(task, decision); return; }
        setForm(EMPTY_FORM); setPending({ task, decision });
    };
    const decisionsFor = (task: Pick<Task, 'status'>) => availableDecisions(task, { canApprove, isAdmin });

    const run = async (chosen?: 'send-approval' | 'send-client') => {
        if (!currentUser || !pending) return;
        const task = pending.task;
        const decision: TaskDecision | null = chosen ?? (pending.decision === 'choose-send' ? null : pending.decision);
        if (!decision) return;
        setBusy(true);
        try {
            if (decision === 'send-approval' || decision === 'send-client') {
                const status = decision === 'send-client' ? 'In Approvazione Cliente' : 'In Approvazione';
                if (isTimerRunning(task.id)) stopTimer(task.id);
                const data: Partial<Task> = { status };
                // Il link è facoltativo: se c'è dev'essere valido, se manca si manda lo stesso (es. una verifica senza bozza)
                if (needsAttachmentToSend(task) && form.url.trim()) {
                    const att = approvalAttachment(form.url, form.name, currentUser.id, new Date());
                    if (!att) { toast.error('Il link non è valido: incolla un indirizzo https://… o un percorso del NAS (smb://…), oppure lascialo vuoto.'); setBusy(false); return; }
                    data.attachments = [...(task.attachments || []), att];
                }
                const previous = task.status;
                await updateTask(task.id, data, currentUser.id, canApprove, true);
                toast.success(status === 'In Approvazione Cliente' ? 'Mandato al cliente' : 'Mandato in approvazione', {
                    description: task.title,
                    action: { label: 'Annulla', onClick: async () => { try { await updateTask(task.id, { status: previous }, currentUser.id, canApprove, false); void refetchData('tasks'); toast('Rimesso in ' + previous); } catch { toast.error('Non sono riuscito ad annullare'); } } },
                });
            } else if (decision === 'approve') {
                await updateTask(task.id, { status: 'Approvato', rejectionReason: '' }, currentUser.id, canApprove, form.sendEmail);
                playSound('task_approval');
                window.dispatchEvent(new Event('taskCompleted'));
                toast.success('Approvato', { description: task.title });
            } else if (decision === 'reject') {
                if (!form.reason.trim()) { toast.error('Scrivi il motivo: chi ci lavora deve sapere cosa cambiare.'); setBusy(false); return; }
                await updateTask(task.id, rejectionUpdate(task, form.reason, form.newDueDate || undefined, { id: currentUser.id, name: currentUser.name }), currentUser.id, canApprove, form.sendEmail);
                playSound('task_rejected');
                toast.warning('Rifiutato: torna in Da Fare', { description: task.title });
            } else if (decision === 'delete') {
                await deleteTask(task.id, currentUser.id);
                toast.success('Task eliminato.');
            }
            void refetchData('tasks');
            setPending(null);
            onDone?.(task, decision);
        } catch (e: any) {
            toast.error(e?.message || 'Non è andata: riprova.');
        } finally { setBusy(false); }
    };

    const dialog = pending ? (
        <Dialog open onOpenChange={(o) => !o && !busy && setPending(null)}>
            <DialogContent className="max-w-md border-[#DEDAD0] bg-white text-[#0F0F0D]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }} onClick={(e) => e.stopPropagation()}>
                <DialogTitle className="text-lg font-semibold">{pending.decision === 'choose-send' ? 'A chi lo mandi?' : DECISION_LABEL[pending.decision]}</DialogTitle>
                <p className="-mt-1 truncate text-sm text-[#5A5850]">{pending.task.title}</p>
                {pending.decision === 'choose-send' ? (
                    <div className="flex flex-col gap-3 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                            <button type="button" disabled={busy} onClick={() => run('send-approval')} className="flex flex-col items-start gap-1 rounded-xl border-2 border-[#2E63E8] bg-white p-3 text-left hover:bg-[#EEF3FD] disabled:opacity-60">
                                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#2E63E8]"><Send className="h-3.5 w-3.5" />In approvazione</span>
                                <span className="text-xs leading-snug text-[#5A5850]">Lo controlla chi approva in agenzia.</span>
                            </button>
                            <button type="button" disabled={busy} onClick={() => run('send-client')} className="flex flex-col items-start gap-1 rounded-xl border-2 border-[#7B4FE0] bg-white p-3 text-left hover:bg-[#F3EEFC] disabled:opacity-60">
                                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#7B4FE0]"><Send className="h-3.5 w-3.5" />Al cliente</span>
                                <span className="text-xs leading-snug text-[#5A5850]">Passa in «In attesa cliente».</span>
                            </button>
                        </div>
                        {needsAttachmentToSend(pending.task) && (
                            <>
                                <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Link a cosa va visto (facoltativo)<input type="text" inputMode="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… oppure smb://WRD-NAS… (Drive, Canva, NAS)" className="h-10 rounded-lg border border-[#DEDAD0] px-3 text-sm text-[#0F0F0D]" /></label>
                                {form.url.trim() && <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Nome (facoltativo)<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bozza v2" className="h-10 rounded-lg border border-[#DEDAD0] px-3 text-sm text-[#0F0F0D]" /></label>}
                            </>
                        )}
                        <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => setPending(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5A5850] hover:bg-[#F3F1EA]">Annulla</button></div>
                    </div>
                ) : (<>
                <DecisionBody task={pending.task} decision={pending.decision} form={form} setForm={setForm} />
                <div className="flex justify-end gap-2 pt-2">
                    <button type="button" disabled={busy} onClick={() => setPending(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5A5850] hover:bg-[#F3F1EA]">Annulla</button>
                    <button type="button" disabled={busy} onClick={() => run()} className={cn('h-9 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60', pending.decision === 'delete' || pending.decision === 'reject' ? 'bg-[#C4442A] hover:bg-[#A93A23]' : pending.decision === 'approve' ? 'bg-[#1F8A5B] hover:bg-[#19744C]' : 'bg-[#0F0F0D] hover:bg-[#2A2A26]')}>{busy ? 'Un attimo…' : DECISION_LABEL[pending.decision]}</button>
                </div>
                </>)}
            </DialogContent>
        </Dialog>
    ) : null;

    return { ask, decisionsFor, dialog, canApprove, isAdmin };
}

type Form = typeof EMPTY_FORM;

function DecisionBody({ task, decision, form, setForm }: { task: Task; decision: TaskDecision; form: Form; setForm: (f: Form) => void }) {
    return (
        <div className="flex flex-col gap-3 pt-1">
            {(decision === 'send-approval' || decision === 'send-client') && (needsAttachmentToSend(task) ? (
                <>
                    <p className="text-sm">Se c'è qualcosa da vedere, incolla il link (Drive, Canva, bozza del sito…). Altrimenti manda e basta.</p>
                    <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Link (facoltativo)<input type="text" inputMode="url" autoFocus value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… oppure smb://WRD-NAS…" className="h-10 rounded-lg border border-[#DEDAD0] px-3 text-sm text-[#0F0F0D]" /></label>
                    <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Nome (facoltativo)<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bozza v2" className="h-10 rounded-lg border border-[#DEDAD0] px-3 text-sm text-[#0F0F0D]" /></label>
                </>
            ) : <p className="text-sm">{decision === 'send-client' ? 'Il task passa in «In attesa cliente» e chi segue il cliente riceve l\'avviso.' : 'Il task passa in «In Approvazione» con gli allegati già presenti.'}</p>)}
            {decision === 'approve' && <p className="text-sm">Il task si chiude come <b>Approvato</b>{task.publicationDate ? ' e resta in programma per la pubblicazione' : ''}.</p>}
            {decision === 'reject' && (
                <>
                    <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Cosa va cambiato<textarea autoFocus rows={4} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="rounded-lg border border-[#DEDAD0] p-3 text-sm leading-relaxed text-[#0F0F0D]" /></label>
                    <label className="flex flex-col gap-1 text-xs text-[#5A5850]">Nuova scadenza (facoltativa)<input type="date" value={form.newDueDate} onChange={(e) => setForm({ ...form, newDueDate: e.target.value })} className="h-10 rounded-lg border border-[#DEDAD0] px-3 text-sm text-[#0F0F0D]" /></label>
                    <p className="text-xs text-[#5A5850]">Torna in Da Fare e gli allegati di approvazione vengono tolti.</p>
                </>
            )}
            {decision === 'delete' && <p className="text-sm">Viene eliminato per tutti, con tempo registrato e commenti. <b>Non si può annullare.</b></p>}
            {(decision === 'approve' || decision === 'reject') && (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.sendEmail} onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })} className="h-4 w-4 accent-[#FFD21F]" />Avvisa via mail chi ci lavora</label>
            )}
        </div>
    );
}

/** I pulsanti delle decisioni: estesi (dettaglio) o compatti a icona (schede della Lavagna). */
export function DecisionButtons({ task, decisions, ask, compact }: { task: Task; decisions: TaskDecision[]; ask: (t: Task, d: TaskDecision) => void; compact?: boolean }) {
    const on = (d: TaskDecision) => (e: React.MouseEvent) => { e.stopPropagation(); e.preventDefault(); ask(task, d); };
    if (compact) {
        const btn = 'inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors';
        return (
            <span className="flex items-center gap-1">
                {decisions.includes('approve') && <button type="button" onClick={on('approve')} title="Approva" aria-label="Approva" className={cn(btn, 'border-[#1F8A5B] bg-[#1F8A5B] text-white hover:bg-[#19744C]')}><Check className="h-3.5 w-3.5" /></button>}
                {decisions.includes('reject') && <button type="button" onClick={on('reject')} title="Rifiuta" aria-label="Rifiuta" className={cn(btn, 'border-[#E8B4A6] bg-white text-[#C4442A] hover:bg-[#FBEFEC]')}><X className="h-3.5 w-3.5" /></button>}
                {decisions.includes('send-approval') && <button type="button" onClick={on('send-approval')} title="Manda in approvazione" aria-label="Manda in approvazione" className={cn(btn, 'border-[#2E63E8] bg-white text-[#2E63E8] hover:bg-[#EEF3FD]')}><Send className="h-3.5 w-3.5" /></button>}
            </span>
        );
    }
    return (
        <span className="flex flex-wrap gap-2">
            {decisions.includes('approve') && <button type="button" onClick={on('approve')} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1F8A5B] px-3 text-sm font-semibold text-white hover:bg-[#19744C]"><Check className="h-3.5 w-3.5" />Approva</button>}
            {decisions.includes('reject') && <button type="button" onClick={on('reject')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E8B4A6] bg-white px-3 text-sm font-semibold text-[#C4442A] hover:bg-[#FBEFEC]"><X className="h-3.5 w-3.5" />Rifiuta</button>}
            {decisions.includes('send-approval') && <button type="button" onClick={on('send-approval')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2E63E8] bg-white px-3 text-sm font-semibold text-[#2E63E8] hover:bg-[#EEF3FD]"><Send className="h-3.5 w-3.5" />In approvazione</button>}
            {decisions.includes('send-client') && <button type="button" onClick={on('send-client')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#7B4FE0] bg-white px-3 text-sm font-semibold text-[#7B4FE0] hover:bg-[#F3EEFC]"><Send className="h-3.5 w-3.5" />Al cliente</button>}
            {decisions.includes('delete') && <button type="button" onClick={on('delete')} aria-label="Elimina task" title="Elimina" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DEDAD0] bg-white text-[#5A5850] hover:border-[#E8B4A6] hover:text-[#C4442A]"><Trash2 className="h-4 w-4" /></button>}
        </span>
    );
}
