import { describe, it, expect } from 'vitest';
import { spiegazione, GLOSSARIO } from '@/lib/glossario';
import { PLATFORM_DEFS } from '@/lib/report-metrics';

describe('spiegazioni delle voci dei report', () => {
    it.each([
        ['CTR %', 'CTR (tasso di clic)'],
        ['CPC €', 'CPC (costo per clic)'],
        ['Spesa €', 'Spesa'],
        ['Costo per lead Meta', 'Costo per risultato'],
        ['Costo per lead (Google + Meta)', 'Costo per risultato'],
        ['Costo per prenotazione', 'Costo per risultato'],
        ['Impression (Meta + Google Ads)', 'Impression'],
        ['Mi piace organici', 'Mi piace'],
        ['Follower LinkedIn', 'Follower'],
        ['Click → lead %', 'Da clic a lead'],
        ['Posizione media', 'Posizione media'],
        ['Sessioni sito', 'Sessioni'],
        ['Reach', 'Copertura (reach)'],
    ])('«%s» → %s', (label, titolo) => {
        expect(spiegazione(label)?.titolo).toBe(titolo);
    });

    it('niente spiegazione per etichette che non sono metriche', () => {
        expect(spiegazione('Nome Campagna')).toBeNull();
        expect(spiegazione('')).toBeNull();
        expect(spiegazione(undefined)).toBeNull();
    });

    it('ogni metrica dei report piattaforma ha una spiegazione', () => {
        const senza = Object.values(PLATFORM_DEFS).flatMap((d) => d.metrics.map((m) => m.label)).filter((l) => !spiegazione(l));
        expect(senza).toEqual([]);
    });

    it('nessun nome è usato da due voci', () => {
        const visti = new Map<string, string>();
        for (const v of GLOSSARIO) for (const n of v.nomi) {
            expect(visti.get(n), `«${n}» in ${visti.get(n)} e ${v.titolo}`).toBeUndefined();
            visti.set(n, v.titolo);
        }
    });
});
