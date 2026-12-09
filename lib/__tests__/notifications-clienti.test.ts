import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/firebase', () => ({ db: {} }));
import { shouldEmailUser } from '../notifications';

describe('mail delle notifiche', () => {
    it('ai clienti non arrivano mail sui task', () => {
        expect(shouldEmailUser({ role: 'Cliente' } as any, 'task')).toBe(false);
        expect(shouldEmailUser({ role: 'Project Manager' } as any, 'task')).toBe(true);
        expect(shouldEmailUser({ role: 'Cliente' } as any, 'editorial')).toBe(true);
    });
});
