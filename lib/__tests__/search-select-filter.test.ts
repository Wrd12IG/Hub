import { describe, expect, it } from 'vitest';
import { filtraVoce } from '@/lib/search-filter';

const v = (label: string, extra = '', id = 'abcDAL123') => `${label} ${extra} ␟${id}`;
describe('filtro del menu con ricerca', () => {
    it('solo le voci che contengono il testo, non le lettere sparse né l\'id', () => {
        expect(filtraVoce(v('DALLA LONGA'), 'dal')).toBe(1);
        expect(filtraVoce(v('DALMA FOR YOU'), 'dal')).toBe(1);
        expect(filtraVoce(v('DIGITALITIS'), 'dal')).toBe(0);
        expect(filtraVoce(v('WRDIGITAL'), 'dal')).toBe(0);
    });
    it('più parole, accenti, parole chiave e gruppo', () => {
        expect(filtraVoce(v('Caricamento banner sito web', 'Sito web'), 'banner web')).toBe(1);
        expect(filtraVoce(v('Accessibilità'), 'accessibilita')).toBe(1);
        expect(filtraVoce(v('Giada Morena', 'giada@wrdigital.it Amministratore'), 'wrdigital')).toBeGreaterThan(0);
        expect(filtraVoce(v('Ristorante Torre'), 'torre')).toBe(1);
        expect(filtraVoce(v('Nuova interfaccia'), 'faccia')).toBe(0.5);
        expect(filtraVoce(v('Qualsiasi'), '')).toBe(1);
    });
});
