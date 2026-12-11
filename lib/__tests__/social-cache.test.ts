import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/firebase-admin', () => ({ adminDb: {} }));
import { SOCIAL_FRESH_MS, SOCIAL_STALE_MAX_MS, socialCacheKey, socialCacheState } from '@/lib/social-cache';

describe('social-cache', () => {
    it('chiave con soli caratteri ammessi', () => {
        expect(socialCacheKey('facebook', '1234/5:6', '2026-12-01_2026-12-10')).toBe('soc1_facebook_1234-5-6_2026-12-01_2026-12-10');
    });
    it('stato della copia secondo l\'età', () => {
        const now = Date.parse('2026-12-10T12:00:00Z');
        expect(socialCacheState(new Date(now - 60_000).toISOString(), now)).toBe('fresh');
        expect(socialCacheState(new Date(now - SOCIAL_FRESH_MS - 1).toISOString(), now)).toBe('stale');
        expect(socialCacheState(new Date(now - SOCIAL_STALE_MAX_MS - 1).toISOString(), now)).toBe('expired');
        expect(socialCacheState(undefined, now)).toBe('expired');
    });
});
