import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE, isDefaultPalette, normalizePalette, userPalette } from '@/lib/palette';

describe('palette', () => {
    it('la tavolozza di base non ha doppioni', () => {
        expect(new Set(DEFAULT_PALETTE.map((c) => c.toLowerCase())).size).toBe(DEFAULT_PALETTE.length);
    });
    it('normalizza: solo hex validi, minuscoli, senza doppioni, max 10', () => {
        expect(normalizePalette(['#FFAA00', 'rosso', '#ffaa00', '#123', '#abcdef'])).toEqual(['#ffaa00', '#abcdef']);
        expect(normalizePalette(Array.from({ length: 12 }, (_, i) => `#0000${i.toString(16).padStart(2, '0')}`)).length).toBe(10);
        expect(normalizePalette(undefined)).toEqual([]);
    });
    it('chi non ha una palette sua vede quella di base', () => {
        expect(userPalette(null)).toEqual(DEFAULT_PALETTE.map((c) => c.toLowerCase()));
        expect(userPalette({ colorPalette: ['#111111'] })).toEqual(['#111111']);
        expect(userPalette({ colorPalette: ['niente'] })).toEqual(DEFAULT_PALETTE.map((c) => c.toLowerCase()));
    });
    it('riconosce la tavolozza di base', () => {
        expect(isDefaultPalette(DEFAULT_PALETTE)).toBe(true);
        expect(isDefaultPalette(['#111111'])).toBe(false);
    });
});
