import { describe, expect, it } from 'vitest';
import type { ClientMonthly, KpiResult } from '@/lib/kpi-compute';
import type { Task } from '@/lib/data';
import { cruscottoVerdict, dueSummary, failedSourcesOf, nextMailDate, portfolioTotals, sourceHealth, teamLoad, totalDelta, watchList } from '@/lib/cruscotto';

const kpi = (id: string, value: number | null, previous: number | null = null): KpiResult =>
    ({ id, label: id, unit: 'int', better: 'up', value, kind: 'real', previous, yoy: null, vsPrev: null, vsYoy: null });

const snap = (clientId: string, state: ClientMonthly['verdict']['state'], alerts: string[] = [], kpis: KpiResult[] = []): ClientMonthly =>
    ({ clientId, name: clientId, profile: 'auto', month: '2026-11', kpis, verdict: { state, headline: `${state}: titolo` }, alerts });

describe('failedSourcesOf', () => {
    it('legge le fonti dalla riga dei segnali', () => {
        expect(failedSourcesOf({ alerts: ['Fonti che non hanno risposto: Meta Ads, sito (GA4).'] })).toEqual(['Meta Ads', 'sito (GA4)']);
        expect(failedSourcesOf({ alerts: ['Spesa senza lead.'] })).toEqual([]);
    });
});

describe('sourceHealth', () => {
    it('conta collegate e ferme per tipo', () => {
        const clients = [
            { id: 'a', name: 'A', metaAdAccountId: 'act_1', ga4PropertyId: '1', gbp: ['x'] },
            { id: 'b', name: 'B', googleAdAccountId: '123', ga4PropertyId: '2' },
        ];
        const h = sourceHealth(clients, { a: snap('a', 'flat', ['Fonti che non hanno risposto: sito (GA4).']) });
        expect(h.find((s) => s.id === 'ga4')).toMatchObject({ connected: 2, failing: 1, failingClients: ['A'] });
        expect(h.find((s) => s.id === 'meta')).toMatchObject({ connected: 1, failing: 0 });
        expect(h.find((s) => s.id === 'gbp')).toMatchObject({ connected: 1, failing: 0 });
    });
});

describe('watchList', () => {
    it('prima chi è in calo, poi fonti ferme, poi segnali sui numeri, e i dati mancanti in fondo', () => {
        const list = watchList({
            d: snap('d', 'up', ['Dati reali non inseriti: lead ricevuti.']),
            c: snap('c', 'flat', ['Costo per lead in aumento: +30% sul mese scorso.']),
            b: snap('b', 'up', ['Fonti che non hanno risposto: Meta Ads.']),
            a: snap('a', 'down', ['Spesa pubblicitaria di 500 € senza lead.']),
            ok: snap('ok', 'up'),
        });
        expect(list.map((i) => i.clientId)).toEqual(['a', 'b', 'c', 'd']);
        expect(list[0]).toMatchObject({ why: 'down: titolo', more: ['Spesa pubblicitaria di 500 € senza lead.'], kind: 'kpi' });
        expect(list[1].kind).toBe('source');
        expect(list[3].kind).toBe('data');
    });
    it('rispetta il limite', () => {
        const snaps = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, snap(`c${i}`, 'down')]));
        expect(watchList(snaps, 3)).toHaveLength(3);
    });
});

describe('portfolioTotals', () => {
    it('somma solo chi ha il dato e confronta col mese prima', () => {
        const t = portfolioTotals({
            a: snap('a', 'up', [], [kpi('ads_spend', 1000, 900), kpi('leads_real', 50, 40)]),
            b: snap('b', 'flat', [], [kpi('ads_spend', 500, 500), kpi('leads_meta', 10, 10)]),
            c: snap('c', 'down', [], [kpi('revenue', 2000, 2500)]),
            u: snap('u', 'unknown'),
        });
        expect(t.counts).toEqual({ up: 1, flat: 1, down: 1, unknown: 1 });
        expect(t.spend).toEqual({ value: 1500, previous: 1400, clients: 2 });
        expect(t.leads).toEqual({ value: 60, previous: 50, clients: 2 });
        expect(t.revenue).toEqual({ value: 2000, previous: 2500, clients: 1 });
        expect(t.costPerLead.value).toBe(25);
        expect(t.costPerLead.previous).toBe(28);
        expect(totalDelta(t.leads)).toBe('+20%');
        expect(totalDelta({ value: 10, previous: null })).toBeNull();
    });
    it('preferisce i lead reali a quelli Meta quando ci sono entrambi', () => {
        const t = portfolioTotals({ a: snap('a', 'up', [], [kpi('leads_meta', 100), kpi('leads_real', 30)]) });
        expect(t.leads.value).toBe(30);
    });
});

