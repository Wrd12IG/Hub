/**
 * lib/calendario.ts
 *
 * Il Calendario della nuova interfaccia (app/(app)/calendario): task per scadenza, attività, assenze e uscite dei
 * contenuti, messi per giorno. Logica pura: griglia del mese, settimana, agenda, filtri e titolo. Niente React.
 */
import type { Absence, CalendarActivity, Task } from './data';
import { dueDay, localDay } from './cruscotto';
import { activityPeople, isActivityOf, isAllDay } from './activity-people';
import { isAssignedTo } from './task-people';

export type ViewMode = 'month' | 'week' | 'agenda';
export type ItemKind = 'task' | 'activity' | 'absence' | 'publication';

export interface Filters {
    /** null = tutta la squadra. */
    userId: string | null;
    clientId: string | null;
    /** 'all' | 'personale' | id di un calendario condiviso. */
    calendarId: string;
    show: Record<ItemKind, boolean>;
    /** Le attività con calendario condiviso le vedono tutti anche filtrando per persona. */
    sharedVisibleToAll?: boolean;
}

export const DEFAULT_SHOW: Record<ItemKind, boolean> = { task: true, activity: true, absence: true, publication: false };

export interface DayItem {
    id: string;
    kind: ItemKind;
    day: string;            // yyyy-MM-dd
    title: string;
    /** Orario «09:00–10:30», oppure null (scadenze e tutto il giorno). */
    when: string | null;
    /** Minuti dalla mezzanotte, per l'ordine nel giorno. Scadenze: 24h (in fondo), tutto il giorno: -1 (in testa). */
    minute: number;
    clientId: string | null;
    userIds: string[];
    color: string | null;
    calendarId: string | null;
    late?: boolean;
    status?: string;
    /** Il primo/ultimo giorno di un'attività o assenza che dura più giorni. */
    isStart: boolean;
    isEnd: boolean;
    source: Task | CalendarActivity | Absence;
}

const ABSENCE_COLOR: Record<Absence['type'], string> = { Ferie: '#2E63E8', Malattia: '#C4442A', Permesso: '#FFD21F', Altro: '#5A5850' };
const CLOSED = ['Approvato', 'Annullato'];

const pad = (n: number) => String(n).padStart(2, '0');
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toDate = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };

/** Tutti i giorni (yyyy-MM-dd) tra due date, estremi compresi. */
export function daysBetween(fromDay: string, toDay: string): string[] {
    const out: string[] = [];
    const d = toDate(fromDay); const end = toDate(toDay);
    for (let i = 0; i < 400 && d <= end; i++) { out.push(localDay(d)); d.setDate(d.getDate() + 1); }
    return out;
}

/** La griglia del mese: 6 settimane da lunedì, con i giorni fuori mese ai bordi. */
export function monthGrid(year: number, month0: number): { day: string; inMonth: boolean }[][] {
    const first = new Date(year, month0, 1);
    const offset = (first.getDay() + 6) % 7; // lunedì = 0
    const start = new Date(year, month0, 1 - offset);
    const weeks: { day: string; inMonth: boolean }[][] = [];
    const d = new Date(start);
    for (let w = 0; w < 6; w++) {
        const week: { day: string; inMonth: boolean }[] = [];
        for (let i = 0; i < 7; i++) { week.push({ day: localDay(d), inMonth: d.getMonth() === month0 }); d.setDate(d.getDate() + 1); }
        weeks.push(week);
        // Se la sesta settimana è tutta del mese dopo, non serve
        if (w === 4 && d.getMonth() !== month0) break;
    }
    return weeks;
}

/** I sette giorni della settimana (da lunedì) che contiene questo giorno. */
export function weekDays(anchor: Date): string[] {
    const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return localDay(x); });
}

