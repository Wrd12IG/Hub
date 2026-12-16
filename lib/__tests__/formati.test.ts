import { describe, it, expect } from 'vitest';
import { SOCIAL, contaFormati, leggiFormati, perSalvare } from '@/lib/formati';

describe('formati', () => {
    it('ogni misura social è larghezza × altezza', () => {
        for (const p of SOCIAL) for (const f of p.formati) expect(f.misura).toMatch(/^\d{3,4} × \d{3,4}$/);
    });
    it('leggiFormati scarta righe vuote e dati strani', () => {
        const f = leggiFormati({ voci: [{ id: 'a', voce: 'Slider', misura: '1920 × 800' }, { voce: '', misura: '' }, null, 'x'], note: 'Font Poppins' });
        expect(f.voci).toEqual([{ id: 'a', voce: 'Slider', misura: '1920 × 800' }]);
        expect(contaFormati(f)).toBe(2);
        expect(leggiFormati(undefined)).toEqual({ voci: [], note: '' });
    });
    it('perSalvare pulisce e firma', () => {
        const out = perSalvare({ voci: [{ id: 'a', voce: ' Logo ', misura: ' 400 × 400 ', nota: '  ' }, { id: 'b', voce: ' ', misura: '' }], note: ' x ' }, { id: 'u', name: 'Giada' }, new Date('2026-12-16T10:00:00Z'));
        expect(out).toEqual({ voci: [{ id: 'a', voce: 'Logo', misura: '400 × 400' }], note: 'x', updatedAt: '2026-12-16T10:00:00.000Z', updatedBy: 'u', updatedByName: 'Giada' });
    });
});
