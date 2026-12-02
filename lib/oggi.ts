/**
 * lib/oggi.ts
 *
 * «Oggi»: la lista personale dello staff nella nuova interfaccia. Scadute, di oggi, entro sette giorni, fermi dal cliente;
 * per una persona o per tutta la squadra. Pura: la pagina porta i task, qui si decide cosa va dove e la frase in testa.
 */
import type { Task } from './data';
import { isAssignedTo } from './task-people';
import { isClosedTask, isWaitingOnClient, CLIENT_WAIT_REMINDER_DAYS } from './task-model';
import { taskSince } from './staff-todo';
import { dueDay, localDay } from './cruscotto';

export interface OggiGroups {
    overdue: Task[];
    today: Task[];
    /** Da domani a sette giorni. */
    week: Task[];
    /** In attesa del cliente da più di CLIENT_WAIT_REMINDER_DAYS giorni, i più vecchi prima. */
    waitingClient: Task[];
    /** Aperti ma più in là o senza data: solo il numero, per dire «il resto può aspettare». */
    later: number;
}

const PRIORITY_RANK: Record<string, number> = { Critica: 0, Alta: 1, Media: 2, Bassa: 3 };

/** Prima per data, poi per priorità, poi per titolo: chi legge trova la cosa più urgente in cima a ogni gruppo. */
export function byDueThenPriority(a: Task, b: Task): number {
    const da = dueDay(a.dueDate) ?? '9999', db = dueDay(b.dueDate) ?? '9999';
    if (da !== db) return da.localeCompare(db);
    const ta = a.dueDate ?? '', tb = b.dueDate ?? '';
    if (ta !== tb) return ta.localeCompare(tb);
    const pa = PRIORITY_RANK[a.priority] ?? 9, pb = PRIORITY_RANK[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    return (a.title ?? '').localeCompare(b.title ?? '', 'it', { sensitivity: 'base' });
}

/**
 * Raggruppa i task aperti. `userId` = solo quelli assegnati a quella persona; null = tutta la squadra.
 * I task «In attesa cliente» non sono scadenze nostre: vanno nel loro gruppo, e solo se aspettano da abbastanza giorni.
 */
export function groupTasks(tasks: Task[], userId: string | null, now: Date): OggiGroups {
    const today = localDay(now);
    const weekEnd = localDay(new Date(now.getTime() + 7 * 86_400_000));
    const g: OggiGroups = { overdue: [], today: [], week: [], waitingClient: [], later: 0 };
    for (const t of tasks) {
        if (isClosedTask(t)) continue;
        if (userId && !isAssignedTo(t, userId)) continue;
        if (isWaitingOnClient(t)) {
            const since = taskSince(t);
            const days = since ? (now.getTime() - Date.parse(since)) / 86_400_000 : 0;
            if (days > CLIENT_WAIT_REMINDER_DAYS) g.waitingClient.push(t);
            continue;
        }
        const due = dueDay(t.dueDate);
        if (!due) { g.later++; continue; }
        if (due < today) g.overdue.push(t);
        else if (due === today) g.today.push(t);
        else if (due <= weekEnd) g.week.push(t);
        else g.later++;
    }
    g.overdue.sort(byDueThenPriority); g.today.sort(byDueThenPriority); g.week.sort(byDueThenPriority);
    g.waitingClient.sort((a, b) => String(taskSince(a)).localeCompare(String(taskSince(b))));
    return g;
}

/** La frase in testa alla pagina: cosa c'è da fare e cosa può aspettare. */
export function oggiHeadline(g: OggiGroups, whose: 'mine' | 'team'): string {
    const parts: string[] = [];
    if (g.overdue.length) parts.push(`${g.overdue.length} ${g.overdue.length === 1 ? 'scaduta' : 'scadute'}`);
    if (g.today.length) parts.push(`${g.today.length} in scadenza oggi`);
    if (g.waitingClient.length) parts.push(`${g.waitingClient.length} ${g.waitingClient.length === 1 ? 'fermo dal cliente' : 'fermi dal cliente'}`);
    const who = whose === 'mine' ? 'Per te' : 'Per la squadra';
    if (parts.length === 0) {
        return g.week.length ? `${who} niente di urgente: ${g.week.length} ${g.week.length === 1 ? 'cosa' : 'cose'} entro sette giorni.` : `${who} niente di urgente.`;
    }
    const list = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1];
    const rest = g.week.length + g.later;
    return `${who}: ${list}. ${rest ? `Il resto (${rest}) può aspettare.` : ''}`.trim();
}

/** «ieri, 18:00», «oggi», «lun 8 dic»: la scadenza come la direbbe una persona. */
export function dueLabel(dueDate: string | undefined, now: Date): string {
    if (!dueDate) return '';
    const d = new Date(dueDate);
    if (Number.isNaN(d.getTime())) return '';
    const day = localDay(d), today = localDay(now);
    const yesterday = localDay(new Date(now.getTime() - 86_400_000));
    const tomorrow = localDay(new Date(now.getTime() + 86_400_000));
    // La mezzanotte locale non è un orario: è «senza ora» (il salvataggio in UTC la rende 23:00Z del giorno prima)
    const hasTime = /T\d{2}:\d{2}/.test(dueDate) && (d.getHours() !== 0 || d.getMinutes() !== 0);
    const time = hasTime ? `, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
    if (day === today) return `oggi${time}`;
    if (day === yesterday) return `ieri${time}`;
    if (day === tomorrow) return `domani${time}`;
    const wd = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(/\./g, '');
    return `${wd}${time}`;
}

/** Giorni interi da quando il task è fermo dal cliente. */
export function waitingDays(t: Task, now: Date): number | null {
    const since = taskSince(t);
    if (!since) return null;
    const ms = now.getTime() - Date.parse(since);
    return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
}
