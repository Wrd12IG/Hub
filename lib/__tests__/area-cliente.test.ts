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

import { numeriChiave, prossimiContenuti, saluto } from '@/lib/area-cliente';

describe('home dell\'area cliente', () => {
    it('un numero per canale, con il costo per la pubblicità', () => {
        const c = canaliCliente([
            p('facebook', { spend: 2756.64, leads: 69 }, { spend: 2765.62, leads: 324 }),
            p('ga4', { sessions: 23041, active_users: 18012, conversions: 5374 }, { sessions: 19679, active_users: 14852, conversions: 5454 }),
        ]);
        const n = numeriChiave(c);
        expect(n.map((x) => x.titolo)).toEqual(['Lead da Facebook e Instagram', 'Visite al sito']);
        expect(n[0].numero.value).toBe(69);
        expect(n[0].costo?.value).toBe(39.95);
        expect(n[1].costo).toBeNull();
    });
    it('prossimi contenuti: da oggi a 14 giorni, senza i pubblicati', () => {
        const oggi = new Date(2026, 11, 9, 15);
        const items = [
            { publicationDate: '2026-12-08', status: 'Programmato' },
            { publicationDate: '2026-12-12T10:00:00', status: 'Programmato' },
            { publicationDate: '2026-12-09', status: 'In Approvazione' },
            { publicationDate: '2026-12-10', status: 'Pubblicato' },
            { publicationDate: '2026-12-30', status: 'Programmato' },
            { publicationDate: null, status: 'Programmato' },
        ];
        expect(prossimiContenuti(items, oggi).map((i) => i.publicationDate)).toEqual(['2026-12-09', '2026-12-12T10:00:00']);
    });
    it('saluto secondo l\'ora', () => {
        expect(saluto(9)).toBe('Buongiorno');
        expect(saluto(15)).toBe('Buon pomeriggio');
        expect(saluto(20)).toBe('Buonasera');
    });
});

import { serieCanale, fraseRiepilogo } from '@/lib/area-cliente';

describe('home: serie e frase', () => {
    it('somma i giorni fra gli account e li ordina', () => {
        const ps = [
            { platform: 'facebook', connected: true, rows: [{}], daily: [{ date: '2026-12-02', leads: 2 }, { date: '2026-12-01', leads: 1 }] },
            { platform: 'facebook', connected: true, rows: [{}], daily: [{ date: '2026-12-02', leads: 3 }] },
        ] as any;
        expect(serieCanale(ps, 'meta')).toEqual([1, 5]);
        expect(serieCanale(ps, 'google')).toEqual([]);
    });
    it('frase di riepilogo', () => {
        const c = canaliCliente([
            p('facebook', { spend: 2756.64, leads: 69 }, { spend: 2765.62, leads: 324 }),
            p('google_ads', { cost: 5207.49, conversions: 298.8 }, { cost: 5220.25, conversions: 349.8 }),
            p('ga4', { sessions: 23041, active_users: 18012, conversions: 5374 }, { sessions: 19679, active_users: 14852, conversions: 5454 }),
        ]);
        expect(fraseRiepilogo(numeriChiave(c))).toBe('Negli ultimi 30 giorni: 69 lead da Facebook e Instagram, 299 conversioni da Google e 23.041 visite al sito.');
        expect(fraseRiepilogo([])).toBeNull();
    });
});

describe('home: canali senza risultato', () => {
    it('Meta senza lead non compare fra i numeri chiave', () => {
        const c = canaliCliente([
            p('facebook', { spend: 120 }, { spend: 100 }),
            p('google_ads', { cost: 200, conversions: 415 }, { cost: 210, conversions: 422 }),
        ]);
        expect(numeriChiave(c).map((n) => n.canale)).toEqual(['google']);
    });
});
