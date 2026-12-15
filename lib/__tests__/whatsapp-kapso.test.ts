import { describe, expect, it } from 'vitest';
import { conversationId, laterStatus, matchClient, parseKapsoWebhook, previewOf, samePhone, signBody, signatureMatches } from '@/lib/whatsapp/kapso';

const received = {
    message: {
        id: 'wamid.ABC', timestamp: '1765706400', type: 'text', from: '393401234567',
        text: { body: 'Ciao, ci serve un volantino per sabato' },
        kapso: { direction: 'inbound', status: 'received' },
    },
    conversation: { id: 'conv-1', contact_name: 'Mario Rossi', phone_number: '+39 340 123 4567', phone_number_id: '111' },
    is_new_conversation: true,
    phone_number_id: '111',
};

describe('firma del webhook', () => {
    it('accetta solo il corpo firmato con il segreto giusto', () => {
        const raw = JSON.stringify(received);
        const sig = signBody(raw, 'segreto');
        expect(signatureMatches(raw, 'segreto', sig)).toBe(true);
        expect(signatureMatches(raw, 'segreto', `sha256=${sig}`)).toBe(true);
        expect(signatureMatches(raw, 'altro', sig)).toBe(false);
        expect(signatureMatches(raw + ' ', 'segreto', sig)).toBe(false);
        expect(signatureMatches(raw, 'segreto', null)).toBe(false);
        expect(signatureMatches(raw, 'segreto', 'abc')).toBe(false);
    });
});

describe('numeri e clienti', () => {
    it('riconosce lo stesso numero scritto in modi diversi', () => {
        expect(samePhone('+39 340 123 4567', '393401234567')).toBe(true);
        expect(samePhone('0039 340-1234567', '3401234567')).toBe(true);
        expect(samePhone('3401234567', '3401234568')).toBe(false);
        expect(samePhone('1234', '1234')).toBe(false);
        expect(samePhone(undefined, '3401234567')).toBe(false);
    });
    it('abbina il cliente solo se il numero è di un cliente solo', () => {
        const clients = [{ id: 'a', phone: '340 123 4567' }, { id: 'b', phone: '02 1234567' }, { id: 'c' }];
        expect(matchClient('393401234567', clients)).toBe('a');
        expect(matchClient('393409999999', clients)).toBeNull();
        expect(matchClient('393401234567', [...clients, { id: 'd', phone: '+39 3401234567' }])).toBeNull();
    });
});

