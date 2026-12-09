import { describe, expect, it } from 'vitest';
import { SEZIONI, sezioneDa, sezioniPer } from '../scheda-sezioni';

describe('sezioni della scheda cliente', () => {
    it('grafica e contenuti non vedono le sezioni dei report', () => {
        expect(sezioniPer({ noReports: true }).map((s) => s.id)).toEqual(['risultati', 'contenuti', 'lavoro', 'ai', 'setup']);
        expect(sezioniPer({ noReports: false })).toHaveLength(SEZIONI.length);
    });
    it('sezione sconosciuta → Risultati', () => {
        expect(sezioneDa('boh', SEZIONI).id).toBe('risultati');
        expect(sezioneDa('campagne', SEZIONI).id).toBe('campagne');
    });
    it('tutte le parti della scheda classica hanno una casa', () => {
        const parts = SEZIONI.flatMap((s) => s.classic);
        for (const p of ['overview', 'intelligence', 'campaigns', 'mediaplan', 'settings']) expect(parts).toContain(p);
    });
    it('collegato: Instagram da Windsor', () => {
        const ig = SEZIONI.find((s) => s.id === 'social')!.strumenti.find((t) => t.label === 'Instagram')!;
        expect(ig.connected!({ windsorAccounts: { instagram: '1' } })).toBe(true);
        expect(ig.connected!({})).toBe(false);
    });
    it('Clarity: apre il progetto se c\'è, altrimenti il Setup', () => {
        const cl = SEZIONI.find((s) => s.id === 'sito')!.strumenti.find((t) => t.label === 'Clarity')!;
        expect(cl.href('X', { clarityProjectId: 'abc' })).toContain('/projects/view/abc/');
        expect(cl.href('X', {})).toBe('/clienti/X?sezione=setup');
    });
});
