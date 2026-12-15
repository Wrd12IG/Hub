/**
 * lib/lavoro.ts
 *
 * «Lavoro»: la lavagna dello staff nella nuova interfaccia. Una colonna per stato (Da Fare, In Lavorazione,
 * In Approvazione, In attesa cliente) più i fatti della settimana, per una persona o per tutta la squadra. Pura: la pagina porta i task, qui si decide la colonna.
 */
import type { Task } from './data';
import { isAssignedTo } from './task-people';
import { CLIENT_WAIT_REMINDER_DAYS, isArchivedTask, isWaitingOnClient } from './task-model';
import { taskSince } from './staff-todo';
import { byDueThenPriority } from './oggi';
import { dueDay, localDay } from './cruscotto';

export type ColumnId = 'todo' | 'doing' | 'review' | 'client' | 'done';

export interface Board {
    todo: Task[];
    /** In lavorazione. */
    doing: Task[];
    /** In approvazione interna: qualcuno di noi deve guardarlo. */
    review: Task[];
    client: Task[];
    /** Approvati negli ultimi sette giorni, i più recenti prima. */
    done: Task[];
    /** Tutti gli approvati caricati (con gli stessi filtri), i più recenti prima: la sezione «Chiusi» li taglia per periodo. */
    closed: Task[];
    /** Quanti dei task aperti sono scaduti (per la frase in testa). */
    overdue: number;
}

/** Le colonne sono gli stati del task, con gli stessi nomi dell'Hub: chi passa dall'elenco alla lavagna non deve tradurre. */
export const COLUMN_LABEL: Record<ColumnId, string> = { todo: 'Da Fare', doing: 'In Lavorazione', review: 'In Approvazione', client: 'In attesa cliente', done: 'Chiusi' };

const closedAt = (t: Task): string => String(t.statusChangedAt ?? t.updatedAt ?? '');
const byClosedDesc = (a: Task, c: Task) => closedAt(c).localeCompare(closedAt(a));

/** I periodi della sezione «Chiusi». null = tutti (serve lo storico completo dei task). */
export const CLOSED_PERIODS: { days: number | null; label: string }[] = [
    { days: 7, label: 'Ultima settimana' },
    { days: 30, label: 'Ultimo mese' },
    { days: 90, label: 'Ultimi 3 mesi' },
    { days: null, label: 'Tutti' },
];

/** I chiusi del periodo (days = null: tutti). */
export function closedInPeriod(closed: Task[], days: number | null, now: Date): Task[] {
    if (days === null) return closed;
    const since = new Date(now.getTime() - days * 86_400_000).toISOString();
    return closed.filter((t) => closedAt(t) >= since);
}

/** Mette ogni task nella sua colonna. `userId` = solo i suoi; null = tutti. Gli archiviati non si vedono. */
export function buildBoard(tasks: Task[], userId: string | null, now: Date): Board {
    const b: Board = { todo: [], doing: [], review: [], client: [], done: [], closed: [], overdue: 0 };
    const today = localDay(now);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    for (const t of tasks) {
        if (isArchivedTask(t)) continue;
        // «I miei» = quelli che faccio io e quelli che ho dato ad altri (chi assegna deve vederli sulla sua lavagna)
        if (userId && !isAssignedTo(t, userId) && t.createdBy !== userId) continue;
        if (t.status === 'Approvato') {
            const at = t.statusChangedAt ?? t.updatedAt;
            if (at && at >= weekAgo) b.done.push(t);
            b.closed.push(t);
            continue;
        }
        if (isWaitingOnClient(t)) { b.client.push(t); continue; }
        const due = dueDay(t.dueDate);
        if (due && due < today) b.overdue++;
        if (t.status === 'Da Fare') b.todo.push(t); else if (t.status === 'In Approvazione') b.review.push(t); else b.doing.push(t);
    }
    b.todo.sort(byDueThenPriority); b.doing.sort(byDueThenPriority); b.review.sort(byDueThenPriority);
    // Dal cliente: prima chi aspetta da più tempo, è quello da sollecitare
    b.client.sort((a, c) => String(taskSince(a) ?? '9').localeCompare(String(taskSince(c) ?? '9')));
    b.done.sort(byClosedDesc);
    b.closed.sort(byClosedDesc);
    return b;
}

/** La frase in testa: quanti aperti, quanti scaduti, quanti chiusi nella settimana. */
export function boardHeadline(b: Board, whose: 'mine' | 'team'): string {
    const open = b.todo.length + b.doing.length + b.review.length + b.client.length;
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

/** Lo stato in cui finisce un task trascinato in una colonna. */
export const COLUMN_STATUS: Record<Exclude<ColumnId, 'done'>, Task['status']> = { todo: 'Da Fare', doing: 'In Lavorazione', review: 'In Approvazione', client: 'In Approvazione Cliente' };

export type DropPlan =
    | { kind: 'status'; status: Task['status'] }
    /** Verso l'approvazione si passa dalla stessa finestrella del pulsante (serve il link se mancano allegati). */
    | { kind: 'ask'; decision: 'send-approval' | 'send-client' }
    | { kind: 'none'; reason: string };

/**
 * Cosa succede trascinando un task da una colonna all'altra. Verso «Fatti» non si trascina (si approva con il pulsante);
 * tornare indietro da un'approvazione lo può fare solo chi approva.
 */
export function dropPlan(from: ColumnId, to: ColumnId, opts: { canApprove: boolean }): DropPlan {
    if (from === to) return { kind: 'none', reason: '' };
    if (to === 'done') return { kind: 'none', reason: 'Per chiudere un task usa «Approva».' };
    if (from === 'done') return { kind: 'none', reason: 'Un task approvato si riapre dal suo dettaglio.' };
    if (to === 'review') return { kind: 'ask', decision: 'send-approval' };
    if (to === 'client') return { kind: 'ask', decision: 'send-client' };
    if ((from === 'review' || from === 'client') && !opts.canApprove) return { kind: 'none', reason: 'Un task in approvazione lo rimanda indietro chi approva (con «Rifiuta»).' };
    return { kind: 'status', status: COLUMN_STATUS[to] };
}

/** Minuti → «1 h 53 min», «2 h», «45 min»: con gli spazi, che «1h53» incollato non si legge. */
export function fmtMin(min: number): string {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    if (h === 0) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

/** Quanto pesa l'attesa dal cliente: «fresh» appena mandato, «stale» da sollecitare, «long» fermo da due settimane o più. */
export type WaitTone = 'fresh' | 'stale' | 'long';
export const LONG_WAIT_DAYS = 14;

export function waitTone(days: number | null): WaitTone {
    if (days === null || days < CLIENT_WAIT_REMINDER_DAYS) return 'fresh';
    return days >= LONG_WAIT_DAYS ? 'long' : 'stale';
}

/** La riga dell'attesa sulla card: «In attesa del cliente da ieri», «Fermo dal cliente da 48 giorni · da sollecitare». */
export function waitLabel(days: number | null): string {
    if (days === null) return 'In attesa del cliente';
    if (days === 0) return 'Mandato al cliente oggi';
    if (days === 1) return 'In attesa del cliente da ieri';
    const base = `${waitTone(days) === 'fresh' ? 'In attesa del cliente' : 'Fermo dal cliente'} da ${days} giorni`;
    return waitTone(days) === 'fresh' ? base : `${base} · da sollecitare`;
}
