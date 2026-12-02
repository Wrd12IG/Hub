/**
 * lib/lavoro.ts
 *
 * «Lavoro»: la lavagna dello staff nella nuova interfaccia. Quattro colonne (da fare, in corso, dal cliente, fatti
 * questa settimana) per una persona o per tutta la squadra. Pura: la pagina porta i task, qui si decide la colonna.
 */
import type { Task } from './data';
import { isArchivedTask, isWaitingOnClient } from './task-model';
import { byDueThenPriority } from './oggi';
import { dueDay, localDay } from './cruscotto';

export type ColumnId = 'todo' | 'doing' | 'client' | 'done';

export interface Board {
    todo: Task[];
    /** In lavorazione o in approvazione interna: qualcuno ci sta lavorando o deve guardarlo. */
    doing: Task[];
    client: Task[];
    /** Approvati negli ultimi sette giorni, i più recenti prima. */
    done: Task[];
    /** Quanti dei task aperti sono scaduti (per la frase in testa). */
    overdue: number;
}

export const COLUMN_LABEL: Record<ColumnId, string> = { todo: 'Da fare', doing: 'In corso', client: 'Dal cliente', done: 'Fatti questa settimana' };

/** Mette ogni task nella sua colonna. `userId` = solo i suoi; null = tutti. Gli archiviati non si vedono. */
export function buildBoard(tasks: Task[], userId: string | null, now: Date): Board {
    const b: Board = { todo: [], doing: [], client: [], done: [], overdue: 0 };
    const today = localDay(now);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    for (const t of tasks) {
        if (isArchivedTask(t)) continue;
        if (userId && t.assignedUserId !== userId) continue;
        if (t.status === 'Approvato') {
            const at = t.statusChangedAt ?? t.updatedAt;
            if (at && at >= weekAgo) b.done.push(t);
            continue;
        }
        if (isWaitingOnClient(t)) { b.client.push(t); continue; }
        const due = dueDay(t.dueDate);
        if (due && due < today) b.overdue++;
        if (t.status === 'Da Fare') b.todo.push(t); else b.doing.push(t);
    }
    b.todo.sort(byDueThenPriority); b.doing.sort(byDueThenPriority); b.client.sort(byDueThenPriority);
    b.done.sort((a, c) => String(c.statusChangedAt ?? c.updatedAt).localeCompare(String(a.statusChangedAt ?? a.updatedAt)));
    return b;
}

/** La frase in testa: quanti aperti, quanti scaduti, quanti chiusi nella settimana. */
export function boardHeadline(b: Board, whose: 'mine' | 'team'): string {
    const open = b.todo.length + b.doing.length + b.client.length;
    const who = whose === 'mine' ? 'Hai' : 'La squadra ha';
    const parts = [`${open} ${open === 1 ? 'task aperto' : 'task aperti'}`];
    if (b.overdue) parts.push(`${b.overdue} ${b.overdue === 1 ? 'scaduto' : 'scaduti'}`);
    if (b.client.length) parts.push(`${b.client.length} dal cliente`);
    const done = b.done.length ? ` ${b.done.length} ${b.done.length === 1 ? 'chiuso' : 'chiusi'} negli ultimi sette giorni.` : '';
    return `${who} ${parts.join(', ')}.${done}`;
}

/** Il task è in ritardo? (data passata e non chiuso, non dal cliente) */
export function isLate(t: Task, now: Date): boolean {
    if (t.status === 'Approvato' || isArchivedTask(t) || isWaitingOnClient(t)) return false;
    const due = dueDay(t.dueDate);
    return !!due && due < localDay(now);
}
