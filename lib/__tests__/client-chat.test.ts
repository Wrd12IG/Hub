import { describe, it, expect } from 'vitest';
import { clientChatId, membriChatCliente, testoMessaggio } from '@/lib/client-chat';

describe('chat cliente', () => {
    it('id fisso per cliente', () => expect(clientChatId('abc')).toBe('clientchat-abc'));
    it('membri: utenti del cliente, referente e managedBy, senza doppioni, tenendo chi c\'era', () => {
        expect(membriChatCliente({ socialManagerId: 'val', managedBy: ['gia', 'val'] }, ['cli1'], ['vecchio'])).toEqual(['vecchio', 'cli1', 'val', 'gia']);
        expect(membriChatCliente({ managedBy: [] }, ['cli1'])).toEqual(['cli1']);
    });
    it('testo del messaggio', () => {
        expect(testoMessaggio('  ciao  ')).toEqual({ text: 'ciao' });
        expect(testoMessaggio('   ')).toEqual({ error: 'Scrivi un messaggio.' });
        expect('error' in testoMessaggio('x'.repeat(4001))).toBe(true);
    });
});
