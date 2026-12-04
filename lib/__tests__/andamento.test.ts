import { describe, expect, it } from 'vitest';
import { andamentoHeadline, mainKpi, shortAlert, sortForReview } from '../andamento';

const k = (id: string, value: number | null, pct: number | null, extra: any = {}) => ({ id, label: id, unit: 'int', better: 'up', value, kind: 'real', previous: 100, yoy: null, vsPrev: pct === null ? null : { kind: 'pct', value: pct, tone: pct > 2 ? 'good' : pct < -2 ? 'bad' : 'neutral', small: false }, vsYoy: null, ...extra });
const r = (name: string, state: any, kpis: any[], alerts: string[] = []) => ({ clientId: name, name, profile: 'auto', month: '2026-11', kpis, verdict: { state, headline: '' }, alerts }) as any;

describe('andamento', () => {
    it('il KPI principale è il primo confrontabile', () => {
        expect(mainKpi(r('A', 'down', [k('lead', null, null), k('maps', 100, -12)]))?.id).toBe('maps');
    });
    it('ordina dal calo più forte', () => {
        const list = [r('B', 'down', [k('x', 10, -12)]), r('A', 'down', [k('x', 10, -70)]), r('C', 'up', [k('x', 10, 20)])];
        expect(sortForReview(list).map((x) => x.name)).toEqual(['A', 'B', 'C']);
    });
    it('frase in testa', () => {
        const h = andamentoHeadline([r('DALMA FOR YOU', 'down', [k('lead', 115, -70)]), r('B', 'up', [k('x', 10, 20)])]);
        expect(h.down).toBe('1 cliente in calo');
        expect(h.up).toBe('1 in crescita');
        expect(h.rest).toBe('Il calo più forte: Dalma For You, lead −70%.');
    });
    it('segnali in breve', () => {
        expect(shortAlert('Costo per lead in aumento: +274% sul mese scorso.')).toEqual({ text: 'Costo per lead +274%', tone: 'bad' });
        expect(shortAlert('Dato reale non inserito: lead ricevuti stimati con Lead Meta.').text).toBe('lead ricevuti stimati');
    });
    it('chi va meglio ignora le basi minuscole', async () => {
        const { goingWell } = await import('../andamento');
        const list = [r('A', 'up', [k('x', 14, 139771, { previous: 0.01 })]), r('B', 'up', [k('x', 150, 50)])];
        expect(goingWell(list).map((w) => w.r.name)).toEqual(['B']);
    });
});
