/**
 * lib/agenda.ts
 *
 * Le attività del calendario (riunioni, appuntamenti, giornate dal cliente) nella nuova interfaccia: cosa c'è in agenda
 * oggi o nei prossimi giorni, per una persona o per tutti. Pura: la pagina porta le attività dal contesto.
 */
import type { CalendarActivity } from './data';
import { localDay } from './cruscotto';
import { activityPeople, isActivityOf, isAllDay } from './activity-people';

export interface AgendaItem {
    id: string;
    title: string;
    /** «09:30–10:30», «tutto il giorno» */
    when: string;
    startIso: string;
    /** Fine (se manca, un'ora dopo l'inizio). */
    endIso: string;
    /** La risorsa prenotata (es. la macchina), se c'è. */
    resource: string | null;
    day: string;
    color: string | null;
    userId: string | null;
    /** Tutte le persone (la principale per prima). */
    userIds: string[];
    clientIds: string[];
    notes: string | null;
    /** Calendario condiviso a cui appartiene, o null se personale. */
    calendarId: string | null;
}

const startOf = (a: CalendarActivity): string | undefined => a.startTime ?? a.start;
const endOf = (a: CalendarActivity): string | undefined => a.endTime ?? a.end;

const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export interface AgendaOptions {
    /** Con una persona scelta: aggiungere anche le attività dei calendari condivisi in cui non è coinvolta? (default sì) */
    includeShared?: boolean;
}

/** Le attività tra `from` (compreso) e `to` (escluso), in ordine di inizio. `userId` null = tutti; con una persona,
 * le sue più quelle dei calendari condivisi (che riguardano tutti), salvo `includeShared: false`. */
export function agendaBetween(activities: CalendarActivity[], from: Date, to: Date, userId: string | null, opts: AgendaOptions = {}): AgendaItem[] {
    const includeShared = opts.includeShared !== false;
    const out: AgendaItem[] = [];
    for (const a of activities) {
        const s = startOf(a);
        if (!s) continue;
        const start = new Date(s);
        if (Number.isNaN(start.getTime()) || start < from || start >= to) continue;
        if (userId && !isActivityOf(a, userId) && !(includeShared && a.calendarId)) continue;
        const e = endOf(a);
        const end = e ? new Date(e) : null;
        const allDay = isAllDay(s, e ?? undefined);
        const when = allDay ? 'tutto il giorno' : end && !Number.isNaN(end.getTime()) && localDay(end) === localDay(start) ? `${hm(start)}–${hm(end)}` : hm(start);
        out.push({
            id: a.id, title: a.title || 'Attività', when, startIso: start.toISOString(), endIso: (end && !Number.isNaN(end.getTime()) ? end : new Date(start.getTime() + 3_600_000)).toISOString(), resource: a.resource ?? null, day: localDay(start), color: a.color ?? null, userId: a.userId ?? null, userIds: activityPeople(a),
            clientIds: Array.isArray(a.clientIds) && a.clientIds.length ? a.clientIds : a.clientId ? [a.clientId] : [], notes: a.notes ?? null,
            calendarId: a.calendarId ?? null,
        });
    }
    return out.sort((x, y) => x.startIso.localeCompare(y.startIso));
}

/** Oggi, dalla mezzanotte locale alla prossima. */
export function agendaToday(activities: CalendarActivity[], now: Date, userId: string | null, opts: AgendaOptions = {}): AgendaItem[] {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = new Date(from.getTime() + 86_400_000);
    return agendaBetween(activities, from, to, userId, opts);
}

/** I prossimi `days` giorni a partire da domani. */
export function agendaNext(activities: CalendarActivity[], now: Date, days: number, userId: string | null, opts: AgendaOptions = {}): AgendaItem[] {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const to = new Date(from.getTime() + days * 86_400_000);
    return agendaBetween(activities, from, to, userId, opts);
}
