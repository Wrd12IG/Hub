// WhatsApp: aiuti per l'Inbox che girano anche nel browser (niente crypto, niente database).

/** Ore passate dall'ultimo messaggio del cliente. Oltre 24 WhatsApp accetta solo modelli approvati da Meta. */
export function hoursSince(iso: string | null | undefined, now = Date.now()): number {
    const t = iso ? new Date(iso).getTime() : NaN;
    return Number.isFinite(t) ? (now - t) / 3_600_000 : Infinity;
}
export const canReplyFreely = (lastInboundAt: string | null | undefined, now = Date.now()) => hoursSince(lastInboundAt, now) < 24;

/** Testo da mostrare: toglie la descrizione tecnica che Kapso mette al posto della didascalia («Image attached (x.jpg) [Size…]»). */
export function displayText(text: string | null | undefined, hasAttachments: boolean): string {
    const t = String(text || '');
    if (hasAttachments && /^(Image|Sticker|Video|Audio|Document|File|Voice) attached \(/i.test(t)) return '';
    return t;
}

/** «oggi», «ieri» o la data, per i separatori della conversazione. */
export function dayLabel(iso: string, now = new Date()): string {
    const d = new Date(iso);
    const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (key(d) === key(now)) return 'Oggi';
    if (key(d) === key(yesterday)) return 'Ieri';
    return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** Numero leggibile: +39 340 120 4651 per gli italiani, altrimenti + e le cifre. */
export function formatPhone(digits: string): string {
    const d = String(digits || '').replace(/\D/g, '');
    if (/^39\d{9,10}$/.test(d)) { const n = d.slice(2); return `+39 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`; }
    return d ? `+${d}` : '';
}

/** L'Inbox è in prova: finché è false la vedono solo gli amministratori. Si apre a tutta la squadra mettendolo a true. */
export const INBOX_PER_TUTTA_LA_SQUADRA = false;
const STAFF_NON_AMMINISTRATORI_ESCLUSI = ['Cliente'];
export function puoVedereInboxWhatsapp(role: string | null | undefined): boolean {
    if (!role || STAFF_NON_AMMINISTRATORI_ESCLUSI.includes(role)) return false;
    return INBOX_PER_TUTTA_LA_SQUADRA || role === 'Amministratore';
}

/** Divide il testo in pezzi semplici e link (http/https o www.), per renderli cliccabili. */
export function splitLinks(text: string): { text: string; href?: string }[] {
    const out: { text: string; href?: string }[] = [];
    const re = /\b(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
    let last = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
        let url = m[0];
        const trail = /[.,;:!?)\]»"']+$/.exec(url)?.[0] || ''; // la punteggiatura dopo il link non ne fa parte
        url = url.slice(0, url.length - trail.length);
        if (m.index > last) out.push({ text: text.slice(last, m.index) });
        out.push({ text: url, href: /^https?:/i.test(url) ? url : `https://${url}` });
        last = m.index + url.length;
        re.lastIndex = last;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
}

export interface ConvState { lastInboundAt?: string | null; lastDirection?: string | null; readBy?: Record<string, string> | null; handledAt?: string | null; readBaseline?: string | null }

/** Non letta per questa persona: ognuno ha la sua lettura, aprirla io non la toglie agli altri. */
export function isUnreadFor(c: ConvState, uid: string | null | undefined): boolean {
    if (!uid || !c.lastInboundAt) return false;
    // readBaseline: conversazione importata dallo storico, già letta per tutti fino a quel momento
    const seen = [c.readBy?.[uid], c.readBaseline].filter(Boolean).sort().pop();
    return !seen || seen < c.lastInboundAt;
}

/**
 * Da rispondere: l'ultimo messaggio è del cliente e nessuno ha risposto (dall'Hub o dal telefono) né l'ha segnata come
 * gestita dopo quel messaggio. Leggerla non basta: resta qui finché qualcuno non fa qualcosa.
 */
export function needsReply(c: ConvState): boolean {
    if (c.lastDirection !== 'in' || !c.lastInboundAt) return false;
    return !(c.handledAt && c.handledAt >= c.lastInboundAt);
}

/** Come WhatsApp tratta un file: le foto solo JPEG/PNG, i video MP4/3GP, il resto parte come documento. */
export function waKindForMime(mime: string): 'image' | 'video' | 'audio' | 'document' {
    const m = (mime || '').toLowerCase();
    if (m === 'image/jpeg' || m === 'image/png') return 'image';
    if (m === 'video/mp4' || m === 'video/3gpp') return 'video';
    if (/^audio\/(aac|mp4|mpeg|amr|ogg)/.test(m)) return 'audio';
    return 'document';
}

/** Limiti di WhatsApp (MB) per tipo. */
export const WA_MAX_MB = { image: 5, video: 16, audio: 16, document: 100 } as const;

/** «da 3 ore», «da 2 giorni»: quanto aspetta il cliente. */
export function waitingFor(iso: string | null | undefined, now = Date.now()): string {
    const h = iso ? (now - new Date(iso).getTime()) / 3_600_000 : NaN;
    if (!Number.isFinite(h) || h < 1) return 'da poco';
    if (h < 24) return `da ${Math.floor(h)} ${Math.floor(h) === 1 ? 'ora' : 'ore'}`;
    const d = Math.floor(h / 24);
    return `da ${d} ${d === 1 ? 'giorno' : 'giorni'}`;
}

/**
 * Messaggi che WhatsApp non passa alle app collegate (sondaggi, «visualizza una volta», alcuni tipi nuovi: errore 131051)
 * o segnaposto tecnici di Kapso («[Reaction message]»): al posto del testo grezzo una nota chiara.
 */
export function systemNote(text: string | null | undefined, type?: string | null): string | null {
    const t = String(text || '').trim();
    if (type === 'unsupported' || /^\[Unsupported message/i.test(t)) return 'Questo messaggio non arriva nell\'Hub (WhatsApp non lo passa alle app collegate, es. sondaggi o «visualizza una volta»): aprilo sul telefono.';
    if (type === 'reaction' || /^\[Reaction message\]$/i.test(t)) return 'Ha reagito a un messaggio';
    if (/^\[Media - pending\]$/i.test(t)) return 'File in arrivo: se non compare, aprilo sul telefono.';
    if (/^\[[A-Za-z ]+ message\]$/.test(t)) return 'Messaggio di un tipo che l\'Hub non mostra: aprilo sul telefono.';
    return null;
}

/** Errori di consegna di WhatsApp in italiano (il resto resta com'è). */
export function deliveryError(err: string | null | undefined): string {
    const e = String(err || '');
    if (/re-?engagement|131047/i.test(e)) return 'Non consegnato: per WhatsApp sono passate più di 24 ore dall\'ultimo messaggio del cliente arrivato da quando il numero è collegato all\'Hub. Rispondi dal telefono.';
    if (/131051|unsupported/i.test(e)) return 'Non consegnato: tipo di messaggio non supportato.';
    if (/131026|undeliverable/i.test(e)) return 'Non consegnato: il numero non è raggiungibile su WhatsApp.';
    return e ? `Non consegnato: ${e}` : 'Non consegnato.';
}

/** Contatti che non sono clienti: non vanno abbinati a un cliente e non restano «da assegnare». */
export const CONTACT_KINDS = { squadra: 'Squadra', esterno: 'Collaboratore esterno' } as const;
export type ContactKind = keyof typeof CONTACT_KINDS;
export const KIND_PREFIX = '__kind:';
export const kindLabel = (k: string | null | undefined) => (k && k in CONTACT_KINDS ? CONTACT_KINDS[k as ContactKind] : null);
/** Da assegnare: né un cliente né un contatto interno o esterno. */
export const isUnassigned = (c: { clientId?: string | null; contactKind?: string | null }) => !c.clientId && !kindLabel(c.contactKind);
