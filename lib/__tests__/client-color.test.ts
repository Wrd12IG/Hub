import { describe, expect, it } from 'vitest';
import { CLIENT_PALETTE, clientColor } from '@/lib/client-color';

describe('clientColor', () => {
    it('usa il colore scelto nella scheda cliente', () => {
        expect(clientColor({ id: 'x', color: '#123456' })).toBe('#123456');
    });
    it('senza colore ne ricava uno fisso dalla tavolozza, sempre lo stesso per lo stesso cliente', () => {
        const a = clientColor({ id: 'abc' });
        expect(CLIENT_PALETTE).toContain(a);
        expect(clientColor({ id: 'abc' })).toBe(a);
        expect(clientColor({ id: 'abc', color: 'rosso' })).toBe(a);
    });
    it('senza cliente niente colore', () => {
        expect(clientColor(undefined)).toBeUndefined();
    });
    it('clienti diversi si distribuiscono sulla tavolozza', () => {
        const ids = Array.from({ length: 60 }, (_, i) => `cliente-${i}`);
        expect(new Set(ids.map((id) => clientColor({ id }))).size).toBeGreaterThan(8);
    });
});
