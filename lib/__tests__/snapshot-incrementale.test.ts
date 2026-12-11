import { describe, expect, it } from 'vitest';
import { creaListaIncrementale } from '@/lib/snapshot-incrementale';

const d = (id: string, data: any) => ({ id, data: () => data });
describe('lista incrementale', () => {
    it('converte solo i cambiati, gli altri restano lo stesso oggetto', () => {
        let conv = 0;
        const l = creaListaIncrementale((id, data) => { conv++; return { id, ...data }; });
        const a = l.applica([{ type: 'added', doc: d('a', { t: 1 }) }, { type: 'added', doc: d('b', { t: 2 }) }]);
        expect(conv).toBe(2);
        const b = l.applica([{ type: 'modified', doc: d('b', { t: 3 }) }]);
        expect(conv).toBe(3);
        expect(b[0]).toBe(a[0]);
        expect(b[1]).toEqual({ id: 'b', t: 3 });
        const c = l.applica([{ type: 'removed', doc: d('a', {}) }]);
        expect(c.map((x) => x.id)).toEqual(['b']);
        expect(l.applica([])).toBe(c);
    });
});
