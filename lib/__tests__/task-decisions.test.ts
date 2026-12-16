import { describe, expect, it } from 'vitest';
import { approvalAttachment, approvalLink, availableDecisions, needsAttachmentToSend, rejectionOf, rejectionUpdate } from '@/lib/task-decisions';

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
        expect(approvalAttachment('https://x.it', '', 'u1', at)!.filename).toBe('x.it');
    });
    it('accetta i percorsi del NAS e ne ricava il nome della cartella', () => {
        const a = approvalAttachment('smb://WRD-NAS._smb._tcp.local/Archivio/QUACQUARELLI/_in approvazione/Captur GPL Dicembre', '', 'u1', at)!;
        expect(a.url).toBe('smb://WRD-NAS._smb._tcp.local/Archivio/QUACQUARELLI/_in%20approvazione/Captur%20GPL%20Dicembre');
        expect(a.filename).toBe('Captur GPL Dicembre');
    });
    it('approvalLink: NAS, Windows e link già codificati', () => {
        expect(approvalLink('smb://NAS/a%20b/c d')).toBe('smb://NAS/a%20b/c%20d');
        expect(approvalLink('\\\\WRD-NAS\\Archivio\\Dalma\\foto')).toBe('smb://WRD-NAS/Archivio/Dalma/foto');
        expect(approvalLink('afp://nas.local/Archivio')).toBe('afp://nas.local/Archivio');
        expect(approvalLink('ftp://x')).toBeNull();
        expect(approvalLink('Archivio/Dalma')).toBeNull();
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

describe('rejectionOf', () => {
    it('segnala i task rifiutati finché ci si lavora sopra', () => {
        expect(rejectionOf({ status: 'Da Fare', rejectionReason: ' Cambia il colore ', reworkCount: 2 })).toEqual({ times: 2, reason: 'Cambia il colore' });
        expect(rejectionOf({ status: 'In Lavorazione', rejectionReason: 'x' })).toEqual({ times: 1, reason: 'x' });
    });
    it('niente se non è stato rifiutato o se è già ripartito per l\'approvazione', () => {
        expect(rejectionOf({ status: 'Da Fare', rejectionReason: '' })).toBeNull();
        expect(rejectionOf({ status: 'In Approvazione', rejectionReason: 'x', reworkCount: 1 })).toBeNull();
        expect(rejectionOf({ status: 'Approvato', rejectionReason: 'x' })).toBeNull();
    });
});

describe('cronologia dei rifiuti', () => {
    it('ogni rifiuto si aggiunge con chi e quando; si leggono dal più recente', async () => {
        const { rejectionHistory } = await import('@/lib/task-decisions');
        const first = rejectionUpdate({}, 'colori sbagliati', undefined, { id: 'u1', name: 'Giada' }, new Date('2026-12-10T09:00:00Z'));
        const second = rejectionUpdate({ rejections: first.rejections }, 'manca il logo', undefined, { id: 'u2' }, new Date('2026-12-12T09:00:00Z'));
        expect(second.rejections).toHaveLength(2);
        const h = rejectionHistory({ rejections: second.rejections, rejectionReason: 'manca il logo' });
        expect(h.map((r) => r.reason)).toEqual(['manca il logo', 'colori sbagliati']);
        expect(h[1]).toMatchObject({ byName: 'Giada', at: '2026-12-10T09:00:00.000Z' });
    });
    it('i task rifiutati prima della cronologia mostrano l\'ultimo motivo senza data', async () => {
        const { rejectionHistory } = await import('@/lib/task-decisions');
        expect(rejectionHistory({ rejectionReason: 'vecchio motivo' })).toEqual([{ reason: 'vecchio motivo', at: null }]);
        expect(rejectionHistory({})).toEqual([]);
    });
});
