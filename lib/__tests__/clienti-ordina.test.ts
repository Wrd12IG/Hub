import { describe, it, expect } from 'vitest';
import { sortList, type ListEntry } from '@/lib/clienti';

const e = (name: string, o: { sources?: number; state?: any; rank?: number; at?: string | null }): ListEntry => ({
    row: { id: name, name, kpiProfile: null, sources: { meta: false, google_ads: false, ga4: false, gbp: false }, state: o.state ?? null, headline: null, alerts: [], pendingPosts: 0 } as any,
    need: { kind: 'none', text: '', rank: o.rank ?? 9 } as any,
    last: o.at ? { title: 't', at: o.at, userId: null } : null,
    sources: o.sources ?? 0,
});
const names = (l: ListEntry[]) => l.map((x) => x.row.name);
const ref = (m: Record<string, string>) => (id: string) => m[id] ?? null;

describe('ordina clienti per colonna', () => {
    const list = [
        e('Bravo', { sources: 2, state: 'up', rank: 3, at: '2026-12-01' }),
        e('Alfa', { sources: 4, state: 'down', rank: 1, at: '2026-12-08' }),
        e('Charlie', { sources: 0, state: null, rank: 9, at: null }),
        e('Delta', { sources: 4, state: 'flat', rank: 9, at: '2026-11-20' }),
    ];
    it('fonti: prima le più collegate, a parità per nome', () => {
        expect(names(sortList(list, 'sources', 'desc', ref({})))).toEqual(['Alfa', 'Delta', 'Bravo', 'Charlie']);
    });
    it('andamento: prima chi cala, senza fotografia in fondo in entrambe le direzioni', () => {
        expect(names(sortList(list, 'state', 'asc', ref({})))).toEqual(['Alfa', 'Delta', 'Bravo', 'Charlie']);
        expect(names(sortList(list, 'state', 'desc', ref({})))).toEqual(['Bravo', 'Delta', 'Alfa', 'Charlie']);
    });
    it('cosa serve: per urgenza', () => {
        expect(names(sortList(list, 'need', 'asc', ref({})))).toEqual(['Alfa', 'Bravo', 'Charlie', 'Delta']);
    });
    it('referente e ultimo lavoro: i vuoti in fondo', () => {
        expect(names(sortList(list, 'referente', 'asc', ref({ Delta: 'Valeria', Bravo: 'Rebecca' })))).toEqual(['Bravo', 'Delta', 'Alfa', 'Charlie']);
        expect(names(sortList(list, 'last', 'desc', ref({})))).toEqual(['Alfa', 'Bravo', 'Delta', 'Charlie']);
    });
});
