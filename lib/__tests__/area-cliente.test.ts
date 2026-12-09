import { describe, it, expect } from 'vitest';
import { canaliCliente, variazione, formatNumero, mesiCommento } from '@/lib/area-cliente';

const p = (platform: string, now: Record<string, number>, prev: Record<string, number>) =>
    ({ platform, connected: true, rows: [now], previousRows: [prev], daily: [] }) as any;

describe('area cliente: numeri per canale', () => {
    it('Meta e Google hanno ciascuno la sua spesa e il suo costo per risultato', () => {
        const c = canaliCliente([
            p('facebook', { spend: 2756.64, leads: 69 }, { spend: 2765.62, leads: 324 }),
            p('google_ads', { cost: 5207.49, conversions: 298.8 }, { cost: 5220.25, conversions: 349.8 }),
        ]);
        expect(c.map((x) => x.id)).toEqual(['meta', 'google']);
        expect(c[0].numeri[2].value).toBe(39.95);
        expect(c[1].numeri[0].value).toBe(5207.49);
        expect(c[1].numeri[1].value).toBe(299);
    });
    it('canali non collegati non compaiono', () => {
        expect(canaliCliente([{ platform: 'facebook', connected: false, rows: [] } as any])).toEqual([]);
        expect(canaliCliente(null)).toEqual([]);
    });
    it('variazione e formati', () => {
        expect(Math.round(variazione({ label: 'Lead', value: 69, previous: 324 })!)).toBe(-79);
        expect(variazione({ label: 'Lead', value: 5, previous: 0 })).toBeNull();
        expect(formatNumero(39.95, 'euro')).toBe('39,95 €');
        expect(formatNumero(2756.64, 'euro')).toBe('2.757 €');
    });
    it('commento: mese in corso, poi quello prima', () => {
        expect(mesiCommento(new Date(2026, 11, 9))).toEqual(['2026-12', '2026-11']);
        expect(mesiCommento(new Date(2027, 0, 5))).toEqual(['2027-01', '2026-12']);
    });
});
