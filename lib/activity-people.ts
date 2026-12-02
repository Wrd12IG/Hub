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