describe('parseKapsoWebhook', () => {
    it('legge un messaggio di testo in arrivo', () => {
        const [ev] = parseKapsoWebhook(received, 'whatsapp.message.received');
        expect(ev).toMatchObject({ phoneNumberId: '111', contactPhone: '393401234567', contactName: 'Mario Rossi', kapsoConversationId: 'conv-1' });
        expect(ev.message).toMatchObject({ id: 'wamid.ABC', direction: 'in', status: 'received', type: 'text', text: 'Ciao, ci serve un volantino per sabato', attachments: [] });
        expect(ev.message.timestamp).toBe(new Date(1765706400 * 1000).toISOString());
    });

    it('legge foto e vocali con didascalia, file e trascrizione', () => {
        const photo = { ...received, message: { id: 'wamid.P', timestamp: '1765706400', type: 'image', from: '393401234567', image: { id: 'm1', caption: 'Questa è la vetrina' }, kapso: { direction: 'inbound', media_url: 'https://kapso/x.jpg', media_data: { url: 'https://kapso/x.jpg', filename: 'x.jpg', content_type: 'image/jpeg', byte_size: 1200 } } } };
        const voice = { ...received, message: { id: 'wamid.V', timestamp: '1765706400', type: 'audio', from: '393401234567', audio: { id: 'm2' }, kapso: { direction: 'inbound', media_url: 'https://kapso/v.ogg', transcript: { text: 'Mi richiami domani' } } } };
        const [p] = parseKapsoWebhook(photo, 'whatsapp.message.received');
        expect(p.message.text).toBe('Questa è la vetrina');
        expect(p.message.attachments).toEqual([{ kind: 'image', sourceUrl: 'https://kapso/x.jpg', mimeType: 'image/jpeg', fileName: 'x.jpg', size: 1200, transcript: undefined }]);
        const [v] = parseKapsoWebhook(voice, 'whatsapp.message.received');
        expect(v.message.attachments[0]).toMatchObject({ kind: 'audio', transcript: 'Mi richiami domani' });
        expect(previewOf(v.message)).toBe('🎤 Mi richiami domani');
    });

    it('riconosce i messaggi in uscita e gli stati', () => {
        const sent = { ...received, message: { id: 'wamid.O', timestamp: '1765706500', type: 'text', to: '393401234567', text: { body: 'Ricevuto!' }, kapso: { direction: 'outbound', status: 'delivered' } } };
        const [ev] = parseKapsoWebhook(sent, 'whatsapp.message.delivered');
        expect(ev.contactPhone).toBe('393401234567');
        expect(ev.message).toMatchObject({ direction: 'out', status: 'delivered', text: 'Ricevuto!' });
    });

    it('apre i pacchetti batch e salta ciò che non è un messaggio', () => {
        const batch = { type: 'whatsapp.message.received', batch: true, data: [received, { ...received, message: { ...received.message, id: 'wamid.DEF' } }, { message: { status: 'not_sent' } }] };
        expect(parseKapsoWebhook(batch, null).map((e) => e.message.id)).toEqual(['wamid.ABC', 'wamid.DEF']);
        expect(parseKapsoWebhook({}, null)).toEqual([]);
    });

    it('legge anche il formato Meta (webhook impostato a mano)', () => {
        const meta = { object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
            metadata: { phone_number_id: '222' },
            contacts: [{ wa_id: '393401234567', profile: { name: 'Mario' } }],
            messages: [{ id: 'wamid.M', from: '393401234567', timestamp: '1765706400', type: 'text', text: { body: 'Buongiorno' } }],
            statuses: [{ id: 'wamid.S', recipient_id: '393401234567', status: 'read', timestamp: '1765706401' }],
        } }] }] };
        const evs = parseKapsoWebhook(meta, null);
        expect(evs[0]).toMatchObject({ phoneNumberId: '222', contactName: 'Mario', message: { id: 'wamid.M', direction: 'in', text: 'Buongiorno' } });
        expect(evs[1]).toMatchObject({ message: { id: 'wamid.S', direction: 'out', status: 'read', type: 'status' } });
    });
});

describe('stato e conversazione', () => {
    it('lo stato non torna indietro', () => {
        expect(laterStatus('read', 'delivered')).toBe('read');
        expect(laterStatus('sent', 'delivered')).toBe('delivered');
        expect(laterStatus(undefined, 'sent')).toBe('sent');
        expect(laterStatus('delivered', 'failed')).toBe('failed');
    });
    it('id della conversazione stabile e senza caratteri strani', () => {
        expect(conversationId('111', '393401234567')).toBe('111_393401234567');
        expect(conversationId('1/1', '39.340')).toBe('11_39340');
    });
});

import { canReplyFreely, displayText, formatPhone, puoVedereInboxWhatsapp } from '@/lib/whatsapp/view';

describe('Inbox', () => {
    it('i messaggi del cliente sono «arrivati», e con un allegato non mostra la descrizione tecnica di Kapso', () => {
        const img = { ...received, message: { id: 'wamid.I', timestamp: '1765706400', type: 'image', from: '393401234567', image: { id: 'm' }, kapso: { direction: 'inbound', status: 'delivered', content: 'Image attached (a.jpeg) [Size: 62 KB]', media_url: 'https://kapso/a.jpeg' } } };
        const [ev] = parseKapsoWebhook(img, 'whatsapp.message.received');
        expect(ev.message.status).toBe('received');
        expect(ev.message.text).toBe('');
        expect(displayText('Sticker attached (s.webp) [Size: 503 KB]', true)).toBe('');
        expect(displayText('Sticker attached (s.webp)', false)).toBe('Sticker attached (s.webp)');
        expect(displayText('Ecco la foto', true)).toBe('Ecco la foto');
    });
    it('finestra di 24 ore per rispondere liberamente', () => {
        const now = Date.parse('2026-12-14T15:00:00Z');
        expect(canReplyFreely('2026-12-14T10:00:00Z', now)).toBe(true);
        expect(canReplyFreely('2026-12-13T14:00:00Z', now)).toBe(false);
        expect(canReplyFreely(undefined, now)).toBe(false);
    });
    it('numeri leggibili e Inbox per tutta la squadra, non per i clienti', () => {
        expect(formatPhone('393401204651')).toBe('+39 340 120 4651');
        expect(formatPhone('56920403095')).toBe('+56920403095');
        expect(puoVedereInboxWhatsapp('Amministratore')).toBe(true);
        expect(puoVedereInboxWhatsapp('Project Manager')).toBe(true);
        expect(puoVedereInboxWhatsapp('Collaboratore')).toBe(true);
        expect(puoVedereInboxWhatsapp('Cliente')).toBe(false);
        expect(puoVedereInboxWhatsapp(undefined)).toBe(false);
    });
});

