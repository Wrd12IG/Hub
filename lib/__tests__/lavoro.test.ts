import { describe, expect, it } from 'vitest';
import type { Task } from '@/lib/data';
import { boardHeadline, buildBoard, dropPlan, isLate, waitLabel, waitTone } from '@/lib/lavoro';

const now = new Date(2026, 11, 2, 9, 0);
const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36).slice(2), title: 't', status: 'Da Fare', priority: 'Media', clientId: 'c', assignedUserId: 'g', ...p } as Task);

describe('buildBoard', () => {
    const tasks = [
        task({ title: 'da fare scaduto', dueDate: '2026-11-30' }),
        task({ title: 'da fare', dueDate: '2026-12-10' }),
        task({ title: 'in lavorazione', status: 'In Lavorazione' }),
        task({ title: 'in approvazione', status: 'In Approvazione', dueDate: '2026-12-01' }),
        task({ title: 'dal cliente', status: 'In Approvazione Cliente', dueDate: '2026-11-20' }),
        task({ title: 'chiuso ieri', status: 'Approvato', statusChangedAt: '2026-12-01T10:00:00.000Z' }),
        task({ title: 'chiuso un mese fa', status: 'Approvato', statusChangedAt: '2026-11-01T10:00:00.000Z' }),
        task({ title: 'archiviato', status: 'Annullato' }),
        task({ title: 'di rebecca', assignedUserId: 'r' }),
    ];
    it('ogni task nella sua colonna, scaduti contati solo tra gli aperti nostri', () => {
        const b = buildBoard(tasks, 'g', now);
        expect(b.todo.map((t) => t.title)).toEqual(['da fare scaduto', 'da fare']);
        expect(b.doing.map((t) => t.title)).toEqual(['in lavorazione']);
        expect(b.review.map((t) => t.title)).toEqual(['in approvazione']);
        expect(b.client.map((t) => t.title)).toEqual(['dal cliente']);
        expect(b.done.map((t) => t.title)).toEqual(['chiuso ieri']);
        expect(b.overdue).toBe(2);
    });
    it('«i miei» comprende anche i task che ho dato ad altri', () => {
        const b = buildBoard([task({ title: 'dato a rebecca', assignedUserId: 'r', createdBy: 'g' }), task({ title: 'di altri', assignedUserId: 'r', createdBy: 'x' })], 'g', now);
        expect(b.todo.map((t) => t.title)).toEqual(['dato a rebecca']);
    });
    it('per la squadra prende tutti', () => {
        expect(buildBoard(tasks, null, now).todo).toHaveLength(3);
    });
    it('la frase in testa', () => {
        expect(boardHeadline(buildBoard(tasks, 'g', now), 'mine')).toBe('Hai 5 task aperti, 2 scaduti, 1 dal cliente. 1 chiuso negli ultimi sette giorni.');
        expect(boardHeadline(buildBoard([], 'g', now), 'team')).toBe('La squadra ha 0 task aperti.');
    });
});

describe('isLate', () => {
    it('in ritardo solo se aperto, nostro e con data passata', () => {
        expect(isLate(task({ dueDate: '2026-11-30' }), now)).toBe(true);
        expect(isLate(task({ dueDate: '2026-12-02' }), now)).toBe(false);
        expect(isLate(task({ dueDate: '2026-11-30', status: 'In Approvazione Cliente' }), now)).toBe(false);
        expect(isLate(task({ dueDate: '2026-11-30', status: 'Approvato' }), now)).toBe(false);
    });
});

describe('dropPlan', () => {
    it('spostamenti semplici tra Da Fare e In Lavorazione; verso approvazione chiede; verso Fatti no', () => {
        expect(dropPlan('todo', 'doing', { canApprove: false })).toEqual({ kind: 'status', status: 'In Lavorazione' });
        expect(dropPlan('doing', 'todo', { canApprove: false })).toEqual({ kind: 'status', status: 'Da Fare' });
        expect(dropPlan('doing', 'review', { canApprove: false })).toEqual({ kind: 'ask', decision: 'send-approval' });
        expect(dropPlan('todo', 'client', { canApprove: true })).toEqual({ kind: 'ask', decision: 'send-client' });
        expect(dropPlan('doing', 'done', { canApprove: true }).kind).toBe('none');
        expect(dropPlan('done', 'todo', { canApprove: true }).kind).toBe('none');
    });
    it('indietro da un\'approvazione solo chi approva', () => {
        expect(dropPlan('review', 'doing', { canApprove: false }).kind).toBe('none');
        expect(dropPlan('review', 'doing', { canApprove: true })).toEqual({ kind: 'status', status: 'In Lavorazione' });
        expect(dropPlan('client', 'review', { canApprove: true })).toEqual({ kind: 'ask', decision: 'send-approval' });
    });
});

describe('attesa dal cliente', () => {
    it('il tono cresce con i giorni', () => {
        expect(waitTone(null)).toBe('fresh');
        expect(waitTone(2)).toBe('fresh');
        expect(waitTone(3)).toBe('stale');
        expect(waitTone(13)).toBe('stale');
        expect(waitTone(14)).toBe('long');
    });
    it('la frase dice da quanto e se va sollecitato', () => {
        expect(waitLabel(null)).toBe('In attesa del cliente');
        expect(waitLabel(0)).toBe('Mandato al cliente oggi');
        expect(waitLabel(1)).toBe('In attesa del cliente da ieri');
        expect(waitLabel(2)).toBe('In attesa del cliente da 2 giorni');
        expect(waitLabel(48)).toBe('Fermo dal cliente da 48 giorni · da sollecitare');
    });
    it('nella colonna del cliente viene prima chi aspetta da più tempo', () => {
        const now = new Date('2026-12-09T10:00:00');
        const b = buildBoard([
            task({ title: 'recente', status: 'In Approvazione Cliente', statusChangedAt: '2026-12-08T10:00:00Z' }),
            task({ title: 'vecchio', status: 'In Approvazione Cliente', statusChangedAt: '2026-10-22T10:00:00Z' }),
        ], null, now);
        expect(b.client.map((t) => t.title)).toEqual(['vecchio', 'recente']);
    });
});

describe('chiusi per periodo', () => {
    it('tiene tutti gli approvati e li taglia per periodo', async () => {
        const { buildBoard, closedInPeriod } = await import('@/lib/lavoro');
        const now = new Date('2026-12-15T12:00:00Z');
        const t = (id: string, daysAgo: number) => ({ id, title: id, status: 'Approvato', clientId: 'c', statusChangedAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() }) as any;
        const b = buildBoard([t('a', 2), t('b', 20), t('c', 200)], null, now);
        expect(b.done.map((x) => x.id)).toEqual(['a']);
        expect(b.closed.map((x) => x.id)).toEqual(['a', 'b', 'c']);
        expect(closedInPeriod(b.closed, 30, now).map((x) => x.id)).toEqual(['a', 'b']);
        expect(closedInPeriod(b.closed, null, now)).toHaveLength(3);
    });
});
