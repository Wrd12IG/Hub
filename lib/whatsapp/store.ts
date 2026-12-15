import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, adminStorage } from '@/lib/firebase-admin';
import { decryptToken, encryptToken } from '@/lib/api-auth';
import { conversationId, laterStatus, matchClient, previewOf, type WaAttachment, type WaEvent, type WaStatus } from './kapso';

// WhatsApp nel database. Tutto passa dall'Admin SDK (route del server).
//   settings/whatsapp                       chiave API di Kapso e segreti dei webhook, cifrati con ENCRYPTION_KEY
//   waConversations/{numeroAgenzia_numeroCliente}           una conversazione, col cliente abbinato o «da assegnare»
//   waConversations/{id}/messages/{wamid}   i messaggi; l'id WhatsApp come id evita i doppioni
//   waWebhookEvents/{chiave}                le consegne di Kapso già lavorate (X-Idempotency-Key)

const settingsRef = () => adminDb.collection('settings').doc('whatsapp');

export interface WaNumberSetting { phoneNumberId: string; display: string; name: string; webhookId: string; secretEnc: string; connectedAt: string }
export interface WaSettings {
    apiKeyEnc?: string;
    apiKeySetAt?: string;
    numbers?: Record<string, WaNumberSetting>;
    /** Webhook impostato a mano nella dashboard di Kapso (es. il numero di prova): un segreto senza numero. */
    manualSecretEnc?: string;
    manualSecretAt?: string;
}

export async function getWaSettings(): Promise<WaSettings> {
    const snap = await settingsRef().get();
    return (snap.exists ? snap.data() : {}) as WaSettings;
}

export async function saveWaSettings(patch: Partial<WaSettings> | Record<string, unknown>): Promise<void> {
    await settingsRef().set({ ...patch, updatedAt: new Date().toISOString() }, { merge: true });
}

export function apiKeyOf(s: WaSettings): string | null {
    return s.apiKeyEnc ? decryptToken(s.apiKeyEnc) : null;
}

export const newSecret = () => crypto.randomBytes(32).toString('hex');
export const sealSecret = (s: string) => encryptToken(s);

/** I segreti con cui una consegna può essere firmata (uno per numero, più quello a mano). */
export async function webhookSecrets(): Promise<string[]> {
    const s = await getWaSettings();
    const enc = [...Object.values(s.numbers || {}).map((n) => n.secretEnc), s.manualSecretEnc].filter(Boolean) as string[];
    return enc.map((e) => { try { return decryptToken(e); } catch { return ''; } }).filter(Boolean);
}

/** Segna la consegna come lavorata. false = già vista: Kapso la ritenta se non riceve 200 in tempo. */
export async function claimDelivery(key: string | null): Promise<boolean> {
    if (!key) return true;
    const id = key.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 200);
    if (!id) return true;
    try {
        await adminDb.collection('waWebhookEvents').doc(id).create({ at: new Date().toISOString() });
        return true;
    } catch (e: any) {
        if (e?.code === 6 || /already exists/i.test(String(e?.message))) return false;
        throw e;
    }
}

/** Se il salvataggio fallisce si libera la chiave, così il nuovo tentativo di Kapso viene lavorato davvero. */
export async function releaseDelivery(key: string | null): Promise<void> {
    const id = (key || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 200);
    if (id) await adminDb.collection('waWebhookEvents').doc(id).delete().catch(() => undefined);
}

let clientsCache: { at: number; list: { id: string; phone?: string | null }[] } | null = null;
async function clientPhones() {
    if (clientsCache && Date.now() - clientsCache.at < 5 * 60_000) return clientsCache.list;
    const snap = await adminDb.collection('clients').select('phone').get();
    clientsCache = { at: Date.now(), list: snap.docs.map((d) => ({ id: d.id, phone: d.get('phone') ?? null })) };
    return clientsCache.list;
}

/** Numeri già abbinati o rinominati a mano nell'Inbox (waContacts/{numero}): valgono più del telefono in scheda. */
async function rememberedContact(phone: string): Promise<{ clientId: string | null; customName: string | null; contactKind: string | null }> {
    const snap = await adminDb.collection('waContacts').doc(phone).get().catch(() => null);
    const id = snap?.exists ? snap.get('clientId') : null;
    const name = snap?.exists ? snap.get('customName') : null;
    const kind = snap?.exists ? snap.get('contactKind') : null;
    return { clientId: typeof id === 'string' && id ? id : null, customName: typeof name === 'string' && name ? name : null, contactKind: typeof kind === 'string' && kind ? kind : null };
}

const EXT: Record<string, string> = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4',
    'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'application/pdf': 'pdf',
};

