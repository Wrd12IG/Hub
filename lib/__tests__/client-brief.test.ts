import { describe, it, expect } from 'vitest';
import { parseClientBrief, buildClientBrief } from '../client-brief';

describe('parseClientBrief', () => {
    it('titolo e richiesta obbligatori', () => {
        expect(parseClientBrief({ title: ' ', request: 'x' }).ok).toBe(false);
        expect(parseClientBrief({ title: 'x', request: '' }).ok).toBe(false);
        expect(parseClientBrief(undefined).ok).toBe(false);
    });
    it('valido, con scadenza solo se yyyy-MM-dd', () => {
        const r = parseClientBrief({ title: ' Video ', request: ' Serve un reel ', deadline: '2026-11-30' }) as any;
        expect(r.value).toEqual({ title: 'Video', request: 'Serve un reel', deadline: '2026-11-30', references: undefined });
        expect((parseClientBrief({ title: 'a', request: 'b', deadline: '30/11/2026' }) as any).value.deadline).toBeUndefined();
    });
    it('testi troppo lunghi tagliati', () => expect((parseClientBrief({ title: 'a'.repeat(500), request: 'b'.repeat(9000) }) as any).value.request.length).toBe(4000));
});

describe('buildClientBrief', () => {
    it('nasce Inviato, per il cliente giusto, firmato da chi lo invia', () => {
        const b = buildClientBrief({ title: 'T', request: 'R', deadline: '2026-11-30' }, { clientId: 'c1', clientName: 'ACME', userId: 'u1', userName: 'Mario', now: new Date('2026-10-22T10:00:00Z') });
        expect(b).toMatchObject({ clientId: 'c1', projectName: 'ACME', title: 'T', contactPerson: 'Mario', status: 'Inviato', createdBy: 'u1', deadline: '2026-11-30', selectedServiceIds: [] });
    });
});

describe('brief del cliente dettagliato', () => {
    it('legge i campi facoltativi, il budget e i servizi validi', () => {
        const r = parseClientBrief({
            title: 'Reel', request: 'Lancio', toneOfVoice: ' amichevole ', keyMessages: '', budget: '1.500,50'.replace('.', ''),
            serviceIds: ['s1', 's1', 'bad id!', 7, 's2'], publishingPlatforms: 'Instagram', revisionCount: '9',
        }) as any;
        expect(r.ok).toBe(true);
        expect(r.value.toneOfVoice).toBe('amichevole');
        expect(r.value.keyMessages).toBeUndefined();
        expect(r.value.budget).toBe(1500.5);
        expect(r.value.serviceIds).toEqual(['s1', 's2']);
        expect(r.value.revisionCount).toBeUndefined();
    });
    it('budget non valido o zero → assente', () => {
        expect((parseClientBrief({ title: 'a', request: 'b', budget: 'tanti' }) as any).value.budget).toBeUndefined();
        expect((parseClientBrief({ title: 'a', request: 'b', budget: 0 }) as any).value.budget).toBeUndefined();
    });
    it('il documento porta i campi compilati e il referente indicato', () => {
        const b = buildClientBrief({ title: 'T', request: 'R', contactPerson: 'Anna', toneOfVoice: 'formale', serviceIds: ['s1'], budget: 300 },
            { clientId: 'c1', clientName: 'ACME', userId: 'u1', userName: 'Mario', now: new Date('2026-12-11T10:00:00Z') }) as any;
        expect(b).toMatchObject({ contactPerson: 'Anna', toneOfVoice: 'formale', selectedServiceIds: ['s1'], budget: 300 });
        expect('revisionCount' in b).toBe(false);
        expect('keyMessages' in b).toBe(false);
    });
});
