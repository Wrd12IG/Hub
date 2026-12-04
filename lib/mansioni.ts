/**
 * lib/mansioni.ts
 *
 * La mansione di una persona dello staff (Account, Graphic designer, Content creator) decide cosa mostra il suo Cruscotto.
 * È separata dal `role` (Amministratore / Project Manager / Collaboratore), che resta quello che decide gli accessi:
 * cambiare mansione non apre né chiude nessuna pagina. Pura: i dati arrivano da fuori.
 */
export const MANSIONI = ['Account', 'Graphic designer', 'Content creator'] as const;
export type Mansione = (typeof MANSIONI)[number];

/** Le parole che il Cruscotto usa per ogni mansione. */
export const MANSIONE_INFO: Record<Mansione, { short: string; focus: string }> = {
    Account: { short: 'Account', focus: 'i tuoi clienti' },
    'Graphic designer': { short: 'Grafica', focus: 'la grafica da preparare' },
    'Content creator': { short: 'Contenuti', focus: 'video e riprese da preparare' },
};

export function isMansione(x: unknown): x is Mansione {
    return typeof x === 'string' && (MANSIONI as readonly string[]).includes(x);
}

export function mansioneOf(user: { mansione?: unknown } | null | undefined): Mansione | null {
    return isMansione(user?.mansione) ? user!.mansione as Mansione : null;
}

/** I clienti che la persona segue: responsabile, social manager o PM di backup (la stessa regola della scheda cliente). */
export function myClientIds(clients: Array<{ id: string; managedBy?: string[]; socialManagerId?: string | null; backupManagerId?: string | null }>, userId: string): Set<string> {
    const out = new Set<string>();
    for (const c of clients) {
        if ((c.managedBy ?? []).includes(userId) || c.socialManagerId === userId || c.backupManagerId === userId) out.add(c.id);
    }
    return out;
}

/** Un contenuto del piano editoriale come lo serve /api/cruscotto: solo quello che serve per capire cosa manca. */
export interface ProductionItem {
    id: string;
    clientId: string;
    topic: string;
    format: string;
    publicationDate: string; // AAAA-MM-GG
    status: string;
    hasMedia: boolean;
    hasVideo: boolean;
    hasCopy: boolean;
    approval: 'requested' | 'approved' | 'changes' | null;
    comment: string | null;
    taskIds: string[];
}

/** Reel, video, TikTok, YouTube, Shorts: roba da girare e montare, non da impaginare. */
export function isVideoFormat(format: string): boolean {
    return /reel|video|tiktok|short|youtube|podcast/i.test(format || '');
}

/** Il contenuto tocca a questa mansione? Grafica: tutto ciò che non è video. Content creator: i video. Account: tutto. */
export function belongsTo(item: Pick<ProductionItem, 'format'>, m: Mansione): boolean {
    if (m === 'Account') return true;
    const video = isVideoFormat(item.format);
    return m === 'Content creator' ? video : !video;
}

/** Manca il pezzo che produce questa mansione? Grafica: immagini; content creator: il video. */
export function missingFor(item: ProductionItem, m: Mansione): boolean {
    if (item.status === 'Pubblicato') return false;
    if (m === 'Content creator') return !item.hasVideo;
    if (m === 'Graphic designer') return !item.hasMedia;
    return !item.hasMedia || !item.hasCopy;
}

/**
 * Da preparare: i contenuti dei prossimi `days` giorni (oggi compreso) di questa mansione a cui manca il loro pezzo,
 * dal più vicino. Quelli con modifiche chieste dal cliente stanno nella loro lista, non qui.
 */
export function productionQueue(items: ProductionItem[], m: Mansione, today: string, days = 14): ProductionItem[] {
    const end = addDays(today, days - 1);
    return items
        .filter((i) => i.publicationDate >= today && i.publicationDate <= end && i.approval !== 'changes' && belongsTo(i, m) && missingFor(i, m))
        .sort((a, b) => a.publicationDate.localeCompare(b.publicationDate) || a.clientId.localeCompare(b.clientId));
}

/** Le modifiche che i clienti hanno chiesto sui contenuti di questa mansione, dal più vicino all'uscita. */
export function changesFor(items: ProductionItem[], m: Mansione): ProductionItem[] {
    return items
        .filter((i) => i.approval === 'changes' && i.status !== 'Pubblicato' && belongsTo(i, m))
        .sort((a, b) => a.publicationDate.localeCompare(b.publicationDate));
}

/** Giorni da oggi a una data AAAA-MM-GG (0 = oggi, negativo = passata). */
export function daysUntil(day: string, today: string): number {
    return Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

export function addDays(day: string, n: number): string {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/** «oggi», «domani», «tra 5 giorni». */
export function whenLabel(day: string, today: string): string {
    const n = daysUntil(day, today);
    if (n < 0) return n === -1 ? 'ieri' : `${-n} g fa`;
    if (n === 0) return 'oggi';
    if (n === 1) return 'domani';
    return `tra ${n} giorni`;
}