/** Copia un allegato da Kapso nel nostro archivio. Tempo massimo stretto: Kapso vuole il 200 entro 10 secondi. */
export async function copyAttachment(a: WaAttachment, path: string, deadline: number, apiKey?: string | null): Promise<WaAttachment> {
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    const left = deadline - Date.now();
    if (!a.sourceUrl || !bucketName || left < 1500 || !/^https:\/\//.test(a.sourceUrl)) return a;
    try {
        let res = await fetch(a.sourceUrl, { cache: 'no-store', signal: AbortSignal.timeout(left - 500) });
        // I file di Kapso più vecchi si scaricano solo con la chiave del progetto (mai verso altri siti)
        if (!res.ok && apiKey && /^https:\/\/([a-z0-9-]+\.)*kapso\.(ai|com)\//i.test(a.sourceUrl)) {
            res = await fetch(a.sourceUrl, { cache: 'no-store', headers: { 'X-API-Key': apiKey }, signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now() - 500)) });
        }
        if (!res.ok) return a;
        const type = (a.mimeType || res.headers.get('content-type') || 'application/octet-stream').split(';')[0];
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > 25 * 1024 * 1024) return a;
        const ext = EXT[type] || (a.fileName?.split('.').pop() || 'bin').replace(/[^A-Za-z0-9]/g, '').slice(0, 5);
        const full = `${path}.${ext}`;
        const token = crypto.randomUUID();
        await adminStorage.bucket(bucketName).file(full).save(buf, { contentType: type, metadata: { metadata: { firebaseStorageDownloadTokens: token } }, resumable: false });
        return { ...a, mimeType: type, url: `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(full)}?alt=media&token=${token}` };
    } catch {
        return a; // resta l'indirizzo di Kapso: la copia si può rifare
    }
}

const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o));

