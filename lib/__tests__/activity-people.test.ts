import { describe, expect, it } from 'vitest';
import { activityHours, activityPeople, isActivityOf, isAllDay, peopleFields, resourceConflicts } from '@/lib/activity-people';

describe('activityPeople', () => {
    it('principale per prima, senza doppioni; funziona anche con le attività vecchie (solo userId)', () => {
        expect(activityPeople({ userId: 'a', userIds: ['b', 'a', 'c'] })).toEqual(['a', 'b', 'c']);
        expect(activityPeople({ userId: 'a' })).toEqual(['a']);
        expect(activityPeople({})).toEqual([]);
        expect(isActivityOf({ userId: 'a', userIds: ['b'] }, 'b')).toBe(true);
        expect(isActivityOf({ userId: 'a' }, 'b')).toBe(false);
    });
});

describe('peopleFields', () => {
    it('la prima scelta è la principale', () => {
        expect(peopleFields(['b', 'a', 'b'])).toEqual({ userId: 'b', userIds: ['b', 'a'] });
        expect(peopleFields([])).toEqual({ userId: '', userIds: [] });
    });
});

describe('activityHours', () => {
    it('ore tra inizio e fine, 0 se incoerenti', () => {
        expect(activityHours({ startTime: '2026-12-02T08:00:00Z', endTime: '2026-12-02T10:30:00Z' })).toBe(2.5);
        expect(activityHours({ start: '2026-12-02T08:00:00Z', end: '2026-12-02T07:00:00Z' })).toBe(0);
    });
});

describe('isAllDay', () => {
    it('mezzanotte → 23:59 o → mezzanotte del giorno dopo', () => {
        const d = (h: number, m = 0, day = 2) => new Date(2026, 11, day, h, m).toISOString();
        expect(isAllDay(d(0), d(23, 59))).toBe(true);
        expect(isAllDay(d(0), d(0, 0, 3))).toBe(true);
        expect(isAllDay(d(9), d(10))).toBe(false);
        expect(isAllDay(d(0), d(10))).toBe(false);
    });
});

describe('resourceConflicts', () => {
    const acts = [
        { id: 'a', title: 'Rovi', calendarId: 'shoot', resource: 'Renault R5', startTime: '2026-12-03T08:00:00Z', endTime: '2026-12-03T10:00:00Z', userId: 'u1' },
        { id: 'b', title: 'Dalma', calendarId: 'shoot', resource: 'Toyota Aygo', startTime: '2026-12-03T08:00:00Z', endTime: '2026-12-03T10:00:00Z', userId: 'u2' },
        { id: 'c', title: 'Altro cal', calendarId: 'fiere', resource: 'Renault R5', startTime: '2026-12-03T08:00:00Z', endTime: '2026-12-03T10:00:00Z', userId: 'u2' },
        { id: 'd', title: 'Dopo', calendarId: 'shoot', resource: 'Renault R5', startTime: '2026-12-03T10:00:00Z', endTime: '2026-12-03T11:00:00Z', userId: 'u3' },
    ];
    it('stessa risorsa, stesso calendario, orari che si toccano davvero', () => {
        const c = resourceConflicts(acts, { calendarId: 'shoot', resource: 'Renault R5', start: '2026-12-03T09:00:00Z', end: '2026-12-03T09:30:00Z' });
        expect(c.map((x) => x.id)).toEqual(['a']);
        expect(resourceConflicts(acts, { calendarId: 'shoot', resource: 'Renault R5', start: '2026-12-03T09:00:00Z', end: '2026-12-03T09:30:00Z', excludeId: 'a' })).toEqual([]);
        // finisce quando l'altra comincia: niente conflitto
        expect(resourceConflicts(acts, { calendarId: 'shoot', resource: 'Renault R5', start: '2026-12-03T11:00:00Z', end: '2026-12-03T12:00:00Z' })).toEqual([]);
        expect(resourceConflicts(acts, { calendarId: 'shoot', resource: '', start: '2026-12-03T09:00:00Z', end: '2026-12-03T09:30:00Z' })).toEqual([]);
    });
});
