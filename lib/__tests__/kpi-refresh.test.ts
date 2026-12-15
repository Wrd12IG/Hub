import { describe, expect, it } from 'vitest';
import { currentMonthKey, planKpiRefresh } from '@/lib/kpi-refresh';

describe('planKpiRefresh', () => {
    const now = new Date('2026-12-15T23:00:00Z'); // 16 dicembre a Roma
    it('rifà il mese in corso se vecchio o mancante, e il mese chiuso solo se manca (dopo i primi giorni)', () => {
        const jobs = planKpiRefresh(['a', 'b', 'c'], {
            '2026-12': { a: '2026-12-15T22:00:00Z', b: '2026-12-14T03:00:00Z' },
            '2026-11': { a: '2026-12-03T10:00:00Z', b: '2026-12-03T10:00:00Z' },
        }, now);
        expect(jobs.map((j) => `${j.month}/${j.clientId}`)).toEqual(['2026-12/c', '2026-11/c', '2026-12/b']);
    });
    it('nei primi giorni del mese riguarda anche il mese appena chiuso', () => {
        const early = new Date('2027-01-03T23:00:00Z');
        const jobs = planKpiRefresh(['a'], { '2027-01': {}, '2026-12': { a: '2027-01-01T03:00:00Z' } }, early);
        expect(jobs.map((j) => j.month).sort()).toEqual(['2026-12', '2027-01']);
    });
    it('il primo del mese non calcola il mese appena iniziato', () => {
        const first = new Date('2027-01-01T10:00:00Z');
        expect(currentMonthKey(first)).toBe('2027-01');
        expect(planKpiRefresh(['a'], { '2026-12': { a: '2026-12-30T03:00:00Z' } }, first).map((j) => j.month)).toEqual(['2026-12']);
    });
});
