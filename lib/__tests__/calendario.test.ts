import { describe, expect, it } from 'vitest';
import { buildItems, calendarioHeadline, dayLoadHours, daysBetween, DEFAULT_SHOW, monthGrid, weekDays, type Filters } from '@/lib/calendario';
import type { Absence, CalendarActivity, Task } from '@/lib/data';

const now = new Date(2026, 11, 2, 12); // mer 2 dic 2026
const all: Filters = { userId: null, clientId: null, calendarId: 'all', show: DEFAULT_SHOW };
const iso = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).toISOString();

const task = (p: Partial<Task>): Task => ({ id: 't', title: 'T', status: 'Da Fare', priority: 'Media', clientId: 'c1', assignedUserId: 'u1', createdBy: 'u2', ...p } as Task);
const act = (p: Partial<CalendarActivity>): CalendarActivity => ({ id: 'a', title: 'A', userId: 'u1', ...p } as CalendarActivity);
const abs = (p: Partial<Absence>): Absence => ({ id: 'b', userId: 'u1', type: 'Ferie', startDate: '2026-12-03', endDate: '2026-12-04', status: 'Approvato', ...p });

describe('griglia', () => {
    it('dicembre 2026 parte da lun 30 nov e ha 5 settimane', () => {
        const g = monthGrid(2026, 11);
        expect(g[0][0]).toEqual({ day: '2026-11-30', inMonth: false });
        expect(g[0][2]).toEqual({ day: '2026-12-02', inMonth: true });
        expect(g).toHaveLength(5);
        expect(g[4][6].day).toBe('2027-01-03');
    });
    it('settimana da lunedì e giorni tra due date', () => {
        expect(weekDays(now)[0]).toBe('2026-11-30');
        expect(weekDays(now)[6]).toBe('2026-12-06');
        expect(daysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    });
});

describe('buildItems', () => {
    it('task per scadenza (in ritardo se passata), chiusi esclusi', () => {
        const m = buildItems({ tasks: [task({ id: '1', dueDate: iso(2026, 12, 1) }), task({ id: '2', dueDate: iso(2026, 12, 5), status: 'Approvato' })], activities: [], absences: [] }, all, now);
        expect(m.get('2026-12-01')?.[0]).toMatchObject({ kind: 'task', late: true });
        expect(m.get('2026-12-05')).toBeUndefined();
    });
    it('attività: orario, tutto il giorno, più giorni, calendario condiviso', () => {
        const m = buildItems({ tasks: [], activities: [
            act({ id: 'a1', startTime: iso(2026, 12, 2, 9), endTime: iso(2026, 12, 2, 10, 30) }),
            act({ id: 'a2', startTime: iso(2026, 12, 3, 0), endTime: iso(2026, 12, 3, 23, 59) }),
            act({ id: 'a3', startTime: iso(2026, 12, 4, 14), endTime: iso(2026, 12, 5, 12), calendarId: 'shoot', userId: 'u2', userIds: ['u2', 'u3'] }),
        ], absences: [] }, all, now);
        expect(m.get('2026-12-02')?.[0]).toMatchObject({ when: '09:00–10:30', minute: 540 });
        expect(m.get('2026-12-03')?.[0]).toMatchObject({ when: null, minute: -1 });
        expect(m.get('2026-12-04')?.[0]).toMatchObject({ when: 'dalle 14:00', isStart: true, isEnd: false, userIds: ['u2', 'u3'] });
        expect(m.get('2026-12-05')?.[0]).toMatchObject({ when: 'fino alle 12:00', isStart: false, isEnd: true });
    });
    it('filtri: persona (con condivisi visibili), cliente, calendario', () => {
        const data = { tasks: [task({ id: '1', dueDate: iso(2026, 12, 2), clientId: 'c2' })], activities: [
            act({ id: 'a1', startTime: iso(2026, 12, 2, 9), endTime: iso(2026, 12, 2, 10), userId: 'u9' }),
            act({ id: 'a3', startTime: iso(2026, 12, 2, 14), endTime: iso(2026, 12, 2, 15), calendarId: 'shoot', userId: 'u9' }),
        ], absences: [abs({})] };
        const mine = buildItems(data, { ...all, userId: 'u1', sharedVisibleToAll: true }, now);
        expect(mine.get('2026-12-02')?.map((i) => i.id)).toEqual(['act:a3:2026-12-02', 'task:1']);
        expect(mine.get('2026-12-03')?.[0].kind).toBe('absence');
        const onlyShoot = buildItems(data, { ...all, calendarId: 'shoot' }, now);
        expect([...onlyShoot.values()].flat().map((i) => i.id)).toEqual(['act:a3:2026-12-02']);
        const byClient = buildItems(data, { ...all, clientId: 'c2' }, now);
        expect([...byClient.values()].flat().map((i) => i.id)).toEqual(['task:1']);
    });
    it('ordine nel giorno: assenze, tutto il giorno, orari, poi scadenze', () => {
        const m = buildItems({ tasks: [task({ id: '1', dueDate: iso(2026, 12, 3) })], activities: [act({ id: 'a1', startTime: iso(2026, 12, 3, 11), endTime: iso(2026, 12, 3, 12) })], absences: [abs({})] }, all, now);
        expect(m.get('2026-12-03')?.map((i) => i.kind)).toEqual(['absence', 'activity', 'task']);
    });
});

describe('calendarioHeadline', () => {
    it('conta scadenze, attività (una volta) e assenze', () => {
        const m = buildItems({ tasks: [task({ id: '1', dueDate: iso(2026, 12, 1) }), task({ id: '2', dueDate: iso(2026, 12, 4) })], activities: [act({ id: 'a3', startTime: iso(2026, 12, 4, 14), endTime: iso(2026, 12, 5, 12) })], absences: [abs({})] }, all, now);
        expect(calendarioHeadline(m, daysBetween('2026-12-01', '2026-12-06'), now, 'team')).toBe('Squadra: 2 scadenze (1 già passata), 1 attività, 1 assenza.');
        expect(calendarioHeadline(new Map(), ['2026-12-01'], now, 'mine')).toBe('Niente in programma per te in questo periodo.');
    });
});

describe('dayLoadHours', () => {
    it('somma task in scadenza e attività del giorno della persona, escludendo l\'attività in modifica', () => {
        const tasks = [task({ id: '1', dueDate: iso(2026, 12, 2), estimatedDuration: 90 }), task({ id: '2', dueDate: iso(2026, 12, 2), estimatedDuration: 60, assignedUserId: 'u9' }), task({ id: '3', dueDate: iso(2026, 12, 2), estimatedDuration: 60, status: 'Approvato' })];
        const acts = [act({ id: 'a1', startTime: iso(2026, 12, 2, 9), endTime: iso(2026, 12, 2, 10) }), act({ id: 'a2', startTime: iso(2026, 12, 2, 14), endTime: iso(2026, 12, 2, 16), userId: 'u9', userIds: ['u9', 'u1'] })];
        expect(dayLoadHours(tasks, acts, 'u1', '2026-12-02')).toBe(4.5);
        expect(dayLoadHours(tasks, acts, 'u1', '2026-12-02', 'a2')).toBe(2.5);
        expect(dayLoadHours(tasks, acts, 'u1', '2026-12-03')).toBe(0);
    });
});
