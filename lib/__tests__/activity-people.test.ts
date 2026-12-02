import { describe, expect, it } from 'vitest';
import { activityHours, activityPeople, isActivityOf, isAllDay, peopleFields } from '@/lib/activity-people';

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
