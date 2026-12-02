/**
 * lib/activity-people.ts
 *
 * Chi fa un'attività di calendario. `userId` resta la persona principale (report, costi e pagine vecchie guardano lei),
 * `userIds` sono tutte le persone: uno shooting lo fanno in due o tre. Ogni «è mia?» passa da qui.
 */
import type { CalendarActivity } from './data';

/** Tutte le persone dell'attività, la principale per prima, senza doppioni. */
export function activityPeople(a: Pick<CalendarActivity, 'userId' | 'userIds'>): string[] {
    const out: string[] = [];
    if (a.userId) out.push(a.userId);
    for (const id of a.userIds ?? []) if (id && !out.includes(id)) out.push(id);
    return out;
}

/** L'attività è di questa persona? */
export function isActivityOf(a: Pick<CalendarActivity, 'userId' | 'userIds'>, userId: string): boolean {
    return activityPeople(a).includes(userId);
}

/** Dal modulo: la lista scelta diventa userIds, la prima è userId. */
export function peopleFields(userIds: string[]): Pick<CalendarActivity, 'userId' | 'userIds'> {
    const ids = userIds.filter((id, i) => id && userIds.indexOf(id) === i);
    return { userId: ids[0] ?? '', userIds: ids };
}

/** Ore dell'attività per persona (per carichi e anteprime): un'attività in due vale le sue ore per ciascuno. */
export function activityHours(a: Pick<CalendarActivity, 'startTime' | 'endTime' | 'start' | 'end'>): number {
    const s = new Date(a.startTime || a.start || ''); const e = new Date(a.endTime || a.end || '');
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e <= s) return 0;
    return (e.getTime() - s.getTime()) / 3600000;
}

/** «Tutto il giorno»: parte a mezzanotte e finisce alle 23:59 (come la salva il modulo) o a mezzanotte di un giorno dopo. */
export function isAllDay(startIso?: string, endIso?: string): boolean {
    if (!startIso) return false;
    const s = new Date(startIso); if (isNaN(s.getTime()) || s.getHours() !== 0 || s.getMinutes() !== 0) return false;
    if (!endIso) return true;
    const e = new Date(endIso); if (isNaN(e.getTime())) return true;
    if (e.getHours() === 23 && e.getMinutes() >= 59) return true;
    return e.getHours() === 0 && e.getMinutes() === 0 && e.getTime() - s.getTime() >= 86_400_000;
}

export interface ResourceConflict { id: string; title: string; start: string; end: string; userIds: string[] }

/**
 * Le altre attività dello stesso calendario che prenotano la stessa risorsa in un orario che si sovrappone.
 * Serve al modulo per dire «la Renault R5 è già presa: Shooting Rovi, 09:00–11:00 (Giada)».
 */
export function resourceConflicts(
    activities: Pick<CalendarActivity, 'id' | 'title' | 'calendarId' | 'resource' | 'startTime' | 'endTime' | 'start' | 'end' | 'userId' | 'userIds'>[],
    q: { calendarId: string; resource: string; start: string | Date; end: string | Date; excludeId?: string },
): ResourceConflict[] {
    const s = new Date(q.start).getTime(); const e = new Date(q.end).getTime();
    if (!q.resource || isNaN(s) || isNaN(e)) return [];
    const out: ResourceConflict[] = [];
    for (const a of activities) {
        if (a.id === q.excludeId || a.calendarId !== q.calendarId || (a.resource || '') !== q.resource) continue;
        const as = new Date(a.startTime || a.start || '').getTime(); const ae = new Date(a.endTime || a.end || '').getTime();
        if (isNaN(as) || isNaN(ae)) continue;
        if (as < e && ae > s) out.push({ id: a.id, title: a.title, start: new Date(as).toISOString(), end: new Date(ae).toISOString(), userIds: activityPeople(a) });
    }
    return out.sort((x, y) => x.start.localeCompare(y.start));
}
