import { describe, it, expect } from 'vitest';
import { campaignsFromRows } from '../reporting';

describe('campaignsFromRows', () => {
    it('somma le righe della stessa campagna e ordina dalla più costosa', () => {
        const out = campaignsFromRows([
            { campaign: 'B', spend: 10, actions_lead: 1, clicks: 5, impressions: 100 },
            { campaign: 'A', spend: 50.555, actions_lead: 2, clicks: 7, impressions: 300 },
            { campaign: 'B', spend: 15, actions_lead: 0, clicks: 3, impressions: 50 },
            { campaign: 'Zero', spend: 0, actions_lead: 0, clicks: 0, impressions: 10 },
        ]);
        expect(out.map((c) => c.name)).toEqual(['A', 'B']);
        expect(out[0].spend).toBe(50.56);
        expect(out[1]).toMatchObject({ spend: 25, leads: 1, clicks: 8, impressions: 150 });
    });
});
