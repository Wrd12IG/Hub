/**
 * lib/oggi.ts
 *
 * «Oggi»: la lista personale dello staff nella nuova interfaccia. Scadute, di oggi, entro sette giorni, fermi dal cliente;
 * per una persona o per tutta la squadra. Pura: la pagina porta i task, qui si decide cosa va dove e la frase in testa.
 */
import type { CalendarActivity, Task } from './data';
import { agendaBetween, type AgendaItem } from './agenda';
import { isAssignedTo, taskPeople } from './task-people';
import { isAllDay } from './activity-people';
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

/** La frase in testa in due righe: la prima dice cosa urge, la seconda (grigia) cosa può aspettare. */
export function oggiHeadlineParts(g: OggiGroups, whose: 'mine' | 'team'): { main: string; rest: string | null } {
    const full = oggiHeadline(g, whose);
    const i = full.indexOf(' Il resto');
    return i > 0 ? { main: full.slice(0, i), rest: full.slice(i + 1) } : { main: full, rest: null };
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

/* ─── La giornata: attività e task di oggi in una sola lista ordinata ─── */

export type DayBlockId = 'done' | 'now' | 'approve' | 'waiting' | 'later';
export interface DayBlock {
    id: DayBlockId;
    /** «09:00», «Adesso», «Da approvare», «17:30». */
    label: string;
    activities: AgendaItem[];
    tasks: Task[];
}

export interface Giornata {
    blocks: DayBlock[];
    /** Minuti già lavorati oggi (timer dei task di oggi), minuti ancora previsti, minuti di attività. */
    minutes: { done: number; planned: number; activities: number };
    count: number;
}

const hm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * La giornata di una persona: attività già passate, i task di oggi (quelli «da fare» e «in lavorazione»), i task che
 * aspettano la sua approvazione (quelli che ha assegnato lei, in approvazione), le attività ancora da venire.
 * Con `userId` null (tutta la squadra) le approvazioni sono tutte quelle aperte.
 */
/** L'etichetta di un blocco di attività: l'ora d'inizio, o «Tutto il giorno». */
const blockLabel = (a: AgendaItem) => (isAllDay(a.startIso, a.endIso) ? 'Tutto il giorno' : hm(a.startIso));

/** La giornata di lavoro, in minuti: quanto «pesa» un'attività di un giorno intero. */
export const WORKDAY_MIN = 8 * 60;

export function buildGiornata(tasks: Task[], activities: CalendarActivity[], userId: string | null, now: Date, opts: { canApprove: boolean; todayTasks: Task[] }): Giornata {
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart.getTime() + 86_400_000 - 1);
    // Con una persona scelta: solo le attività in cui è dentro (i calendari condivisi stanno nel Calendario)
    const agenda = agendaBetween(activities, dayStart, dayEnd, userId, { includeShared: false });
    const nowMs = now.getTime();
    const past = agenda.filter((a) => new Date(a.endIso).getTime() <= nowMs);
    const future = agenda.filter((a) => new Date(a.endIso).getTime() > nowMs);

    const working = opts.todayTasks.filter((t) => t.status === 'Da Fare' || t.status === 'In Lavorazione');
    const approve = opts.canApprove
        ? tasks.filter((t) => !isClosedTask(t) && t.status === 'In Approvazione' && (userId ? t.createdBy === userId : true)).sort(byDueThenPriority)
        : [];
    // I task di oggi già mandati in approvazione (li approva qualcun altro): si vedono, così il conto in testa torna
    const approveIds = new Set(approve.map((t) => t.id));
    const waiting = opts.todayTasks.filter((t) => (t.status === 'In Approvazione' || t.status === 'In Approvazione Cliente') && !approveIds.has(t.id));

    const blocks: DayBlock[] = [];
    if (past.length) blocks.push({ id: 'done', label: blockLabel(past[0]), activities: past, tasks: [] });
    blocks.push({ id: 'now', label: 'Adesso', activities: [], tasks: working });
    if (approve.length) blocks.push({ id: 'approve', label: 'Da approvare', activities: [], tasks: approve });
    if (waiting.length) blocks.push({ id: 'waiting', label: 'In approvazione', activities: [], tasks: waiting });
    if (future.length) blocks.push({ id: 'later', label: blockLabel(future[0]), activities: future, tasks: [] });

    let done = 0, planned = 0;
    for (const t of opts.todayTasks) {
        const spent = Math.round((t.timeSpent || 0) / 60); const est = t.estimatedDuration || 0;
        done += spent; planned += Math.max(0, est - spent);
    }
    // Le attività contano per la parte che cade oggi; una «tutto il giorno» (o che copre l'intera giornata) vale la
    // giornata di lavoro, non 24 ore
    const actMin = agenda.reduce((acc, a) => {
        if (isAllDay(a.startIso, a.endIso)) return acc + WORKDAY_MIN;
        const s = Math.max(new Date(a.startIso).getTime(), dayStart.getTime());
        const e = Math.min(new Date(a.endIso).getTime(), dayEnd.getTime() + 1);
        return acc + Math.min(WORKDAY_MIN, Math.max(0, (e - s) / 60000));
    }, 0);
    return { blocks, minutes: { done, planned, activities: Math.round(actMin) }, count: agenda.length + working.length + approve.length + waiting.length };
}

