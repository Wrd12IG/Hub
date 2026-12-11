import { describe, expect, it } from 'vitest';
import { compareValues, matchesQuery, nextSort, sortRows } from '@/lib/table-sort';

describe('table-sort', () => {
    it('numeri prima discendenti, testi prima crescenti; il terzo clic toglie', () => {
        expect(nextSort(null, 'spesa', true)).toEqual({ key: 'spesa', dir: 'desc' });
        expect(nextSort({ key: 'spesa', dir: 'desc' }, 'spesa', true)).toEqual({ key: 'spesa', dir: 'asc' });
        expect(nextSort({ key: 'spesa', dir: 'asc' }, 'spesa', true)).toBeNull();
        expect(nextSort({ key: 'spesa', dir: 'asc' }, 'nome', false)).toEqual({ key: 'nome', dir: 'asc' });
    });
    it('testi in italiano con i numeri dentro, vuoti in fondo', () => {
        const rows = [{ n: 'Lotto 10' }, { n: '' }, { n: 'lotto 2' }, { n: 'Àncora' }];
        expect(sortRows(rows, (r) => r.n, 'asc').map((r) => r.n)).toEqual(['Àncora', 'lotto 2', 'Lotto 10', '']);
        expect(sortRows(rows, (r) => r.n, 'desc').map((r) => r.n)).toEqual(['Lotto 10', 'lotto 2', 'Àncora', '']);
    });
    it('numeri e date', () => {
        expect(compareValues(2, 10, 'asc')).toBeLessThan(0);
        expect(compareValues(new Date('2026-01-02'), new Date('2026-01-01'), 'desc')).toBeLessThan(0);
        expect(compareValues(undefined, 5, 'desc')).toBeGreaterThan(0);
    });
    it('ordinamento stabile', () => {
        const rows = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 0 }];
        expect(sortRows(rows, (r) => r.v, 'desc').map((r) => r.id)).toEqual(['a', 'b', 'c']);
    });
    it('ricerca senza maiuscole e accenti', () => {
        expect(matchesQuery(['Città Motors', 'Attiva'], 'citta')).toBe(true);
        expect(matchesQuery(['Fureco'], 'gavazzi')).toBe(false);
        expect(matchesQuery([null], '')).toBe(true);
    });
});