const task = (p: Partial<Task>): Task => ({ id: 'x', title: 't', status: 'Da Fare', priority: 'Media', clientId: 'c', ...p } as Task);

describe('teamLoad e dueSummary', () => {
    const now = new Date(2026, 10, 27, 10, 0); // ven 27 nov
    const tasks = [
        task({ assignedUserId: 'g', dueDate: '2026-11-26' }),
        task({ assignedUserId: 'g', dueDate: '2026-11-27T18:00:00' }),
        task({ assignedUserId: 'g', dueDate: '2026-11-30' }),
        task({ assignedUserId: 'g', dueDate: '2026-12-20' }),
        task({ assignedUserId: 'g', dueDate: '2026-11-20', status: 'Approvato' }),
        task({ assignedUserId: 'g', dueDate: '2026-11-20', status: 'In Approvazione Cliente' }),
        task({ assignedUserId: 'r', dueDate: '2026-11-27' }),
        task({ assignedUserId: 'nessuno', dueDate: '2026-11-27' }),
    ];
    it('conta per persona scadute, oggi, settimana e fermi dal cliente', () => {
        expect(teamLoad(tasks, ['g', 'r'], now)).toEqual([
            { userId: 'g', overdue: 1, today: 1, week: 1, waitingClient: 1 },
            { userId: 'r', overdue: 0, today: 1, week: 0, waitingClient: 0 },
        ]);
    });
    it('le scadenze di squadra contano anche chi non è assegnato', () => {
        expect(dueSummary(tasks, now)).toEqual({ overdue: 1, today: 3 });
    });
});

describe('cruscottoVerdict', () => {
    const counts = { up: 29, flat: 9, down: 4, unknown: 0 };
    it('elenca cosa chiede attenzione e come va il portafoglio', () => {
        expect(cruscottoVerdict({ watch: 3, failingSources: 2, pendingPosts: 11, pendingClients: 4, overdue: 0, dueToday: 5, counts, snapshotCount: 42 }))
            .toBe('3 clienti da guardare, 2 fonti dati ferme e 11 post in attesa da 4 clienti. Il portafoglio nel suo insieme cresce: 29 clienti su 42 migliorano.');
    });
    it('singolari e giornata vuota', () => {
        expect(cruscottoVerdict({ watch: 1, failingSources: 0, pendingPosts: 0, pendingClients: 0, overdue: 1, dueToday: 0, counts: { up: 2, flat: 0, down: 2, unknown: 1 }, snapshotCount: 5 }))
            .toBe('1 cliente da guardare e 1 scadenza passata. Il portafoglio tiene: 2 clienti migliorano e 2 peggiorano su 4.');
        expect(cruscottoVerdict({ watch: 0, failingSources: 0, pendingPosts: 0, pendingClients: 0, overdue: 0, dueToday: 0, counts: { up: 0, flat: 0, down: 0, unknown: 0 }, snapshotCount: 0 }))
            .toBe('Niente che chieda attenzione adesso. Nessuna fotografia del mese ancora calcolata.');
    });
});

describe('nextMailDate', () => {
    it('questo mese se il giorno deve ancora arrivare, altrimenti il prossimo', () => {
        expect(nextMailDate(2, new Date(2026, 10, 27))).toEqual(new Date(2026, 11, 2));
        expect(nextMailDate(2, new Date(2026, 11, 2, 15))).toEqual(new Date(2026, 11, 2));
        expect(nextMailDate(2, new Date(2026, 11, 3))).toEqual(new Date(2027, 0, 2));
    });
});