/** Salva un evento: conversazione (con cliente abbinato) e messaggio. Un evento di stato aggiorna il messaggio già salvato. */
export async function saveWaEvent(ev: WaEvent, deadline: number, opts: { history?: boolean } = {}): Promise<'saved' | 'skipped'> {
    const cid = conversationId(ev.phoneNumberId, ev.contactPhone);
    const convRef = adminDb.collection('waConversations').doc(cid);

    // Una reazione va sul messaggio a cui si riferisce (reactions.in / reactions.out), non diventa un messaggio
    if (ev.message.reaction) {
        const target = convRef.collection('messages').doc(ev.message.reaction.to.replace(/\//g, '_'));
        const t = await target.get();
        if (t.exists) await target.update({ [`reactions.${ev.message.direction}`]: ev.message.reaction.emoji || FieldValue.delete() });
        return 'skipped';
    }

    // Modifica o eliminazione: cambiano il messaggio originale, non diventano messaggi
    const change = ev.message.edit || ev.message.revoke;
    if (change) {
        const target = convRef.collection('messages').doc(change.to.replace(/\//g, '_'));
        const t = await target.get();
        if (t.exists) {
            await target.update(ev.message.edit
                ? { text: ev.message.edit.text, editedAt: ev.message.timestamp }
                : { deletedAt: ev.message.timestamp });
        }
        return 'skipped';
    }

    const msgRef = convRef.collection('messages').doc(ev.message.id.replace(/\//g, '_'));
    const [convSnap, msgSnap] = await Promise.all([convRef.get(), msgRef.get()]);
    const m = ev.message;

    if (msgSnap.exists) {
        // Stesso messaggio: solo lo stato può avanzare (consegnato → letto), mai tornare indietro
        if (opts.history) {
            // Lo storico riempie risposta citata e inoltro sui messaggi salvati prima che l'Hub li leggesse
            const fill: Record<string, string> = {};
            if (m.replyTo && !msgSnap.get('replyTo')) fill.replyTo = m.replyTo;
            if (m.forwarded && !msgSnap.get('forwarded')) fill.forwarded = m.forwarded;
            if (Object.keys(fill).length) await msgRef.update(fill);
            return 'skipped';
        }
        const status = laterStatus(msgSnap.get('status') as WaStatus | undefined, m.status);
        await msgRef.update(clean({ status, error: m.error, updatedAt: new Date().toISOString() }));
        return 'skipped';
    }

    // Uno stato (formato Meta) di un messaggio che non abbiamo: niente da aggiornare, e non si crea un messaggio vuoto
    if (m.type === 'status') return 'skipped';

    const attachments = await Promise.all(m.attachments.map((a, i) => copyAttachment(a, `whatsapp/${cid}/${msgRef.id}-${i}`, deadline)));
    await msgRef.set(clean({ ...m, attachments, createdAt: new Date().toISOString() }));

    const now = new Date().toISOString();
    const isLatest = !convSnap.exists || String(convSnap.get('lastMessageAt') || '') <= m.timestamp;
    const base: Record<string, unknown> = {
        phoneNumberId: ev.phoneNumberId,
        contactPhone: ev.contactPhone,
        updatedAt: now,
    };
    if (ev.contactName) base.contactName = ev.contactName;
    if (ev.kapsoConversationId) base.kapsoConversationId = ev.kapsoConversationId;
    if (isLatest) {
        base.lastMessageAt = m.timestamp;
        base.lastMessagePreview = previewOf(m);
        base.lastDirection = m.direction;
    }
    if (m.direction === 'in' && String(convSnap.get('lastInboundAt') || '') < m.timestamp) {
        base.lastInboundAt = m.timestamp;
    }
    // La finestra di 24 ore per rispondere la apre solo un messaggio arrivato DOPO il collegamento (webhook dal vivo):
    // con la coexistence i messaggi ricevuti prima, anche se recenti, per WhatsApp non contano
    if (m.direction === 'in' && !opts.history && String(convSnap.get('lastLiveInboundAt') || '') < m.timestamp) {
        base.lastLiveInboundAt = m.timestamp;
    }
    if (m.direction === 'in' && !opts.history) base.unreadCount = FieldValue.increment(1);
    if (!convSnap.exists && opts.history) {
        // Conversazione che arriva solo dallo storico: già vista e già gestita, non deve finire tra le cose da fare
        base.readBaseline = now;
        base.handledAt = now;
        base.importedAt = now;
    }
    if (!convSnap.exists) {
        const remembered = await rememberedContact(ev.contactPhone);
        const clientId = remembered.clientId ?? matchClient(ev.contactPhone, await clientPhones());
        if (remembered.customName) base.customName = remembered.customName;
        if (remembered.contactKind && !remembered.clientId) base.contactKind = remembered.contactKind;
        base.clientId = clientId;
        base.status = clientId ? 'assegnata' : (remembered.contactKind ? 'interna' : 'da-assegnare');
        base.assigneeId = null;
        base.createdAt = now;
    }
    await convRef.set(base, { merge: true });
    return 'saved';
}

/** Ultime conversazioni, per controllare dalla pagina WhatsApp che i messaggi arrivino. */
export async function recentConversations(limit = 10) {
    const snap = await adminDb.collection('waConversations').orderBy('lastMessageAt', 'desc').limit(limit).get();
    return snap.docs.map((d) => ({
        id: d.id,
        contactName: String(d.get('contactName') || ''),
        contactPhone: String(d.get('contactPhone') || ''),
        clientId: (d.get('clientId') as string | null) ?? null,
        lastMessageAt: String(d.get('lastMessageAt') || ''),
        lastMessagePreview: String(d.get('lastMessagePreview') || ''),
        lastDirection: String(d.get('lastDirection') || ''),
    }));
}

/** Salva un messaggio mandato dall'Hub. Se il webhook di Kapso l'ha già scritto, aggiunge solo chi l'ha mandato. */
export async function saveSentMessage(convId: string, msg: { id: string; text: string; attachment?: WaAttachment; replyTo?: string }, by: { uid: string; name: string }): Promise<void> {
    const convRef = adminDb.collection('waConversations').doc(convId);
    const msgRef = convRef.collection('messages').doc(msg.id.replace(/\//g, '_'));
    const now = new Date().toISOString();
    const snap = await msgRef.get();
    if (snap.exists) {
        await msgRef.set(clean({ sentByUid: by.uid, sentByName: by.name, replyTo: msg.replyTo }), { merge: true });
    } else {
        await msgRef.set(clean({ id: msg.id, direction: 'out', status: 'sent', type: msg.attachment?.kind || 'text', text: msg.text, timestamp: now, attachments: msg.attachment ? [msg.attachment] : [], replyTo: msg.replyTo, sentByUid: by.uid, sentByName: by.name, createdAt: now }));
    }
    const preview = msg.text || (msg.attachment ? previewOf({ text: '', attachments: [msg.attachment] } as any) : '');
    // update(): i percorsi con il punto (readBy.uid) aggiornano solo la mia lettura
    await convRef.update({ lastMessageAt: now, lastMessagePreview: preview.slice(0, 140), lastDirection: 'out', [`readBy.${by.uid}`]: now, updatedAt: now });
}

/** Nostra reazione a un messaggio, salvata subito sul messaggio (il webhook di Kapso poi la conferma). */
export async function saveOwnReaction(convId: string, messageId: string, emoji: string): Promise<void> {
    const ref = adminDb.collection('waConversations').doc(convId).collection('messages').doc(messageId.replace(/\//g, '_'));
    await ref.update({ 'reactions.out': emoji || FieldValue.delete() });
}
