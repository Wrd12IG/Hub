import { describe, expect, it } from 'vitest';
import { parseProvenienzaCsv, sourceOf } from '@/lib/dealer-kpi/import-csv';

const CSV = `Mese;Fonte;Lead;Con preventivo;Contratti;Conversione %
2026-11;DWS (sito del concessionario);48;23;18;38
2026-11;AutoScout24;42;2;2;5
2026-11;WhatsApp;5;2;2;40
2026-11;Telefonate;15;2;1;7
2026-11;Altre richieste online (casa madre e portali);87;14;2;2

Fonte;Campagna;Lead;Con preventivo;Contratti;Conversione %
AutoScout24;Ricezione Mail da AS24;36;2;2;6
DWS (sito del concessionario);"DWS_PROMO_Sandero Streetway mobilit&agrave; inclusiva gpl";1;0;0;0
`;

describe('CSV provenienza lead', () => {
    it('fonti del gestionale → provenienze dell\'Hub', () => {
        expect(sourceOf('DWS (sito del concessionario)')).toBe('Sito');
        expect(sourceOf('AutoScout24')).toBe('Portali');
        expect(sourceOf('Altre richieste online (casa madre e portali)')).toBe('Portali');
        expect(sourceOf('WhatsApp')).toBe('WhatsApp');
        expect(sourceOf('Telefonate')).toBe('Telefono');
    });
    it('un mese con totali per provenienza e il dettaglio per campagna', () => {
        const { months, warnings } = parseProvenienzaCsv(CSV, 'provenienza-lead.csv');
        expect(warnings).toEqual([]);
        expect(months).toHaveLength(1);
        const m = months[0];
        expect(m.month).toBe('2026-11');
        expect(m.origin).toBe('import');
        expect(m.totals.byType).toMatchObject({ lead: 197, preventivo: 43, vendita: 25, appuntamento: 0 });
        expect(m.totals.bySource.lead).toMatchObject({ Sito: 48, Portali: 129, WhatsApp: 5, Telefono: 15 });
        expect(m.campaigns?.[0]).toMatchObject({ campaign: 'Ricezione Mail da AS24', lead: 36, source: 'Portali' });
        expect(m.campaigns?.[1].campaign).toBe('DWS_PROMO_Sandero Streetway mobilità inclusiva gpl');
    });
});