import { splitLinks } from '@/lib/whatsapp/view';

describe('link nei messaggi', () => {
    it('rende cliccabili http e www, senza la punteggiatura finale', () => {
        expect(splitLinks('Guarda https://www.wrdigital.it.')).toEqual([{ text: 'Guarda ' }, { text: 'https://www.wrdigital.it', href: 'https://www.wrdigital.it' }, { text: '.' }]);
        expect(splitLinks('www.esempio.it/promo')).toEqual([{ text: 'www.esempio.it/promo', href: 'https://www.esempio.it/promo' }]);
        expect(splitLinks('nessun link')).toEqual([{ text: 'nessun link' }]);
        expect(splitLinks('a https://x.it/a e https://y.it/b?c=1')).toHaveLength(4);
    });
});

import { isUnreadFor, needsReply, waKindForMime, waitingFor } from '@/lib/whatsapp/view';

describe('letture e risposte', () => {
    const c = { lastInboundAt: '2026-12-14T14:00:00Z', lastDirection: 'in' };
    it('ognuno ha la sua lettura', () => {
        expect(isUnreadFor({ ...c, readBy: { giada: '2026-12-14T14:05:00Z' } }, 'giada')).toBe(false);
        expect(isUnreadFor({ ...c, readBy: { giada: '2026-12-14T14:05:00Z' } }, 'sara')).toBe(true);
        expect(isUnreadFor({ ...c, readBy: { giada: '2026-12-14T13:00:00Z' } }, 'giada')).toBe(true);
        expect(isUnreadFor({ lastDirection: 'out' }, 'giada')).toBe(false);
    });
    it('resta da rispondere anche se letta, finché qualcuno non risponde o la segna gestita', () => {
        expect(needsReply({ ...c, readBy: { giada: '2026-12-14T15:00:00Z' } })).toBe(true);
        expect(needsReply({ ...c, lastDirection: 'out' })).toBe(false);
        expect(needsReply({ ...c, handledAt: '2026-12-14T14:10:00Z' })).toBe(false);
        expect(needsReply({ ...c, handledAt: '2026-12-14T13:10:00Z' })).toBe(true);
    });
    it('tipo di file per WhatsApp e attesa', () => {
        expect(waKindForMime('image/jpeg')).toBe('image');
        expect(waKindForMime('image/webp')).toBe('document');
        expect(waKindForMime('video/mp4')).toBe('video');
        expect(waKindForMime('application/pdf')).toBe('document');
        expect(waKindForMime('audio/mpeg')).toBe('audio');
        const now = Date.parse('2026-12-14T15:00:00Z');
        expect(waitingFor('2026-12-14T14:30:00Z', now)).toBe('da poco');
        expect(waitingFor('2026-12-14T12:00:00Z', now)).toBe('da 3 ore');
        expect(waitingFor('2026-12-12T15:00:00Z', now)).toBe('da 2 giorni');
    });
});

import { historyMessageToEvent } from '@/lib/whatsapp/kapso';
import { systemNote } from '@/lib/whatsapp/view';

