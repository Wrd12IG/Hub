import { describe, expect, it } from 'vitest';
import { consegnaEmail, consegneDelCliente, filesOf } from '@/lib/consegne';

const now = new Date('2026-12-14T10:00:00Z');
const base = { clientId: 'c', priority: 'Media', estimatedDuration: 60, timeSpent: 0 } as const;

describe('consegneDelCliente', () => {
    it('mostra prima le consegne da approvare, poi le approvate recenti; ignora i task senza brief e i post', () => {
        const items = consegneDelCliente([
            { ...base, id: 'a', title: 'Landing', status: 'In Approvazione Cliente', briefId: 'b1', isPost: false, deliverySentAt: '2026-12-13T09:00:00Z', attachments: [{ name: 'bozza.pdf', url: 'https://x/b.pdf' } as any] },
            { ...base, id: 'b', title: 'Volantino', status: 'Approvato', briefId: 'b1', isPost: false, statusChangedAt: '2026-12-01T09:00:00Z' },
            { ...base, id: 'c', title: 'Vecchio', status: 'Approvato', briefId: 'b1', isPost: false, statusChangedAt: '2026-08-01T09:00:00Z' },
            { ...base, id: 'd', title: 'Senza brief', status: 'In Approvazione Cliente' },
            { ...base, id: 'e', title: 'In lavoro', status: 'In Lavorazione', briefId: 'b1', isPost: false },
        ] as any, { b1: 'Promo Natale' }, now);
        expect(items.map((i) => [i.taskId, i.status])).toEqual([['a', 'da-approvare'], ['b', 'approvata']]);
        expect(items[0]).toMatchObject({ briefTitle: 'Promo Natale', files: [{ name: 'bozza.pdf', url: 'https://x/b.pdf' }] });
    });
    it('tiene solo i file con un indirizzo http(s)', () => {
        expect(filesOf([{ name: 'a', url: 'https://x' } as any, { name: 'b', url: 'nas://x' } as any])).toEqual([{ name: 'a', url: 'https://x' }]);
    });
});

describe('consegnaEmail', () => {
    it('in prova lo dice nell\'oggetto e a chi arriverebbe, ed esegue l\'escape dei testi', () => {
        const m = consegnaEmail({ taskTitle: 'Landing <promo>', briefTitle: 'Natale', clientName: 'Acme', link: 'https://hub/x', files: [], prova: { destinatari: ['a@acme.it'] } });
        expect(m.subject).toBe('[Prova] È pronto: Landing <promo>');
        expect(m.html).toContain('a@acme.it');
        expect(m.html).toContain('Landing &lt;promo&gt;');
        expect(consegnaEmail({ taskTitle: 'X', briefTitle: '', clientName: 'Acme', link: 'https://hub/x', files: [] }).subject).toBe('È pronto: X');
    });
});
