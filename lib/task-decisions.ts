/**
 * lib/task-decisions.ts
 *
 * Cosa si può fare con un task dal dettaglio della nuova interfaccia (mandare in approvazione, approvare, rifiutare,
 * eliminare) e come si prepara l'aggiornamento. Logica pura: la UI è components/task-detail-drawer.tsx, la scrittura è
 * updateTask/deleteTask di lib/actions.ts. Le regole sono le stesse dell'elenco classico (tasks-content.tsx).
 */
import type { Attachment, Task, TaskRejection } from './data';

export type TaskDecision = 'send-approval' | 'send-client' | 'approve' | 'reject' | 'delete';

export interface DecisionContext {
    /** Amministratore o ruolo con «_approve-tasks». */
    canApprove: boolean;
    isAdmin: boolean;
}

const IN_APPROVAL = ['In Approvazione', 'In Approvazione Cliente'];
const CLOSED = ['Approvato', 'Annullato'];

/** Le azioni disponibili per questo task e questa persona, nell'ordine in cui mostrarle. */
export function availableDecisions(task: Pick<Task, 'status'>, ctx: DecisionContext): TaskDecision[] {
    const out: TaskDecision[] = [];
    if (!CLOSED.includes(task.status)) {
        if (!IN_APPROVAL.includes(task.status)) {
            out.push('send-approval');
            if (ctx.canApprove) out.push('send-client');
        } else if (task.status === 'In Approvazione' && ctx.canApprove) {
            out.push('send-client');
        }
        if (IN_APPROVAL.includes(task.status) && ctx.canApprove) out.push('approve', 'reject');
    }
    if (ctx.isAdmin) out.push('delete');
    return out;
}

/** Per mandare in approvazione serve almeno un allegato, salvo il task dica di no. */
export function needsAttachmentToSend(task: Pick<Task, 'attachments' | 'skipAttachmentOnApproval'>): boolean {
    if (task.skipAttachmentOnApproval) return false;
    return !(task.attachments && task.attachments.length > 0);
}

/**
 * Il link di un allegato di approvazione: un indirizzo web (http/https) oppure un percorso del NAS
 * (smb://, afp://, file://, o il formato Windows \\NAS\cartella, che diventa smb://NAS/cartella).
 * Gli spazi nei percorsi diventano %20, così il link si apre dal browser. null se non è un link.
 */
export function approvalLink(raw: string): string | null {
    let u = raw.trim().replace(/^["'<]+|["'>]+$/g, '');
    if (!u) return null;
    if (/^\\\\[^\\]+\\/.test(u)) u = 'smb://' + u.slice(2).replace(/\\/g, '/');
    if (/^https?:\/\/\S+$/i.test(u)) return u;
    if (/^(smb|afp|file):\/\/./i.test(u)) {
        let decoded = u;
        try { decoded = decodeURI(u); } catch { /* già scritto con caratteri non codificabili: lo si codifica com'è */ }
        return encodeURI(decoded);
    }
    return null;
}

/** Un allegato «di approvazione» da un link incollato: il nome è l'ultimo pezzo dell'indirizzo se non dato. */
export function approvalAttachment(url: string, filename: string | undefined, userId: string, at: Date): Attachment | null {
    const u = approvalLink(url);
    if (!u) return null;
    let name = (filename || '').trim();
    if (!name) {
        const last = u.replace(/[?#].*$/, '').split('/').filter(Boolean).pop() || '';
        try { name = decodeURIComponent(/^https?:/i.test(u) && u.split('/').filter(Boolean).length <= 2 ? new URL(u).hostname : last); } catch { name = last || u; }
    }
    return { url: u, filename: name, date: at.toISOString(), userId, version: 1, documentType: 'Approvazione' };
}

/** L'aggiornamento di un rifiuto: torna in Da Fare, perde gli allegati di approvazione, conta la rilavorazione. */
export function rejectionUpdate(task: Pick<Task, 'attachments' | 'reworkCount' | 'rejections'>, reason: string, newDueDate?: string, by?: { id: string; name?: string }, now: Date = new Date()): Partial<Task> {
    const update: Partial<Task> = {
        status: 'Da Fare',
        rejectionReason: reason.trim(),
        attachments: (task.attachments || []).filter((a) => a.documentType !== 'Approvazione'),
        reworkCount: (task.reworkCount ?? 0) + 1,
    };
    if (newDueDate) update.dueDate = newDueDate;
    // La cronologia dei rifiuti: si aggiunge, non si sovrascrive
    if (by) update.rejections = [...(task.rejections ?? []), { reason: reason.trim(), at: now.toISOString(), byUserId: by.id, ...(by.name ? { byName: by.name } : {}) }];
    return update;
}

/**
 * I rifiuti del task, dal più recente. I task rifiutati prima che esistesse la cronologia hanno solo l'ultimo motivo
 * (`rejectionReason`): compare come unica voce, senza data.
 */
export function rejectionHistory(task: Pick<Task, 'rejections' | 'rejectionReason'>): Array<Omit<TaskRejection, 'at'> & { at: string | null }> {
    const list = (task.rejections ?? []).filter((r) => r && r.reason);
    if (list.length) return [...list].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const legacy = (task.rejectionReason ?? '').trim();
    return legacy ? [{ reason: legacy, at: null }] : [];
}

export const DECISION_LABEL: Record<TaskDecision, string> = {
    'send-approval': 'Manda in approvazione',
    'send-client': 'Manda al cliente',
    approve: 'Approva',
    reject: 'Rifiuta',
    delete: 'Elimina',
};

/** Se il task è tornato indietro dopo un rifiuto e ci si sta ancora lavorando: quante volte e perché. */
export function rejectionOf(task: Pick<Task, 'status' | 'rejectionReason' | 'reworkCount'>): { times: number; reason: string } | null {
    const reason = (task.rejectionReason ?? '').trim();
    if (!reason) return null;
    if (task.status !== 'Da Fare' && task.status !== 'In Lavorazione') return null;
    return { times: Math.max(1, task.reworkCount ?? 1), reason };
}
