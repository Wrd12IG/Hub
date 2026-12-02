import { describe, expect, it } from 'vitest';
import type { CalendarActivity } from '@/lib/data';
import { agendaNext, agendaToday } from '@/lib/agenda';

const now = new Date(2026, 11, 2, 9, 0);
const iso = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m, d, h, mi).toISOString();
const acts: CalendarActivity[] = [
    { id: '1', title: 'Call Cazzaro', startTime: iso(2026, 11, 2, 10, 30), endTime: iso(2026, 11, 2, 11, 0), userId: 'g', clientIds: ['c1'] },
    { id: '2', title: 'Shooting Rovi', start: iso(2026, 11, 2, 0, 0), end: iso(2026, 11, 3, 0, 0), userId: 'r', clientId: 'c2' },
    { id: '3', title: 'Riunione lunedì', startTime: iso(2026, 11, 7, 9, 0), userId: 'g' },
    { id: '4', title: 'Vecchia', startTime: iso(2026, 11, 1, 9, 0), userId: 'g' },
    { id: '5', title: 'Senza inizio', userId: 'g' } as CalendarActivity,
    { id: '6', title: 'Shooting Brixia', startTime: iso(2026, 11, 2, 14, 0), endTime: iso(2026, 11, 2, 18, 0), userId: 'v', calendarId: 'shooting' },
];

describe('agendaToday', () => {
    it('solo oggi, in ordine, con l\'orario come si dice', () => {
        const t = agendaToday(acts, now, null);
        expect(t.map((a) => [a.title, a.when])).toEqual([['Shooting Rovi', 'tutto il giorno'], ['Call Cazzaro', '10:30–11:00'], ['Shooting Brixia', '14:00–18:00']]);
        expect(t[0].clientIds).toEqual(['c2']);
    });
    it('per persona: le sue più quelle dei calendari condivisi', () => {
        expect(agendaToday(acts, now, 'g').map((a) => a.id)).toEqual(['1', '6']);
    });
});

describe('agendaNext', () => {
    it('da domani per N giorni', () => {
        expect(agendaNext(acts, now, 7, 'g').map((a) => a.id)).toEqual(['3']);
        expect(agendaNext(acts, now, 3, 'g')).toEqual([]);
    });
});

describe('includeShared', () => {
    it("con includeShared: false restano solo le attività della persona, anche se c'è un calendario condiviso", () => {
        const now = new Date(2026, 11, 2, 10, 0);
        const acts = [
            { id: 'mine', title: 'Mia', startTime: new Date(2026, 11, 2, 9).toISOString(), userId: 'g' },
            { id: 'shared', title: 'Shooting', startTime: new Date(2026, 11, 2, 11).toISOString(), userId: 'v', calendarId: 'cal' },
        ] as any[];
        expect(agendaToday(acts, now, 'g').map((a) => a.id)).toEqual(['mine', 'shared']);
        expect(agendaToday(acts, now, 'g', { includeShared: false }).map((a) => a.id)).toEqual(['mine']);
        expect(agendaToday(acts, now, null, { includeShared: false }).map((a) => a.id)).toEqual(['mine', 'shared']);
    });
});