/** Tutte le voci del calendario, per giorno, già filtrate. */
export function buildItems(
    data: { tasks: Task[]; activities: CalendarActivity[]; absences: Absence[] },
    f: Filters, now: Date,
): Map<string, DayItem[]> {
    const map = new Map<string, DayItem[]>();
    const push = (it: DayItem) => { const list = map.get(it.day); if (list) list.push(it); else map.set(it.day, [it]); };
    const today = localDay(now);

    if (f.show.task || f.show.publication) {
        for (const t of data.tasks) {
            if (CLOSED.includes(t.status)) continue;
            if (f.userId && !isAssignedTo(t, f.userId)) continue;
            if (f.clientId && t.clientId !== f.clientId) continue;
            if (f.calendarId !== 'all') continue; // i task non stanno nei calendari condivisi
            const base = { clientId: t.clientId || null, userIds: [t.assignedUserId, ...(t.assignedUserIds ?? [])].filter(Boolean) as string[], calendarId: null, status: t.status, isStart: true, isEnd: true, source: t };
            const due = dueDay(t.dueDate);
            if (f.show.task && due) push({ ...base, id: `task:${t.id}`, kind: 'task', day: due, title: t.title, when: null, minute: 24 * 60, color: null, late: due < today });
            if (f.show.publication && t.publicationDate) push({ ...base, id: `pub:${t.id}`, kind: 'publication', day: t.publicationDate.slice(0, 10), title: t.title, when: null, minute: 24 * 60 + 1, color: '#2E63E8' });
        }
    }

    if (f.show.activity) {
        for (const a of data.activities) {
            const s = a.startTime || a.start; const e = a.endTime || a.end || s;
            if (!s) continue;
            const shared = !!a.calendarId;
            if (f.userId && !isActivityOf(a, f.userId) && !(shared && f.sharedVisibleToAll)) continue;
            if (f.clientId && !(a.clientIds || (a.clientId ? [a.clientId] : [])).includes(f.clientId)) continue;
            if (f.calendarId === 'personale' && shared) continue;
            if (f.calendarId !== 'all' && f.calendarId !== 'personale' && a.calendarId !== f.calendarId) continue;
            const sd = new Date(s); const ed = new Date(e!);
            if (isNaN(sd.getTime())) continue;
            const allDay = isAllDay(s, e ?? undefined);
            const days = daysBetween(localDay(sd), localDay(isNaN(ed.getTime()) ? sd : ed));
            // Un'attività che finisce a mezzanotte non occupa il giorno dopo
            if (days.length > 1 && !isNaN(ed.getTime()) && ed.getHours() === 0 && ed.getMinutes() === 0) days.pop();
            days.forEach((day, i) => push({
                id: `act:${a.id}:${day}`, kind: 'activity', day, title: a.title,
                when: allDay ? null : (days.length === 1 ? `${hm(sd)}–${hm(ed)}` : i === 0 ? `dalle ${hm(sd)}` : i === days.length - 1 ? `fino alle ${hm(ed)}` : null),
                minute: allDay || i > 0 ? -1 : sd.getHours() * 60 + sd.getMinutes(),
                clientId: (a.clientIds && a.clientIds[0]) || a.clientId || null, userIds: activityPeople(a), color: a.color || null, calendarId: a.calendarId || null,
                isStart: i === 0, isEnd: i === days.length - 1, source: a,
            }));
        }
    }

    if (f.show.absence && f.calendarId === 'all') {
        for (const ab of data.absences) {
            if (ab.status === 'Rifiutato') continue;
            if (f.userId && ab.userId !== f.userId) continue;
            if (f.clientId) continue;
            const days = daysBetween(ab.startDate.slice(0, 10), (ab.endDate || ab.startDate).slice(0, 10));
            days.forEach((day, i) => push({
                id: `abs:${ab.id}:${day}`, kind: 'absence', day, title: `${ab.type}${ab.status === 'In Attesa' ? ' (da approvare)' : ''}`, when: null, minute: -2,
                clientId: null, userIds: [ab.userId], color: ABSENCE_COLOR[ab.type] ?? '#5A5850', calendarId: null, status: ab.status,
                isStart: i === 0, isEnd: i === days.length - 1, source: ab,
            }));
        }
    }

    map.forEach((list) => list.sort((a, b) => a.minute - b.minute || a.title.localeCompare(b.title, 'it')));
    return map;
}

/** Il titolo in testa: cosa c'è nel periodo visibile. */
export function calendarioHeadline(items: Map<string, DayItem[]>, days: string[], now: Date, whose: 'mine' | 'team'): string {
    let tasks = 0, late = 0, acts = 0, abs = 0;
    const seen = new Set<string>();
    const today = localDay(now);
    for (const d of days) for (const it of items.get(d) ?? []) {
        if (it.kind === 'task') { tasks++; if (it.day < today) late++; }
        else if (it.kind === 'activity' && !seen.has(`a${(it.source as CalendarActivity).id}`)) { seen.add(`a${(it.source as CalendarActivity).id}`); acts++; }
        else if (it.kind === 'absence' && !seen.has(`b${(it.source as Absence).id}`)) { seen.add(`b${(it.source as Absence).id}`); abs++; }
    }
    const parts: string[] = [];
    if (tasks) parts.push(`${tasks} scadenz${tasks === 1 ? 'a' : 'e'}${late ? ` (${late} già passat${late === 1 ? 'a' : 'e'})` : ''}`);
    if (acts) parts.push(`${acts} attività`);
    if (abs) parts.push(`${abs} assenz${abs === 1 ? 'a' : 'e'}`);
    if (!parts.length) return whose === 'mine' ? 'Niente in programma per te in questo periodo.' : 'Niente in programma in questo periodo.';
    return `${whose === 'mine' ? 'Per te: ' : 'Squadra: '}${parts.join(', ')}.`;
}

/** Etichetta del mese («dicembre 2026») e dei giorni, in italiano. */
export function monthLabel(year: number, month0: number): string {
    const s = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(new Date(year, month0, 1));
    return s.charAt(0).toUpperCase() + s.slice(1);
}
export function dayLabel(day: string, opts: { weekday?: boolean } = {}): string {
    const d = toDate(day);
    const s = new Intl.DateTimeFormat('it-IT', { weekday: opts.weekday === false ? undefined : 'long', day: 'numeric', month: 'long' }).format(d);
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Le ore già impegnate da una persona in un giorno: task in scadenza quel giorno (durata prevista) + attività del
 * giorno. Serve al modulo attività per dire «Giada: 3,5 h quel giorno» senza un pannello intero.
 */
export function dayLoadHours(tasks: Task[], activities: CalendarActivity[], userId: string, day: string, excludeActivityId?: string): number {
    let h = 0;
    for (const t of tasks) {
        if (CLOSED.includes(t.status) || !isAssignedTo(t, userId)) continue;
        if (dueDay(t.dueDate) === day) h += (t.estimatedDuration || 0) / 60;
    }
    for (const a of activities) {
        if (a.id === excludeActivityId || !isActivityOf(a, userId)) continue;
        const s = a.startTime || a.start; const e = a.endTime || a.end;
        if (!s || !e) continue;
        const sd = new Date(s); const ed = new Date(e);
        if (isNaN(sd.getTime()) || isNaN(ed.getTime()) || localDay(sd) !== day) continue;
        h += Math.max(0, (ed.getTime() - sd.getTime()) / 3600000);
    }
    return h;
}