describe('storico, reazioni e messaggi non supportati', () => {
    it('trasforma un messaggio dello storico in evento', () => {
        const ev = historyMessageToEvent({ id: 'wamid.H', timestamp: '1765000000', type: 'text', to: '393401234567', text: { body: 'Ciao' }, kapso: { direction: 'outbound', status: 'read', phone_number: '393401234567', contact_name: 'Mario' } }, '111');
        expect(ev).toMatchObject({ phoneNumberId: '111', contactPhone: '393401234567', contactName: 'Mario', message: { direction: 'out', status: 'read', text: 'Ciao' } });
        const inb = historyMessageToEvent({ id: 'wamid.I', timestamp: '1765000000', type: 'text', from: '393401234567', text: { body: 'Buongiorno' }, kapso: { direction: 'inbound' } }, '111');
        expect(inb?.message).toMatchObject({ direction: 'in', status: 'received' });
        expect(historyMessageToEvent({}, '111')).toBeNull();
    });
    it('una reazione punta al messaggio', () => {
        const [ev] = parseKapsoWebhook({ ...received, message: { id: 'wamid.R', timestamp: '1765706400', type: 'reaction', from: '393401234567', reaction: { message_id: 'wamid.ABC', emoji: '👍' }, kapso: { direction: 'inbound', content: '[Reaction message]' } } }, 'whatsapp.message.received');
        expect(ev.message.reaction).toEqual({ to: 'wamid.ABC', emoji: '👍' });
    });
    it('al posto del testo tecnico una nota chiara', () => {
        expect(systemNote('[Unsupported message - Error 131051]: Message type unknown')).toMatch(/aprilo sul telefono/);
        expect(systemNote('[Reaction message]')).toBe('Ha reagito a un messaggio');
        expect(systemNote('Ciao')).toBeNull();
    });
});

import { deliveryError } from '@/lib/whatsapp/view';

describe('errori di consegna', () => {
    it('spiega in italiano la finestra delle 24 ore', () => {
        expect(deliveryError('Re-engagement message')).toMatch(/24 ore/);
        expect(deliveryError('131047')).toMatch(/telefono/);
        expect(deliveryError('altro')).toBe('Non consegnato: altro');
        expect(deliveryError(undefined)).toBe('Non consegnato.');
    });
});

import { isUnassigned, kindLabel } from '@/lib/whatsapp/view';

describe('contatti che non sono clienti', () => {
    it('squadra e collaboratori esterni non restano da assegnare', () => {
        expect(isUnassigned({})).toBe(true);
        expect(isUnassigned({ clientId: 'a' })).toBe(false);
        expect(isUnassigned({ contactKind: 'squadra' })).toBe(false);
        expect(isUnassigned({ contactKind: 'boh' })).toBe(true);
        expect(kindLabel('esterno')).toBe('Collaboratore esterno');
        expect(kindLabel(null)).toBeNull();
    });
});

import { extrasOf } from '@/lib/whatsapp/kapso';

describe('risposte, inoltri e modifiche', () => {
    it('una risposta ricorda il messaggio citato', () => {
        const [ev] = parseKapsoWebhook({ ...received, message: { id: 'wamid.Q', timestamp: '1765706400', type: 'text', from: '393401234567', text: { body: 'Sì' }, context: { from: '393401204651', id: 'wamid.ORIG' }, kapso: { direction: 'inbound' } } }, 'whatsapp.message.received');
        expect(ev.message.replyTo).toBe('wamid.ORIG');
        expect(ev.message.forwarded).toBeUndefined();
    });
    it('un inoltro non è una risposta', () => {
        expect(extrasOf({ type: 'text', context: { forwarded: true } })).toEqual({ forwarded: 'yes' });
        expect(extrasOf({ type: 'image', context: { frequently_forwarded: true } })).toEqual({ forwarded: 'many' });
    });
    it('una modifica cambia il testo dell\'originale, un\'eliminazione lo segna', () => {
        expect(extrasOf({ type: 'edit', edit: { original_message_id: 'wamid.A', message: { type: 'text', text: { body: 'Nuovo testo' } } } }).edit).toEqual({ to: 'wamid.A', text: 'Nuovo testo' });
        expect(extrasOf({ type: 'revoke', revoke: { original_message_id: 'wamid.B' } }).revoke).toEqual({ to: 'wamid.B' });
    });
    it('anche nel formato Meta', () => {
        const [ev] = parseKapsoWebhook({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '111' }, messages: [{ id: 'wamid.M', from: '393401234567', timestamp: '1765706400', type: 'text', text: { body: 'ok' }, context: { id: 'wamid.X' } }] } }] }] }, null);
        expect(ev.message.replyTo).toBe('wamid.X');
    });
});
