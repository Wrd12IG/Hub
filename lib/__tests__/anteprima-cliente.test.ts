import { describe, it, expect } from 'vitest';
import { utenteVisto } from '@/lib/anteprima-cliente';

describe('anteprima come cliente', () => {
    const admin = { id: 'a', role: 'Amministratore' };
    it('un amministratore in anteprima diventa Cliente del cliente scelto', () => {
        expect(utenteVisto(admin, 'c1')).toEqual({ id: 'a', role: 'Cliente', clientId: 'c1' });
    });
    it('senza anteprima non cambia niente', () => {
        expect(utenteVisto(admin, null)).toBe(admin);
    });
    it('chi non è amministratore non può usarla', () => {
        const account = { id: 'b', role: 'Account' };
        expect(utenteVisto(account, 'c1')).toBe(account);
        expect(utenteVisto(null, 'c1')).toBeNull();
    });
});
