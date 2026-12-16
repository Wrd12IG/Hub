import { describe, it, expect } from 'vitest';
import { buildNewClient } from '@/lib/nuovo-cliente';

describe('buildNewClient', () => {
    it('il sito diventa il primo sito e referente+backup diventano responsabili', () => {
        const c = buildNewClient({ name: ' Rossi Srl ', site: 'www.rossi.it/', email: '', profile: 'auto', referenteId: 'a', backupId: 'b' });
        expect(c).toEqual({ name: 'Rossi Srl', websiteUrl: 'https://www.rossi.it', sites: [{ id: 'main', url: 'https://www.rossi.it' }], kpiProfile: 'auto', socialManagerId: 'a', backupManagerId: 'b', managedBy: ['a', 'b'] });
    });
    it('senza campi facoltativi salva solo il nome', () => {
        expect(buildNewClient({ name: 'X', site: '', email: '', profile: null, referenteId: '', backupId: '' })).toEqual({ name: 'X', managedBy: [] });
    });
    it('backup uguale al referente non si duplica', () => {
        const c = buildNewClient({ name: 'X', site: '', email: 'a@b.it', profile: null, referenteId: 'a', backupId: 'a' });
        expect(c.managedBy).toEqual(['a']);
        expect(c.backupManagerId).toBeUndefined();
        expect(c.email).toBe('a@b.it');
    });
});