/** Scadenze rapide per «Sposta»: domani, lunedì prossimo, fra una settimana (a mezzanotte locale, come il modulo). */
export function quickDueOptions(now: Date): { label: string; iso: string }[] {
    const at = (days: number) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days); return d.toISOString(); };
    const dow = now.getDay(); // 0 = domenica
    const toMonday = ((8 - dow) % 7) || 7;
    const out = [{ label: 'Domani', iso: at(1) }];
    if (toMonday !== 1) out.push({ label: 'Lunedì', iso: at(toMonday) });
    out.push({ label: 'Fra una settimana', iso: at(7) });
    return out;
}

/* ─── Oggi, versione 2 (mockup del 4 dicembre): titolo, linea della giornata, «Da chiudere», prossimi giorni ─── */

/** Il titolo di Oggi in pezzi: `red` va colorato; `line2` dice cosa c'è in calendario; `sub` chi ci fa aspettare. */
export interface OggiTitle { before: string; red: string | null; after: string; line2: string | null; sub: string | null }

/** Il nome breve di un cliente per una frase: quello prima di « - » («Edilproposte CESATE - CERCO…» → «Edilproposte CESATE»). */
export function shortClientName(name: string | undefined | null): string {
    const n = (name ?? '').trim();
    const i = n.indexOf(' - ');
    return i > 0 ? n.slice(0, i).trim() : n;
}

export function oggiTitle(
    g: OggiGroups, agenda: AgendaItem[], whose: 'mine' | 'team',
    opts: { clientName: (id: string) => string | undefined; waitingDays: (t: Task) => number | null },
): OggiTitle {
    const n = g.overdue.length, m = g.today.length;
    const subject = whose === 'mine' ? 'Hai' : 'La squadra ha';
    let before: string, red: string | null = null, after: string;
    if (n && m) { before = `${subject} `; red = `${n} ${n === 1 ? 'task scaduto' : 'task scaduti'}`; after = ` e ${m === 1 ? 'uno' : m} da chiudere oggi.`; }
    else if (n) { before = `${subject} `; red = `${n} ${n === 1 ? 'task scaduto' : 'task scaduti'}`; after = '.'; }
    else if (m) { before = `${subject} ${m === 1 ? 'un task' : `${m} task`} da chiudere oggi.`; after = ''; }
    else { before = whose === 'mine' ? 'Niente in scadenza oggi.' : 'Nessuna scadenza per la squadra oggi.'; after = ''; }

    let line2: string | null = null;
    if (agenda.length === 1) {
        const a = agenda[0];
        const client = a.clientIds.map(opts.clientName).find(Boolean);
        const when = isAllDay(a.startIso, a.endIso) ? 'tutto il giorno' : `alle ${hm(a.startIso)}`;
        line2 = `In calendario: ${a.title}${client ? ` con ${shortClientName(client)}` : ''}, ${when}.`;
    } else if (agenda.length > 1) {
        line2 = `In calendario oggi ${agenda.length} attività.`;
    } else {
        const rest = g.week.length + g.later;
        line2 = rest ? `Il resto (${rest}) può aspettare.` : null;
    }

    let sub: string | null = null;
    const oldest = g.waitingClient[0];
    if (oldest) {
        const d = opts.waitingDays(oldest);
        const client = shortClientName(opts.clientName(oldest.clientId));
        if (d !== null && client) sub = `${client} non risponde da ${d} ${d === 1 ? 'giorno' : 'giorni'}.`;
    }
    return { before, red, after, line2, sub };
}

/** Un pezzo della linea della giornata: dove sta (in % della finestra) e cos'è. */
export interface TimelineSlot { item: AgendaItem; left: number; width: number }
export interface Timeline { startH: number; endH: number; bands: AgendaItem[]; lanes: TimelineSlot[][]; nowPct: number | null }

