import { describe, expect, it } from 'vitest';
import type { CalendarActivity, Task } from '@/lib/data';
import type { AgendaItem } from '@/lib/agenda';
import { buildGiornata, buildTimeline, dueLabel, groupTasks, oggiHeadline, oggiTitle, quickDueOptions, shortClientName, waitingDays, weekByDay } from '@/lib/oggi';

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

describe('buildGiornata e quickDueOptions', () => {
    const now = new Date(2026, 11, 2, 15, 0); // mer 2 dic, 15:00
    const t = (p: Partial<Task>): Task => ({ id: 'x', title: 'T', status: 'Da Fare', priority: 'Media', clientId: 'c', assignedUserId: 'me', createdBy: 'boss', ...p } as Task);
    const a = (p: Partial<CalendarActivity>): CalendarActivity => ({ id: 'a', title: 'A', userId: 'me', ...p } as CalendarActivity);
    const iso = (h: number, m = 0) => new Date(2026, 11, 2, h, m).toISOString();
    it('mette passato, adesso, da approvare e dopo nell\'ordine giusto e conta i minuti', () => {
        const todayTasks = [t({ id: 't1', estimatedDuration: 20, timeSpent: 12 * 60, status: 'In Lavorazione' }), t({ id: 't2', estimatedDuration: 30 }), t({ id: 't3', status: 'In Approvazione' })];
        const tasks = [...todayTasks, t({ id: 'ap', status: 'In Approvazione', createdBy: 'me', assignedUserId: 'other' }), t({ id: 'ap2', status: 'In Approvazione', createdBy: 'boss', assignedUserId: 'other' })];
        const acts = [a({ id: 'sh', startTime: iso(9), endTime: iso(11) }), a({ id: 'call', startTime: iso(17, 30), endTime: iso(18) }), a({ id: 'other', startTime: iso(10), endTime: iso(11), userId: 'other' })];
        const g = buildGiornata(tasks, acts, 'me', now, { canApprove: true, todayTasks });
        expect(g.blocks.map((b) => b.id)).toEqual(['done', 'now', 'approve', 'waiting', 'later']);
        expect(g.blocks[3].tasks.map((x) => x.id)).toEqual(['t3']);
        expect(g.blocks[0].label).toBe('09:00');
        expect(g.blocks[1].tasks.map((x) => x.id)).toEqual(['t1', 't2']);
        expect(g.blocks[2].tasks.map((x) => x.id)).toEqual(['ap']);
        expect(g.blocks[4].label).toBe('17:30');
        expect(g.minutes).toEqual({ done: 12, planned: 38, activities: 150 });
        expect(g.count).toBe(6);
        expect(buildGiornata(tasks, acts, 'me', now, { canApprove: false, todayTasks }).blocks.map((b) => b.id)).toEqual(['done', 'now', 'waiting', 'later']);
        expect(buildGiornata(tasks, acts, null, now, { canApprove: true, todayTasks }).blocks.find((b) => b.id === 'approve')!.tasks).toHaveLength(3);
    });
    it('un\'attività di tutto il giorno vale la giornata di lavoro (8 h), non 24 ore', () => {
        const allDay = a({ id: 'sh', startTime: new Date(2026, 11, 2, 0, 0).toISOString(), endTime: new Date(2026, 11, 2, 23, 59).toISOString() });
        expect(buildGiornata([], [allDay], 'me', now, { canApprove: false, todayTasks: [] }).minutes.activities).toBe(480);
        const long = a({ id: 'm', startTime: iso(7), endTime: new Date(2026, 11, 3, 11).toISOString() });
        expect(buildGiornata([], [long], 'me', now, { canApprove: false, todayTasks: [] }).minutes.activities).toBe(480);
    });
    it('scadenze rapide: domani, lunedì, fra una settimana', () => {
        const o = quickDueOptions(now).map((x) => x.label);
        expect(o).toEqual(['Domani', 'Lunedì', 'Fra una settimana']);
        expect(new Date(quickDueOptions(now)[1].iso).getDay()).toBe(1);
        // di domenica «lunedì» è domani: non si ripete
        expect(quickDueOptions(new Date(2026, 11, 6, 10)).map((x) => x.label)).toEqual(['Domani', 'Fra una settimana']);
    });
});

