import { describe, expect, it } from 'vitest';
import { accountDi, perAccount, aggiungiGiorni, chiuso, etichettaSettimana, giornoDi, giorniDelMese, grigliaMese, inRitardo, intervallo, lunediDi, nomeMese, nuovoContenuto, perGiorno, riepilogo, sigla, spostaMese, titoloDi } from '@/lib/contenuti';

describe('date del PED', () => {
    it('il giorno di pubblicazione vale con e senza ora', () => {
        expect(giornoDi('2026-12-09')).toBe('2026-12-09');
        expect(giornoDi(new Date(2026, 11, 9, 9, 30).toISOString())).toBe('2026-12-09');
        expect(giornoDi('')).toBeNull();
        expect(giornoDi('boh')).toBeNull();
    });
    it('mesi, settimane e griglia', () => {
        expect(giorniDelMese('2026-02')).toHaveLength(28);
        expect(spostaMese('2026-12', 1)).toBe('2027-01');
        expect(spostaMese('2026-01', -1)).toBe('2025-12');
        expect(lunediDi('2026-12-10')).toBe('2026-12-07');
        expect(lunediDi('2026-12-13')).toBe('2026-12-07');
        expect(aggiungiGiorni('2026-12-31', 1)).toBe('2027-01-01');
        const g = grigliaMese('2026-12');
        expect(g[0]).toBe('2026-11-30');
        expect(g.length % 7).toBe(0);
        expect(g[g.length - 1]).toBe('2027-01-03');
        expect(sigla('2026-12-10')).toBe('GIO');
        expect(nomeMese('2026-12')).toBe('dicembre 2026');
        expect(etichettaSettimana('2026-12-28')).toBe('28 dicembre – 3 gennaio 2027');
    });
    it("l'intervallo da leggere segue la vista", () => {
        expect(intervallo('mese', '2026-12', '2026-12-07')).toEqual({ da: '2026-12-01', a: '2027-01-01' });
        expect(intervallo('settimana', '2026-12', '2026-12-07')).toEqual({ da: '2026-12-07', a: '2026-12-14' });
        expect(intervallo('calendario', '2026-12', '2026-12-07')).toEqual({ da: '2026-11-30', a: '2027-01-04' });
    });
});

describe('contenuti', () => {
    const c = (p: any) => ({ clientId: 'a', status: 'Bozza', publicationDate: '2026-12-09', topic: '', focus: '', copy: '', ...p });
    it('per giorno, in ordine di ora e cliente', () => {
        const g = perGiorno([c({ clientId: 'b' }), c({ clientId: 'a' }), c({ publicationDate: '2026-12-10' })]);
        expect(g['2026-12-09'].map((x) => x.clientId)).toEqual(['a', 'b']);
        expect(g['2026-12-10']).toHaveLength(1);
    });
    it('riepilogo e ritardi', () => {
        const items = [c({ status: 'Pubblicato' }), c({ status: 'Bozza', publicationDate: '2026-12-01' }), c({ status: 'Bozza', publicationDate: '2026-12-20' }), c({ status: 'Spostato', publicationDate: '2026-12-01' })];
        expect(riepilogo(items, '2026-12-10', 'a dicembre')).toBe('4 contenuti a dicembre, 1 uscito, 2 da preparare, 1 in ritardo.');
        expect(riepilogo([], '2026-12-10', 'a dicembre')).toBe('Nessun contenuto a dicembre.');
        expect(inRitardo(items[1], '2026-12-10')).toBe(true);
        expect(inRitardo(items[3], '2026-12-10')).toBe(false);
        expect(chiuso('Completato')).toBe(true);
    });
    it('un contenuto nuovo è una bozza del giorno', () => {
        expect(nuovoContenuto('x', '2026-12-10')).toMatchObject({ clientId: 'x', status: 'Bozza', publicationDate: '2026-12-10', instagram: false });
    });
    it('il titolo è il focus, poi il topic, poi la caption', () => {
        expect(titoloDi({ topic: 'Auto nuove', focus: 'Nissan Juke', copy: '' })).toBe('Nissan Juke');
        expect(titoloDi({ topic: 'Auto nuove', focus: '', copy: '' })).toBe('Auto nuove');
        expect(titoloDi({ topic: '', focus: '', copy: '' })).toBe('Senza titolo');
    });
});

describe('per account', () => {
    const esiste = (id: string) => ['g', 'v', 'r'].includes(id);
    it("l'account è il social media manager, poi il primo responsabile che esiste", () => {
        expect(accountDi({ socialManagerId: 'g', managedBy: ['v'] }, esiste)).toBe('g');
        expect(accountDi({ socialManagerId: 'sparito', managedBy: ['x', 'v'] }, esiste)).toBe('v');
        expect(accountDi({ managedBy: [] }, esiste)).toBeNull();
        expect(accountDi(undefined, esiste)).toBeNull();
    });
    it('raggruppa: prima io, poi per nome, senza account in fondo', () => {
        const acc: Record<string, string | null> = { a: 'v', b: 'g', c: null, d: 'r' };
        const nomi: Record<string, string> = { g: 'Giada', v: 'Valentina', r: 'Rebecca' };
        const out = perAccount([{ clientId: 'a' }, { clientId: 'b' }, { clientId: 'c' }, { clientId: 'd' }, { clientId: 'a' }], (id) => acc[id], (id) => nomi[id], 'v');
        expect(out.map((x) => x.accountId)).toEqual(['v', 'g', 'r', null]);
        expect(out[0].items).toHaveLength(2);
    });
    it('la settimana per account legge la settimana', () => {
        expect(intervallo('account', '2026-12', '2026-12-07')).toEqual({ da: '2026-12-07', a: '2026-12-14' });
    });
});