/**
 * La giornata come linea oraria (8–19, allargata se un'attività esce dalla finestra). Le attività di tutto il giorno
 * sono fasce piene; le altre si dispongono su corsie in modo da non sovrapporsi.
 */
export function buildTimeline(agenda: AgendaItem[], now: Date): Timeline {
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const hourOf = (iso: string) => Math.max(0, Math.min(24, (new Date(iso).getTime() - day0) / 3_600_000));
    const bands = agenda.filter((a) => isAllDay(a.startIso, a.endIso));
    const timed = agenda.filter((a) => !isAllDay(a.startIso, a.endIso)).sort((a, b) => a.startIso.localeCompare(b.startIso));
    let startH = 8, endH = 19;
    for (const a of timed) { startH = Math.min(startH, Math.floor(hourOf(a.startIso))); endH = Math.max(endH, Math.ceil(hourOf(a.endIso))); }
    endH = Math.max(endH, startH + 1);
    const span = endH - startH;
    const pct = (h: number) => ((Math.max(startH, Math.min(endH, h)) - startH) / span) * 100;
    const lanes: TimelineSlot[][] = [];
    const laneEnd: number[] = [];
    for (const a of timed) {
        const s = hourOf(a.startIso), e = Math.max(hourOf(a.endIso), s + 0.25);
        let i = laneEnd.findIndex((end) => end <= s);
        if (i < 0) { i = lanes.length; lanes.push([]); laneEnd.push(0); }
        lanes[i].push({ item: a, left: pct(s), width: Math.max(pct(e) - pct(s), 3) });
        laneEnd[i] = e;
    }
    const nh = (now.getTime() - day0) / 3_600_000;
    return { startH, endH, bands, lanes, nowPct: nh >= startH && nh <= endH ? pct(nh) : null };
}

/** I task dei prossimi giorni raggruppati per giorno, con i minuti previsti di ciascun giorno. */
export function weekByDay(tasks: Task[]): { day: string; tasks: Task[]; minutes: number }[] {
    const out: { day: string; tasks: Task[]; minutes: number }[] = [];
    for (const t of tasks) {
        const d = dueDay(t.dueDate) ?? '';
        let g = out.find((x) => x.day === d);
        if (!g) { g = { day: d, tasks: [], minutes: 0 }; out.push(g); }
        g.tasks.push(t);
        g.minutes += Math.max(0, (t.estimatedDuration || 0) - Math.round((t.timeSpent || 0) / 60));
    }
    return out;
}

/** Come sta un task che hai dato a qualcun altro: ancora da iniziare, ci sta lavorando, segnato come fatto, approvato. */
export type HandedState = 'assegnato' | 'in-lavorazione' | 'segnato-fatto' | 'approvato';

export const HANDED_LABEL: Record<HandedState, string> = {
    assegnato: 'Assegnato, non ancora iniziato',
    'in-lavorazione': 'Ci sta lavorando',
    'segnato-fatto': 'Segnato come fatto',
    approvato: 'Approvato',
};

export function handedState(t: Pick<Task, 'status'>): HandedState {
    if (t.status === 'In Lavorazione') return 'in-lavorazione';
    if (t.status === 'In Approvazione' || t.status === 'In Approvazione Cliente') return 'segnato-fatto';
    if (t.status === 'Approvato') return 'approvato';
    return 'assegnato';
}

/**
 * I task che hai creato e dato ad altri: quelli aperti (prima i segnati come fatti, poi per scadenza) e quelli
 * approvati negli ultimi tre giorni, così vedi che sono andati a buon fine. Gli annullati no.
 */
export function assignedByMe(tasks: Task[], userId: string, now: Date): Task[] {
    const recent = now.getTime() - 3 * 86_400_000;
    const rank: Record<HandedState, number> = { 'segnato-fatto': 0, assegnato: 1, 'in-lavorazione': 1, approvato: 2 };
    return tasks
        .filter((t) => {
            if (t.createdBy !== userId || t.status === 'Annullato') return false;
            const people = taskPeople(t);
            if (people.length === 0 || people.every((p) => p === userId)) return false;
            if (t.status === 'Approvato') {
                const at = Date.parse(t.statusChangedAt ?? t.updatedAt ?? '');
                return Number.isFinite(at) && at >= recent;
            }
            return true;
        })
        .sort((a, b) => rank[handedState(a)] - rank[handedState(b)] || byDueThenPriority(a, b));
}
