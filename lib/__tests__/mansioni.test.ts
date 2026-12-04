import { describe, expect, it } from 'vitest';
import { changesFor, isVideoFormat, mansioneOf, myClientIds, productionQueue, whenLabel, type ProductionItem } from '../mansioni';

const item = (p: Partial<ProductionItem>): ProductionItem => ({
    id: 'x', clientId: 'c1', topic: 't', format: 'Post', publicationDate: '2026-12-05', status: 'Da fare',
    hasMedia: false, hasVideo: false, hasCopy: true, approval: null, comment: null, taskIds: [], ...p,
});

describe('mansioni', () => {
    it('mansioneOf accetta solo le tre mansioni', () => {
        expect(mansioneOf({ mansione: 'Account' })).toBe('Account');
        expect(mansioneOf({ mansione: 'Grafico' })).toBeNull();
        expect(mansioneOf(null)).toBeNull();
    });
    it('i clienti seguiti: responsabile o social manager, non il backup', () => {
        const ids = myClientIds([{ id: 'a', managedBy: ['u'] }, { id: 'b', socialManagerId: 'u' }, { id: 'c', backupManagerId: 'u' }, { id: 'd', managedBy: ['z'] }], 'u');
        expect([...ids].sort()).toEqual(['a', 'b']);
    });
    it('video vs grafica', () => {
        expect(isVideoFormat('Reel')).toBe(true);
        expect(isVideoFormat('Carosello')).toBe(false);
    });
    it('coda di produzione: 14 giorni, solo la propria parte mancante, senza le modifiche', () => {
        const items = [
            item({ id: 'post', format: 'Post' }),
            item({ id: 'reel', format: 'Reel', hasMedia: true }),
            item({ id: 'fatto', format: 'Post', hasMedia: true }),
            item({ id: 'lontano', publicationDate: '2026-12-30' }),
            item({ id: 'passato', publicationDate: '2026-12-01' }),
            item({ id: 'mod', approval: 'changes' }),
        ];
        expect(productionQueue(items, 'Graphic designer', '2026-12-04').map((i) => i.id)).toEqual(['post']);
        expect(productionQueue(items, 'Content creator', '2026-12-04').map((i) => i.id)).toEqual(['reel']);
        expect(changesFor(items, 'Graphic designer').map((i) => i.id)).toEqual(['mod']);
        expect(changesFor(items, 'Content creator')).toEqual([]);
    });
    it('whenLabel', () => {
        expect(whenLabel('2026-12-04', '2026-12-04')).toBe('oggi');
        expect(whenLabel('2026-12-05', '2026-12-04')).toBe('domani');
        expect(whenLabel('2026-12-09', '2026-12-04')).toBe('tra 5 giorni');
    });
});
