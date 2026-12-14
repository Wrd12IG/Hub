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
