import { describe, expect, it } from 'vitest';
import { activityCategoryOf, groupByCategory } from '@/lib/activity-categories';

describe('activity-categories', () => {
    it('senza area → Altro', () => {
        expect(activityCategoryOf({ category: ' ' })).toBe('Altro');
        expect(activityCategoryOf({ category: 'Social' })).toBe('Social');
    });
    it('raggruppa nell\'ordine delle aree, Altro in fondo', () => {
        const g = groupByCategory([
            { name: 'Montaggio video', category: 'Grafica e video' }, { name: 'Call Cliente' },
            { name: 'POP-UP', category: 'Sito web' }, { name: 'Banner', category: 'Sito web' }, { name: 'Varie', category: 'Nuova area' },
        ]);
        expect(g.map((x) => x.category)).toEqual(['Sito web', 'Grafica e video', 'Nuova area', 'Altro']);
        expect(g[0].items.map((x) => x.name)).toEqual(['Banner', 'POP-UP']);
    });
});
