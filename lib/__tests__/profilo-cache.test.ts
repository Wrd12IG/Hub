import { describe, expect, it } from 'vitest';
import { cancellaProfili, leggiProfilo, scriviProfilo } from '@/lib/profilo-cache';

function mem(): Storage {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), key: (i) => Array.from(m.keys())[i] ?? null, get length() { return m.size; }, clear: () => m.clear() } as Storage;
}

describe('profilo-cache', () => {
    it('scrive e rilegge per lo stesso utente', () => {
        const s = mem();
        scriviProfilo('u1', { id: 'u1', name: 'Giada' }, { admin: true }, null, 1000, s);
        expect(leggiProfilo('u1', 2000, s)?.profile).toEqual({ id: 'u1', name: 'Giada' });
        expect(leggiProfilo('u2', 2000, s)).toBeNull();
    });
    it('scaduta o utente inattivo → niente copia', () => {
        const s = mem();
        scriviProfilo('u1', { id: 'u1' }, {}, null, 0, s);
        expect(leggiProfilo('u1', 15 * 24 * 3600 * 1000, s)).toBeNull();
        scriviProfilo('u2', { id: 'u2', status: 'Inattivo' }, {}, null, 0, s);
        expect(leggiProfilo('u2', 1, s)).toBeNull();
    });
    it('all\'uscita si cancellano', () => {
        const s = mem();
        scriviProfilo('u1', { id: 'u1' }, {}, null, 0, s); s.setItem('altro', 'x');
        cancellaProfili(s);
        expect(leggiProfilo('u1', 1, s)).toBeNull();
        expect(s.getItem('altro')).toBe('x');
    });
});
