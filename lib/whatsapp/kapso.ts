import crypto from 'crypto';

// WhatsApp via Kapso: tutto ciò che non tocca il database. Le chiamate a Kapso partono solo dal server.
// Documentazione: https://docs.kapso.ai (webhook «kapso», payload v2).

export const KAPSO_API = 'https://api.kapso.ai/platform/v1';

/** Gli eventi a cui l'Hub si iscrive. Se Kapso ne rifiuta qualcuno si ripiega sul solo «ricevuto». */
export const WA_EVENTS = [
    'whatsapp.message.received',
    'whatsapp.message.sent',
    'whatsapp.message.delivered',
    'whatsapp.message.read',
    'whatsapp.message.failed',
];

/** Firma di Kapso: HMAC-SHA256 del corpo grezzo, in esadecimale, nell'intestazione X-Webhook-Signature. */
export function signBody(rawBody: string, secret: string): string {
    return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export function signatureMatches(rawBody: string, secret: string, header: string | null | undefined): boolean {
    if (!header || !secret) return false;
    const given = header.trim().replace(/^sha256=/i, '').toLowerCase();
    const expected = signBody(rawBody, secret);
    if (given.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** Solo cifre, senza lo 00 internazionale davanti. */
export function digitsOnly(phone: string | null | undefined): string {
    return String(phone || '').replace(/\D/g, '').replace(/^00/, '');
}

/**
 * Due numeri sono lo stesso telefono se coincidono le ultime 9 cifre (i numeri italiani si scrivono con o senza +39,
 * con spazi, trattini o lo 0 del fisso). Sotto le 9 cifre non si abbina niente: meglio «da assegnare» che il cliente sbagliato.
 */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
    const x = digitsOnly(a);
    const y = digitsOnly(b);
    if (x.length < 9 || y.length < 9) return false;
    return x.slice(-9) === y.slice(-9);
}

/** Il cliente a cui appartiene il numero. Solo se è uno e uno solo: con due clienti sullo stesso numero decide una persona. */
export function matchClient(phone: string, clients: { id: string; phone?: string | null }[]): string | null {
    const found = clients.filter((c) => samePhone(c.phone, phone));
    return found.length === 1 ? found[0].id : null;
}

export type WaDirection = 'in' | 'out';
export type WaStatus = 'received' | 'sent' | 'delivered' | 'read' | 'failed';

export interface WaAttachment {
    kind: 'image' | 'video' | 'audio' | 'document' | 'sticker';
    /** Indirizzo da cui Kapso serve il file: va copiato nel nostro archivio, non è per sempre. */
    sourceUrl?: string;
    /** Indirizzo nel nostro archivio, quando la copia è riuscita. */
    url?: string;
    mimeType?: string;
    fileName?: string;
    size?: number;
    /** Testo del vocale trascritto da Kapso. */
    transcript?: string;
}

export interface WaMessage {
    /** Id WhatsApp («wamid…»): è anche l'id del documento, così un webhook arrivato due volte non duplica. */
    id: string;
    direction: WaDirection;
    status: WaStatus;
    type: string;
    text: string;
    timestamp: string;
    attachments: WaAttachment[];
    error?: string;
    /** Reazione (👍 su un messaggio): non è un messaggio a sé, va sul messaggio a cui si riferisce. Emoji vuota = tolta. */
    reaction?: { to: string; emoji: string };
    /** Risposta a un messaggio precedente (id WhatsApp del messaggio citato). */
    replyTo?: string;
    /** Messaggio inoltrato: «yes» = inoltrato, «many» = inoltrato molte volte. */
    forwarded?: 'yes' | 'many';
    /** Modifica di un messaggio già mandato: non è un messaggio a sé, cambia il testo dell'originale. */
    edit?: { to: string; text: string };
    /** Messaggio eliminato per tutti: segna l'originale. */
    revoke?: { to: string };
}

export interface WaEvent {
    event: string;
    phoneNumberId: string;
    /** Il numero del cliente (solo cifre), cioè l'altra parte della conversazione. */
    contactPhone: string;
    contactName: string;
    kapsoConversationId?: string;
    message: WaMessage;
}

const MEDIA_KINDS = ['image', 'video', 'audio', 'document', 'sticker'] as const;

function toIso(ts: unknown): string {
    const n = Number(ts);
    if (Number.isFinite(n) && n > 0) return new Date(n < 1e12 ? n * 1000 : n).toISOString();
    const d = new Date(String(ts || ''));
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function statusFrom(event: string, msg: any, direction: WaDirection): WaStatus {
    if (direction === 'in') return 'received'; // per noi un messaggio del cliente è «arrivato»: consegnato/letto valgono per i nostri
    const fromEvent = /\.(sent|delivered|read|failed)$/.exec(event)?.[1] as WaStatus | undefined;
    if (fromEvent) return fromEvent;
    const k = String(msg?.kapso?.status || '').toLowerCase();
    if (['sent', 'delivered', 'read', 'failed'].includes(k)) return k as WaStatus;
    return 'sent';
}

function textOf(msg: any): string {
    // Con un allegato conta solo la didascalia: kapso.content lì è una descrizione tecnica («Image attached (…) [Size…]»)
    for (const k of MEDIA_KINDS) if (msg?.[k]) return typeof msg[k].caption === 'string' ? msg[k].caption : '';
    const t = msg?.text?.body ?? msg?.kapso?.content;
    if (typeof t === 'string') return t;
    if (msg?.interactive) return String(msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '');
    if (msg?.button?.text) return String(msg.button.text);
    if (msg?.location) return ['📍', msg.location.name, msg.location.address].filter(Boolean).join(' ');
    return '';
}

/** Risposta citata, inoltro, modifica ed eliminazione: i campi «context», «edit» e «revoke» del formato WhatsApp. */
export function extrasOf(msg: any): Pick<WaMessage, 'replyTo' | 'forwarded' | 'edit' | 'revoke'> {
    const c = msg?.context || msg?.kapso?.context || {};
    const out: Pick<WaMessage, 'replyTo' | 'forwarded' | 'edit' | 'revoke'> = {};
    const replyTo = c.id || c.message_id || msg?.kapso?.reply_to_message_id;
    if (replyTo && !c.forwarded && !c.frequently_forwarded) out.replyTo = String(replyTo);
    if (c.frequently_forwarded) out.forwarded = 'many';
    else if (c.forwarded) out.forwarded = 'yes';
    const editTo = msg?.edit?.original_message_id;
    if (msg?.type === 'edit' && editTo) out.edit = { to: String(editTo), text: textOf(msg.edit.message || {}) };
    const revokeTo = msg?.revoke?.original_message_id;
    if (msg?.type === 'revoke' && revokeTo) out.revoke = { to: String(revokeTo) };
    return out;
}

function attachmentsOf(msg: any): WaAttachment[] {
    const out: WaAttachment[] = [];
    for (const kind of MEDIA_KINDS) {
        const m = msg?.[kind];
        if (!m) continue;
        const data = msg?.kapso?.media_data || m.media_data || {};
        out.push({
            kind,
            sourceUrl: msg?.kapso?.media_url || m.media_url || data.url || undefined,
            mimeType: data.content_type || m.mime_type || undefined,
            fileName: data.filename || m.filename || undefined,
            size: typeof data.byte_size === 'number' ? data.byte_size : undefined,
            transcript: (msg?.kapso?.transcript?.text || m.transcript?.text) || undefined,
        });
    }
    return out;
}

/** Formato Meta (webhook impostato a mano dalla dashboard di Kapso): entry[].changes[].value con messages e statuses. */
function parseMetaWebhook(body: any): WaEvent[] {
    const out: WaEvent[] = [];
    for (const entry of body?.entry || []) {
        for (const change of entry?.changes || []) {
            const v = change?.value || {};
            const phoneNumberId = String(v?.metadata?.phone_number_id || '');
            if (!phoneNumberId) continue;
            const names: Record<string, string> = {};
            for (const c of v.contacts || []) if (c?.wa_id) names[digitsOnly(c.wa_id)] = String(c?.profile?.name || '');
            for (const msg of v.messages || []) {
                const contactPhone = digitsOnly(msg.from);
                if (!msg?.id || !contactPhone) continue;
                out.push({
                    event: 'whatsapp.message.received', phoneNumberId, contactPhone, contactName: names[contactPhone] || '',
                    message: {
                        id: String(msg.id), direction: 'in', status: 'received', type: String(msg.type || 'text'), text: textOf(msg), timestamp: toIso(msg.timestamp), attachments: attachmentsOf(msg),
                        reaction: msg.type === 'reaction' && msg.reaction?.message_id ? { to: String(msg.reaction.message_id), emoji: String(msg.reaction.emoji || '') } : undefined,
                        ...extrasOf(msg),
                    },
                });
            }
            for (const st of v.statuses || []) {
                const contactPhone = digitsOnly(st.recipient_id);
                const status = String(st.status || '') as WaStatus;
                if (!st?.id || !contactPhone || !['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
                out.push({
                    event: `whatsapp.message.${status}`, phoneNumberId, contactPhone, contactName: '',
                    message: { id: String(st.id), direction: 'out', status, type: 'status', text: '', timestamp: toIso(st.timestamp), attachments: [], error: st.errors?.[0] ? String(st.errors[0].title || st.errors[0].code) : undefined },
                });
            }
        }
    }
    return out;
}

/** Un evento di Kapso (anche in un pacchetto «batch», o nel formato Meta) → gli eventi che l'Hub salva. Ignora ciò che non è un messaggio. */
export function parseKapsoWebhook(body: any, eventHeader: string | null | undefined): WaEvent[] {
    if (Array.isArray(body?.entry)) return parseMetaWebhook(body);
    const items: any[] = body?.batch === true && Array.isArray(body?.data) ? body.data : [body];
    const event = String(eventHeader || body?.type || body?.event || 'whatsapp.message.received');
    const out: WaEvent[] = [];
    for (const it of items) {
        const msg = it?.message;
        if (!msg || !msg.id) continue; // «not_sent» degli invii di massa: nessun messaggio WhatsApp
        const conv = it?.conversation || {};
        const kDir = String(msg?.kapso?.direction || '').toLowerCase();
        const direction: WaDirection = kDir === 'outbound' || (!!msg.to && !msg.from) || /\.(sent|delivered|read|failed)$/.test(event) ? 'out' : 'in';
        const contactPhone = digitsOnly(direction === 'in' ? (msg.from || conv.phone_number) : (msg.to || conv.phone_number));
        const phoneNumberId = String(it?.phone_number_id || conv.phone_number_id || '');
        if (!contactPhone || !phoneNumberId) continue;
        const errors = msg?.kapso?.statuses?.flatMap?.((s: any) => s?.errors || []) || msg?.errors || [];
        out.push({
            event,
            phoneNumberId,
            contactPhone,
            contactName: String(conv.contact_name || msg?.profile?.name || '').trim(),
            kapsoConversationId: conv.id ? String(conv.id) : undefined,
            message: {
                id: String(msg.id),
                direction,
                status: statusFrom(event, msg, direction),
                type: String(msg.type || 'text'),
                text: textOf(msg),
                timestamp: toIso(msg.timestamp),
                attachments: attachmentsOf(msg),
                error: errors[0] ? String(errors[0].title || errors[0].message || errors[0].code) : undefined,
                reaction: msg.type === 'reaction' && msg.reaction?.message_id ? { to: String(msg.reaction.message_id), emoji: String(msg.reaction.emoji || '') } : undefined,
                ...extrasOf(msg),
            },
        });
    }
    return out;
}

/**
 * Un messaggio dello storico (GET /{phone_number_id}/messages con i campi kapso) → evento come quelli del webhook.
 * Lo stato viene da kapso.status, non dall'evento.
 */
export function historyMessageToEvent(msg: any, phoneNumberId: string): WaEvent | null {
    if (!msg?.id) return null;
    const k = msg.kapso || {};
    const [ev] = parseKapsoWebhook({
        message: msg,
        conversation: { phone_number: k.phone_number, contact_name: k.contact_name, id: k.whatsapp_conversation_id, phone_number_id: phoneNumberId },
        phone_number_id: phoneNumberId,
    }, 'whatsapp.message.history');
    return ev ?? null;
}

/** Una pagina dello storico dei messaggi di un numero (dal più recente). `after` = cursore della pagina dopo. */
export async function listKapsoMessages(apiKey: string, phoneNumberId: string, after?: string): Promise<{ data: any[]; after: string | null }> {
    const q = new URLSearchParams({ limit: '100', fields: 'kapso(direction,status,phone_number,contact_name,whatsapp_conversation_id,media_url,media_data,content,has_media,transcript)' });
    if (after) q.set('after', after);
    const res = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages?${q}`, {
        headers: { 'X-API-Key': apiKey }, cache: 'no-store', signal: AbortSignal.timeout(20_000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Kapso non dà lo storico (${res.status}).`);
    const data = Array.isArray(json?.data) ? json.data : [];
    const next = json?.paging?.cursors?.after;
    return { data, after: data.length && next ? String(next) : null };
}

/** Documento della conversazione: una per numero dell'agenzia e numero del cliente. */
export function conversationId(phoneNumberId: string, contactPhone: string): string {
    return `${phoneNumberId}_${contactPhone}`.replace(/[^A-Za-z0-9_]/g, '');
}

/** Lo stato non torna mai indietro: un «consegnato» arrivato dopo il «letto» non lo sovrascrive. */
const STATUS_RANK: Record<WaStatus, number> = { received: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
export function laterStatus(current: WaStatus | undefined, next: WaStatus): WaStatus {
    if (!current) return next;
    return STATUS_RANK[next] >= STATUS_RANK[current] ? next : current;
}

/** Anteprima per l'elenco delle conversazioni. */
export function previewOf(m: WaMessage): string {
    if (m.text) return m.text.slice(0, 140);
    const a = m.attachments[0];
    if (!a) return '';
    if (a.kind === 'audio') return a.transcript ? `🎤 ${a.transcript.slice(0, 120)}` : '🎤 Messaggio vocale';
    return { image: '📷 Foto', video: '🎬 Video', document: `📄 ${a.fileName || 'Documento'}`, sticker: 'Sticker' }[a.kind] || '';
}

// ─── API di Kapso (solo server) ──────────────────────────────────────────────

export interface KapsoNumber { phoneNumberId: string; display: string; name: string }

async function kapso(apiKey: string, path: string, init: RequestInit = {}) {
    const res = await fetch(`${KAPSO_API}${path}`, {
        ...init,
        headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json', ...(init.headers || {}) },
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
}

export async function listKapsoNumbers(apiKey: string): Promise<KapsoNumber[]> {
    const r = await kapso(apiKey, '/whatsapp/phone_numbers?per_page=50');
    if (r.status === 401) throw new Error('Kapso non accetta la chiave API: controlla di averla copiata intera.');
    if (!r.ok) throw new Error(`Kapso non risponde (${r.status}).`);
    return (Array.isArray(r.json?.data) ? r.json.data : []).map((n: any) => ({
        phoneNumberId: String(n.phone_number_id || n.id),
        display: String(n.display_phone_number || n.display_phone_number_normalized || ''),
        name: String(n.name || n.verified_name || n.display_name || ''),
    })).filter((n: KapsoNumber) => n.phoneNumberId);
}

export async function createKapsoWebhook(apiKey: string, phoneNumberId: string, url: string, secret: string): Promise<string> {
    const path = `/whatsapp/phone_numbers/${encodeURIComponent(phoneNumberId)}/webhooks`;
    const make = (events: string[]) => kapso(apiKey, path, {
        method: 'POST',
        body: JSON.stringify({ whatsapp_webhook: { kind: 'kapso', url, events, secret_key: secret, active: true } }),
    });
    let r = await make(WA_EVENTS);
    if (r.status === 422) r = await make([WA_EVENTS[0]]);
    if (!r.ok) throw new Error(String(r.json?.error || `Kapso non ha creato il webhook (${r.status}).`));
    return String(r.json?.data?.id || '');
}

export { canReplyFreely, hoursSince } from './view';

/** Manda un testo tramite il proxy Meta di Kapso. Restituisce l'id WhatsApp del messaggio. */
/** Risposta citata: WhatsApp mostra al cliente il messaggio a cui rispondiamo. */
const contextFor = (replyTo?: string) => (replyTo ? { context: { message_id: replyTo } } : {});

export async function sendKapsoText(apiKey: string, phoneNumberId: string, to: string, body: string, replyTo?: string): Promise<string> {
    const res = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...contextFor(replyTo), type: 'text', text: { body, preview_url: true } }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = json?.error;
        const msg = typeof err === 'string' ? err : (err?.error_user_msg || err?.message);
        throw new Error(msg ? `WhatsApp non ha accettato il messaggio: ${msg}` : `WhatsApp non ha accettato il messaggio (${res.status}).`);
    }
    const id = json?.messages?.[0]?.id;
    if (!id) throw new Error('WhatsApp non ha restituito l\'id del messaggio.');
    return String(id);
}

/** Manda un file già caricato nel nostro archivio (WhatsApp lo scarica dal link). */
export async function sendKapsoMedia(apiKey: string, phoneNumberId: string, to: string, kind: 'image' | 'video' | 'audio' | 'document', link: string, caption?: string, filename?: string, replyTo?: string): Promise<string> {
    const media: Record<string, string> = { link };
    if (caption && kind !== 'audio') media.caption = caption;
    if (kind === 'document' && filename) media.filename = filename;
    const res = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...contextFor(replyTo), type: kind, [kind]: media }),
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = json?.error;
        const msg = typeof err === 'string' ? err : (err?.error_user_msg || err?.message);
        throw new Error(msg ? `WhatsApp non ha accettato il file: ${msg}` : `WhatsApp non ha accettato il file (${res.status}).`);
    }
    const id = json?.messages?.[0]?.id;
    if (!id) throw new Error('WhatsApp non ha restituito l\'id del messaggio.');
    return String(id);
}

/** Reazione (emoji) a un messaggio. Emoji vuota = toglie la reazione. */
export async function sendKapsoReaction(apiKey: string, phoneNumberId: string, to: string, messageId: string, emoji: string): Promise<void> {
    const res = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'reaction', reaction: { message_id: messageId, emoji } }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
        const json: any = await res.json().catch(() => ({}));
        const err = json?.error;
        const msg = typeof err === 'string' ? err : (err?.error_user_msg || err?.message);
        throw new Error(msg ? `WhatsApp non ha accettato la reazione: ${msg}` : `WhatsApp non ha accettato la reazione (${res.status}).`);
    }
}

export async function deleteKapsoWebhook(apiKey: string, phoneNumberId: string, webhookId: string): Promise<void> {
    await kapso(apiKey, `/whatsapp/phone_numbers/${encodeURIComponent(phoneNumberId)}/webhooks/${encodeURIComponent(webhookId)}`, { method: 'DELETE' }).catch(() => undefined);
}
