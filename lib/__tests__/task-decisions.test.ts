import { describe, expect, it } from 'vitest';
import { approvalAttachment, availableDecisions, needsAttachmentToSend, rejectionUpdate } from '@/lib/task-decisions';

const staff = { canApprove: false, isAdmin: false };
const pm = { canApprove: true, isAdmin: false };
const admin = { canApprove: true, isAdmin: true };

describe('availableDecisions', () => {
    it('chi lavora può solo mandare in approvazione; chi approva anche al cliente', () => {
        expect(availableDecisions({ status: 'Da Fare' }, staff)).toEqual(['send-approval']);
        expect(availableDecisions({ status: 'In Lavorazione' }, pm)).toEqual(['send-approval', 'send-client']);
    });
    it('in approvazione: approva/rifiuta solo a chi può; dall\'interna si può passare al cliente', () => {
        expect(availableDecisions({ status: 'In Approvazione' }, staff)).toEqual([]);
        expect(availableDecisions({ status: 'In Approvazione' }, pm)).toEqual(['send-client', 'approve', 'reject']);
        expect(availableDecisions({ status: 'In Approvazione Cliente' }, pm)).toEqual(['approve', 'reject']);
    });
    it('chiuso: niente, tranne eliminare per l\'amministratore', () => {
        expect(availableDecisions({ status: 'Approvato' }, pm)).toEqual([]);
        expect(availableDecisions({ status: 'Approvato' }, admin)).toEqual(['delete']);
        expect(availableDecisions({ status: 'Da Fare' }, admin)).toEqual(['send-approval', 'send-client', 'delete']);
    });
});

describe('needsAttachmentToSend', () => {
    it('serve un allegato salvo esenzione', () => {
        expect(needsAttachmentToSend({ attachments: [] })).toBe(true);
        expect(needsAttachmentToSend({ attachments: [{ url: 'https://x', filename: 'x', date: '' }] })).toBe(false);
        expect(needsAttachmentToSend({ attachments: [], skipAttachmentOnApproval: true })).toBe(false);
    });
});

describe('approvalAttachment', () => {
    const at = new Date('2026-12-02T10:00:00Z');
    it('accetta solo http(s) e ricava il nome dall\'indirizzo', () => {
        expect(approvalAttachment('ciao', undefined, 'u1', at)).toBeNull();
        const a = approvalAttachment(' https://drive.google.com/file/d/abc/view ', '', 'u1', at)!;
        expect(a).toMatchObject({ url: 'https://drive.google.com/file/d/abc/view', filename: 'view', documentType: 'Approvazione', userId: 'u1', version: 1 });
        expect(approvalAttachment('https://x.it', 'Bozza v2', 'u1', at)!.filename).toBe('Bozza v2');
    });
});

describe('rejectionUpdate', () => {
    it('torna in Da Fare, toglie gli allegati di approvazione e conta la rilavorazione', () => {
        const u = rejectionUpdate({ attachments: [{ url: 'a', filename: 'a', date: '', documentType: 'Approvazione' }, { url: 'b', filename: 'b', date: '' }], reworkCount: 1 }, '  troppo piccolo ', '2026-12-10');
        expect(u).toEqual({ status: 'Da Fare', rejectionReason: 'troppo piccolo', attachments: [{ url: 'b', filename: 'b', date: '' }], reworkCount: 2, dueDate: '2026-12-10' });
        expect(rejectionUpdate({}, 'x').reworkCount).toBe(1);
        expect(rejectionUpdate({}, 'x')).not.toHaveProperty('dueDate');
    });
});
