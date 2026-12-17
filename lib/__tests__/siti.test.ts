import { describe, it, expect } from 'vitest';
import { daControllare, leggiGestione, sitoNostro } from '@/lib/siti';
describe('gestione del sito', () => {
    it('legge solo i valori noti', () => {
        expect(leggiGestione('gestito')).toBe('gestito');
        expect(leggiGestione('boh')).toBeNull();
        expect(leggiGestione(undefined)).toBeNull();
    });
    it('nostri = fatti o gestiti; il controllo salta solo i non nostri', () => {
        expect(sitoNostro('realizzato')).toBe(true);
        expect(sitoNostro(null)).toBe(false);
        expect(daControllare('no')).toBe(false);
        expect(daControllare(null)).toBe(true);
    });
});
