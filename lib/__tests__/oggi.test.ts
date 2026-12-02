import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/data';
import { dueLabel, groupTasks, oggiHeadline, waitingDays } from '@/lib/oggi';

const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36).slice(2), title: 't', status: 'Da Fare', priority: 'Media', clientId: 'c', ...p } as Task);
const now = new Date(2026, 11, 2, 9, 0); // mer 2 dic

describe('groupTasks', () => {
    const tasks = [
        task({ title: 'scaduta bassa', assignedUserId: 'g', dueDate: '2026-12-01', priority: 'Bassa' }),
        task({ title: 'scaduta critica', assignedUserId: 'g', dueDate: '2026-12-01', priority: 'Critica' }),
        task({ title: 'oggi', assignedUserId: 'g', dueDate: '2026-12-02T15:00:00' }),
        task({ title: 'lunedì', assignedUserId: 'g', dueDate: '2026-12-07' }),
        task({ title: 'natale', assignedUserId: 'g', dueDate: '2026-12-24' }),
        task({ title: 'senza data', assignedUserId: 'g' }),
        task({ title: 'chiusa', assignedUserId: 'g', dueDate: '2026-12-01', status: 'Approvato' }),
        task({ title: 'dal cliente da 10 g', assignedUserId: 'g', status: 'In Approvazione Cliente', statusChangedAt: '2026-11-22T10:00:00.000Z' }),
        task({ title: 'dal cliente da ieri', assignedUserId: 'g', status: 'In Approvazione Cliente', statusChangedAt: '2026-12-01T10:00:00.000Z' }),
        task({ title: 'di rebecca', assignedUserId: 'r', dueDate: '2026-12-02' }),
    ];
    it('per una persona: gruppi, ordine e conteggio del resto', () => {
        const g = groupTasks(tasks, 'g', now);
        expect(g.overdue.map((t) => t.title)).toEqual(['scaduta critica', 'scaduta bassa']);
        expect(g.today.map((t) => t.title)).toEqual(['oggi']);
        expect(g.week.map((t) => t.title)).toEqual(['lunedì']);
        expect(g.waitingClient.map((t) => t.title)).toEqual(['dal cliente da 10 g']);
        expect(g.later).toBe(2);
    });
    it('per la squadra prende tutti', () => {
        expect(groupTasks(tasks, null, now).today).toHaveLength(2);
    });
});

describe('oggiHeadline', () => {
    it('elenca e dice cosa può aspettare', () => {
        const g = groupTasks([
            task({ dueDate: '2026-12-01' }), task({ dueDate: '2026-12-01' }), task({ dueDate: '2026-12-02' }), task({ dueDate: '2026-12-05' }), task({}),
        ], null, now);
        expect(oggiHeadline(g, 'mine')).toBe('Per te: 2 scadute e 1 in scadenza oggi. Il resto (2) può aspettare.');
    });
    it('giornata tranquilla', () => {
        expect(oggiHeadline(groupTasks([task({ dueDate: '2026-12-05' })], null, now), 'team')).toBe('Per la squadra niente di urgente: 1 cosa entro sette giorni.');
        expect(oggiHeadline(groupTasks([], null, now), 'mine')).toBe('Per te niente di urgente.');
    });
});

describe('scadenze salvate in UTC', () => {
    it('la mezzanotte italiana salvata come 23:00Z del giorno prima è «oggi», senza ora', () => {
        const utcMidnight = new Date(2026, 11, 2, 0, 0).toISOString(); // mezzanotte locale del 2 dic, in UTC
        const g = groupTasks([task({ dueDate: utcMidnight })], null, now);
        expect(g.today).toHaveLength(1);
        expect(g.overdue).toHaveLength(0);
        expect(dueLabel(utcMidnight, now)).toBe('oggi');
        const tomorrow = new Date(2026, 11, 3, 0, 0).toISOString();
        expect(groupTasks([task({ dueDate: tomorrow })], null, now).week).toHaveLength(1);
        expect(dueLabel(tomorrow, now)).toBe('domani');
    });
});

describe('dueLabel', () => {
    it('parla come una persona', () => {
        expect(dueLabel('2026-12-02T15:30:00', now)).toBe('oggi, 15:30');
        expect(dueLabel('2026-12-01', now)).toBe('ieri');
        expect(dueLabel('2026-12-03T09:00:00', now)).toBe('domani, 09:00');
        expect(dueLabel('2026-12-07', now)).toMatch(/^lun 7 dic$/);
        expect(dueLabel(undefined, now)).toBe('');
    });
});

describe('waitingDays', () => {
    it('giorni interi dal cambio di stato', () => {
        expect(waitingDays(task({ statusChangedAt: '2026-11-22T10:00:00.000Z' }), now)).toBe(9);
        expect(waitingDays(task({}), now)).toBeNull();
    });
});
