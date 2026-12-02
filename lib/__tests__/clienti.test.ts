import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/data';
import type { ClientRow } from '@/lib/cruscotto';
import { agoLabel, buildList, filterList, lastWorkOf, needOf } from '@/lib/clienti';

const now = new Date(2026, 11, 2, 9, 0);
const row = (p: Partial<ClientRow>): ClientRow => ({ id: 'c', name: 'C', kpiProfile: 'auto', sources: { meta: true, google_ads: false, ga4: true, gbp: false }, state: 'up', headline: 'Va bene', alerts: [], pendingPosts: 0, ...p });
const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36).slice(2), title: 't', status: 'Da Fare', priority: 'Media', clientId: 'c', ...p } as Task);

describe('needOf', () => {
    it('una fonte ferma vince su tutto', () => {
        const n = needOf(row({ state: 'down', alerts: ['Fonti che non hanno risposto: Meta Ads.'], pendingPosts: 3 }), [], now);
        expect(n).toMatchObject({ kind: 'source', text: 'Fonte ferma: Meta Ads', rank: 0 });
    });
    it('poi il calo, poi il task fermo, poi i post, poi i dati', () => {
        expect(needOf(row({ state: 'down', headline: 'Lead −30%' }), [], now).kind).toBe('down');
        const stuck = task({ title: 'Sfondo PC', status: 'In Approvazione Cliente', statusChangedAt: '2026-11-20T10:00:00.000Z' });
        expect(needOf(row({}), [stuck], now)).toMatchObject({ kind: 'waiting', text: 'Un task fermo dal cliente da 11 giorni: Sfondo PC' });
        expect(needOf(row({ pendingPosts: 2 }), [], now).text).toBe('2 post aspettano il suo ok');
        expect(needOf(row({ alerts: ['Dati reali non inseriti: lead ricevuti.'] }), [], now)).toMatchObject({ kind: 'data', text: 'Dati reali non inseriti: lead ricevuti' });
        expect(needOf(row({}), [], now)).toMatchObject({ kind: 'none', rank: 9 });
    });
    it('un task fermo da poco non conta', () => {
        const fresh = task({ status: 'In Approvazione Cliente', statusChangedAt: '2026-12-01T10:00:00.000Z' });
        expect(needOf(row({}), [fresh], now).kind).toBe('none');
    });
});

describe('lastWorkOf e agoLabel', () => {
    it('prende il task toccato più di recente', () => {
        const l = lastWorkOf([
            task({ title: 'vecchio', updatedAt: '2026-11-01T10:00:00.000Z', assignedUserId: 'g' }),
            task({ title: 'nuovo', statusChangedAt: '2026-12-01T10:00:00.000Z', assignedUserId: 'r' }),
            task({ title: 'senza date' }),
        ]);
        expect(l).toMatchObject({ title: 'nuovo', userId: 'r' });
        expect(lastWorkOf([])).toBeNull();
    });
    it('dice quanto tempo fa', () => {
        expect(agoLabel('2026-12-02T08:00:00', now)).toBe('oggi');
        expect(agoLabel('2026-12-01T08:00:00', now)).toBe('ieri');
        expect(agoLabel('2026-11-25T08:00:00', now)).toBe('7 g fa');
        expect(agoLabel('2026-11-10T08:00:00', now)).toBe('3 sett. fa');
        expect(agoLabel('2026-09-01T08:00:00', now)).toBe('3 mesi fa');
    });
});

describe('buildList e filterList', () => {
    const rows = [
        row({ id: 'b', name: 'Beta', state: 'flat' }),
        row({ id: 'a', name: 'Alfa', alerts: ['Fonti che non hanno risposto: sito (GA4).'] }),
        row({ id: 'z', name: 'Zeta', kpiProfile: 'ecommerce', state: 'down', headline: 'Ordini −18%' }),
    ];
    it('per urgenza: fonte ferma, calo, poi gli altri per nome', () => {
        const list = buildList(rows, [task({ clientId: 'b', updatedAt: '2026-12-01T10:00:00.000Z' })], now, 'need');
        expect(list.map((e) => e.row.id)).toEqual(['a', 'z', 'b']);
        expect(list[2].last?.title).toBe('t');
        expect(list[0].sources).toBe(2);
    });
    it('per nome e con filtri', () => {
        const list = buildList(rows, [], now, 'name');
        expect(list.map((e) => e.row.id)).toEqual(['a', 'b', 'z']);
        expect(filterList(list, 'zet', null).map((e) => e.row.id)).toEqual(['z']);
        expect(filterList(list, '', 'auto').map((e) => e.row.id)).toEqual(['a', 'b']);
    });
});
