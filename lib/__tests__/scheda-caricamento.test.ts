import { describe, it, expect } from 'vitest';

import { loadingMessage, SLOW_AFTER_S } from '@/lib/scheda-caricamento';

describe('nota di caricamento nella scheda', () => {
    it('all\'inizio dice che sta caricando', () => {
        const m = loadingMessage('Facebook', 0);
        expect(m.title).toBe('Sto caricando Facebook…');
        expect(m.slow).toBe(false);
    });
    it('dopo qualche secondo mostra i secondi', () => {
        expect(loadingMessage('Facebook', 5).detail).toContain('5 s');
    });
    it('quando ci mette troppo lo dice e propone di riprovare', () => {
        const m = loadingMessage('Facebook', SLOW_AFTER_S);
        expect(m.slow).toBe(true);
        expect(m.title).toBe('Sto ancora caricando Facebook');
        expect(m.detail).toContain('riprovare');
    });
});
