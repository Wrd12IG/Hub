/**
 * lib/task-people.ts
 *
 * Chi lavora a un task. `assignedUserId` è la persona principale (come sempre: filtri, notifiche, carico), `assignedUserIds`
 * sono le altre che ci lavorano insieme. Ogni pagina che chiede «è mio?» passa da qui, così la regola è una sola.
 */
import type { Task } from './data';

/** Tutte le persone del task, la principale per prima, senza doppioni. */
export function taskPeople(t: Pick<Task, 'assignedUserId' | 'assignedUserIds'>): string[] {
    const out: string[] = [];
    if (t.assignedUserId) out.push(t.assignedUserId);
    for (const id of t.assignedUserIds ?? []) if (id && !out.includes(id)) out.push(id);
    return out;
}

/** Il task è di questa persona (principale o insieme ad altri)? */
export function isAssignedTo(t: Pick<Task, 'assignedUserId' | 'assignedUserIds'>, userId: string): boolean {
    return taskPeople(t).includes(userId);
}

/** I campi che una copia eredita: il lavoro da fare, non la sua storia (tempo, commenti, approvazioni, stato). */
export function duplicateFields(t: Task): Omit<Task, 'id'> {
    return {
        title: `Copia di ${t.title}`,
        description: t.description,
        status: 'Da Fare',
        priority: t.priority,
        dueDate: undefined,
        estimatedDuration: t.estimatedDuration || 0,
        timeSpent: 0,
        clientId: t.clientId,
        projectId: t.projectId,
        assignedUserId: t.assignedUserId,
        assignedUserIds: t.assignedUserIds,
        activityType: t.activityType,
        dependencies: [],
        attachments: [],
        requiresTwoStepApproval: t.requiresTwoStepApproval,
        skipAttachmentOnApproval: t.skipAttachmentOnApproval,
    } as Omit<Task, 'id'>;
}