describe('Oggi v2', () => {
    const now = new Date(2026, 11, 4, 14, 9);
    const t = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'T', status: 'Da Fare', priority: 'Media', clientId: 'c', assignedUserId: 'me', ...p } as Task);
    const item = (p: Partial<AgendaItem>): AgendaItem => ({ id: 'a', title: 'Shooting', when: '', startIso: new Date(2026, 11, 4, 0, 0).toISOString(), endIso: new Date(2026, 11, 4, 23, 59).toISOString(), resource: null, day: '2026-12-04', color: null, userId: 'me', userIds: ['me'], clientIds: ['ed'], notes: null, calendarId: 'cal', ...p } as AgendaItem);
    const opts = { clientName: (id: string) => ({ ed: 'Edilproposte CESATE - CERCO VENDO AFFITTO CASA', mf: 'MANGIAFUOCO RISTORANTE' } as Record<string, string>)[id], waitingDays: () => 11 };
    it('il titolo dice scaduti (in rosso), da chiudere oggi, il calendario e chi non risponde', () => {
        const g = { overdue: [t({}), t({}), t({})], today: [t({})], week: [], waitingClient: [t({ clientId: 'mf' })], later: 0 };
        expect(oggiTitle(g, [item({})], 'mine', opts)).toEqual({
            before: 'Hai ', red: '3 task scaduti', after: ' e uno da chiudere oggi.',
            line2: 'In calendario: Shooting con Edilproposte CESATE, tutto il giorno.',
            sub: 'MANGIAFUOCO RISTORANTE non risponde da 11 giorni.',
        });
        const none = oggiTitle({ overdue: [], today: [], week: [t({})], waitingClient: [], later: 2 }, [], 'team', opts);
        expect(none.before).toBe('Nessuna scadenza per la squadra oggi.');
        expect(none.line2).toBe('Il resto (3) può aspettare.');
        expect(oggiTitle({ overdue: [], today: [t({}), t({})], week: [], waitingClient: [], later: 0 }, [], 'mine', opts).before).toBe('Hai 2 task da chiudere oggi.');
    });
    it('la linea della giornata: fasce per il tutto il giorno, corsie senza sovrapposizioni, adesso', () => {
        const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m).toISOString();
        const tl = buildTimeline([item({ id: 'all' }), item({ id: 'a', startIso: at(9), endIso: at(11) }), item({ id: 'b', startIso: at(10), endIso: at(12) }), item({ id: 'c', startIso: at(11), endIso: at(12) })], now);
        expect(tl.bands.map((x) => x.id)).toEqual(['all']);
        expect(tl.lanes.map((l) => l.map((x) => x.item.id))).toEqual([['a', 'c'], ['b']]);
        expect([tl.startH, tl.endH]).toEqual([8, 19]);
        expect(Math.round(tl.nowPct!)).toBe(56);
        expect(buildTimeline([item({ id: 'early', startIso: at(6, 30), endIso: at(7, 30) })], now).startH).toBe(6);
    });
    it('raggruppa i prossimi giorni con i minuti che restano', () => {
        const d7 = new Date(2026, 11, 7, 12).toISOString(), d9 = new Date(2026, 11, 9, 12).toISOString();
        const w = weekByDay([t({ dueDate: d7, estimatedDuration: 8 }), t({ dueDate: d7, estimatedDuration: 40 }), t({ dueDate: d9, estimatedDuration: 40, timeSpent: 600 })]);
        expect(w.map((x) => [x.day, x.tasks.length, x.minutes])).toEqual([['2026-12-07', 2, 48], ['2026-12-09', 1, 30]]);
    });
    it('nomi brevi dei clienti', () => {
        expect(shortClientName('Edilproposte CESATE - CERCO VENDO AFFITTO CASA')).toBe('Edilproposte CESATE');
        expect(shortClientName('ROVI')).toBe('ROVI');
    });
});

describe('assegnati da me', () => {
    const now = new Date('2026-12-04T12:00:00');
    const base = { clientId: 'c', priority: 'Media', title: 't' } as any;
    it('solo i task creati da me e dati ad altri, con lo stato giusto', async () => {
        const { assignedByMe, handedState } = await import('../oggi');
        const tasks = [
            { ...base, id: 'a', createdBy: 'me', assignedUserId: 'x', status: 'Da Fare', dueDate: '2026-12-05' },
            { ...base, id: 'b', createdBy: 'me', assignedUserId: 'x', status: 'In Approvazione', dueDate: '2026-12-10' },
            { ...base, id: 'c', createdBy: 'me', assignedUserId: 'me', status: 'Da Fare' },
            { ...base, id: 'd', createdBy: 'altro', assignedUserId: 'x', status: 'Da Fare' },
            { ...base, id: 'e', createdBy: 'me', assignedUserId: 'x', status: 'Approvato', statusChangedAt: '2026-12-03T10:00:00Z' },
            { ...base, id: 'f', createdBy: 'me', assignedUserId: 'x', status: 'Approvato', statusChangedAt: '2026-11-20T10:00:00Z' },
            { ...base, id: 'g', createdBy: 'me', assignedUserId: 'x', status: 'Annullato' },
        ];
        expect(assignedByMe(tasks, 'me', now).map((t) => t.id)).toEqual(['b', 'a', 'e']);
        expect(handedState(tasks[1])).toBe('segnato-fatto');
        expect(handedState(tasks[0])).toBe('assegnato');
    });
});
