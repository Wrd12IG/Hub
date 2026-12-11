/**
 * lib/contenuti.ts
 *
 * «Contenuti»: il piano editoriale nella nuova interfaccia. Tre viste sullo stesso dato:
 * - Mese: un cliente, un mese, giorno per giorno come nei vecchi Excel del PED (si scrive direttamente nelle celle);
 * - Settimana: sette colonne con i contenuti di tutti i clienti;
 * - Calendario: la griglia del mese.
 * Pura (nessun I/O): la pagina legge da Firestore solo l'intervallo di date che mostra, qui si decide cosa va dove.
 */
import type { EditorialContent } from './data';

export type Vista = 'account' | 'mese' | 'settimana' | 'calendario';

/** I canali, nell'ordine delle colonne dei vecchi Excel. */
export const CANALI = [
    { key: 'facebook', short: 'FB', label: 'Facebook' },
    { key: 'instagram', short: 'IG', label: 'Instagram' },
    { key: 'igStories', short: 'IGS', label: 'Storie Instagram' },
    { key: 'fbStories', short: 'FBS', label: 'Storie Facebook' },
    { key: 'tiktok', short: 'TK', label: 'TikTok' },
    { key: 'youtube', short: 'YT', label: 'YouTube' },
    { key: 'linkedin', short: 'IN', label: 'LinkedIn' },
    { key: 'gbp', short: 'GBP', label: 'Google Business' },
] as const;
export type CanaleKey = (typeof CANALI)[number]['key'];

/** Gli stati, nell'ordine in cui un contenuto li attraversa. «Completato» = storico importato senza stato certo. */
export const STATI = ['Bozza', 'In grafica', 'In Approvazione', 'In Approvazione Cliente', 'Approvato', 'Programmato', 'Pubblicato', 'Spostato', 'Non Approvato', 'Completato'] as const;

/** I formati più usati (gli altri restano scrivibili a mano). */
export const FORMATI = ['Reel', 'Post', 'Carosello', 'Infografica', 'Storie', 'Articolo', 'Articolo LinkedIn', 'Motion graphic', 'UGC', 'Video lungo', 'Post solo testo'];

/** Colore dello stato: chiuso (verde), in uscita (blu), fermo da altri (giallo), da fare (grigio), andato storto (rosso). */
export function statoTone(stato: string): { bg: string; fg: string } {
    switch (stato) {
        case 'Pubblicato': case 'Completato': return { bg: '#E3F3EA', fg: '#1F8A5B' };
        case 'Programmato': case 'Approvato': return { bg: '#EAF0FD', fg: '#2E63E8' };
        case 'In Approvazione': case 'In Approvazione Cliente': return { bg: '#FFF6D1', fg: '#8A6A00' };
        case 'In grafica': return { bg: '#F1ECFD', fg: '#7B4FE0' };
        case 'Non Approvato': case 'Spostato': return { bg: '#FBEFEC', fg: '#C4442A' };
        default: return { bg: '#ECE9E1', fg: '#5A5850' };
    }
}

const pad = (n: number) => String(n).padStart(2, '0');
/** «2026-12-09» del giorno locale. */
export function dayKeyOf(d: Date): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/** Il giorno di pubblicazione di un contenuto («2026-12-09»), sia che la data sia solo il giorno sia che abbia l'ora. */
export function giornoDi(publicationDate?: string | null): string | null {
    if (!publicationDate) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(publicationDate)) return publicationDate;
    const d = new Date(publicationDate);
    return Number.isNaN(d.getTime()) ? null : dayKeyOf(d);
}

/** L'ora di pubblicazione («09:30»), se c'è. */
export function oraDi(publicationDate?: string | null): string | null {
    if (!publicationDate || /^\d{4}-\d{2}-\d{2}$/.test(publicationDate)) return null;
    const d = new Date(publicationDate);
    if (Number.isNaN(d.getTime())) return null;
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Il mese («2026-12») e i suoi giorni. */
export function giorniDelMese(mese: string): string[] {
    const [y, m] = mese.split('-').map(Number);
    const n = new Date(y, m, 0).getDate();
    return Array.from({ length: n }, (_, i) => `${mese}-${pad(i + 1)}`);
}

export function meseDi(d: Date): string { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }

export function spostaMese(mese: string, delta: number): string {
    const [y, m] = mese.split('-').map(Number);
    return meseDi(new Date(y, m - 1 + delta, 1));
}

/** Il lunedì della settimana di un giorno. */
export function lunediDi(giorno: string): string {
    const [y, m, d] = giorno.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const shift = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - shift);
    return dayKeyOf(date);
}

export function aggiungiGiorni(giorno: string, n: number): string {
    const [y, m, d] = giorno.split('-').map(Number);
    return dayKeyOf(new Date(y, m - 1, d + n));
}

/** I giorni della griglia del calendario: da lunedì prima dell'1 a domenica dopo la fine del mese. */
export function grigliaMese(mese: string): string[] {
    const giorni = giorniDelMese(mese);
    const start = lunediDi(giorni[0]);
    const endMonday = lunediDi(giorni[giorni.length - 1]);
    const out: string[] = [];
    for (let g = start; g <= aggiungiGiorni(endMonday, 6); g = aggiungiGiorni(g, 1)) out.push(g);
    return out;
}

/** Intervallo da leggere da Firestore per una vista: [da, a) sul campo publicationDate (stringa). */
export function intervallo(vista: Vista, mese: string, lunedi: string): { da: string; a: string } {
    if (vista === 'settimana' || vista === 'account') return { da: lunedi, a: aggiungiGiorni(lunedi, 7) };
    if (vista === 'calendario') { const g = grigliaMese(mese); return { da: g[0], a: aggiungiGiorni(g[g.length - 1], 1) }; }
    return { da: `${mese}-01`, a: `${spostaMese(mese, 1)}-01` };
}

/** Contenuti per giorno, in ordine di ora e poi di cliente. */
export function perGiorno<T extends Pick<EditorialContent, 'publicationDate' | 'clientId'>>(items: T[], nomeCliente: (id: string) => string = (id) => id): Record<string, T[]> {
    const out: Record<string, T[]> = {};
    for (const c of items) {
        const g = giornoDi(c.publicationDate);
        if (!g) continue;
        (out[g] ??= []).push(c);
    }
    for (const g of Object.keys(out)) {
        out[g].sort((a, b) => String(oraDi(a.publicationDate) ?? '').localeCompare(String(oraDi(b.publicationDate) ?? '')) || nomeCliente(a.clientId).localeCompare(nomeCliente(b.clientId)));
    }
    return out;
}

const GIORNI = ['DOM', 'LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB'];
/** «MER» come nella prima colonna degli Excel. */
export function sigla(giorno: string): string {
    const [y, m, d] = giorno.split('-').map(Number);
    return GIORNI[new Date(y, m - 1, d).getDay()];
}
export function weekend(giorno: string): boolean { const s = sigla(giorno); return s === 'SAB' || s === 'DOM'; }

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export function nomeMese(mese: string): string {
    const [y, m] = mese.split('-').map(Number);
    return `${MESI[m - 1]} ${y}`;
}
export function etichettaSettimana(lunedi: string): string {
    const fine = aggiungiGiorni(lunedi, 6);
    const [, m1, d1] = lunedi.split('-').map(Number);
    const [y2, m2, d2] = fine.split('-').map(Number);
    return m1 === m2 ? `${d1}–${d2} ${MESI[m2 - 1]} ${y2}` : `${d1} ${MESI[m1 - 1]} – ${d2} ${MESI[m2 - 1]} ${y2}`;
}

/** È chiuso (non va più lavorato)? */
export function chiuso(stato: string): boolean { return stato === 'Pubblicato' || stato === 'Completato'; }

/** La frase in testa: quanti contenuti, quanti già usciti, quanti da preparare, quanti in ritardo. */
export function riepilogo(items: Pick<EditorialContent, 'status' | 'publicationDate'>[], oggi: string, dove: string): string {
    if (items.length === 0) return `Nessun contenuto ${dove}.`;
    const usciti = items.filter((c) => chiuso(c.status)).length;
    const ritardo = items.filter((c) => !chiuso(c.status) && c.status !== 'Spostato' && (giornoDi(c.publicationDate) ?? '9') < oggi).length;
    const daFare = items.length - usciti - ritardo;
    const parti = [`${items.length} ${items.length === 1 ? 'contenuto' : 'contenuti'} ${dove}`, `${usciti} ${usciti === 1 ? 'uscito' : 'usciti'}`];
    if (daFare > 0) parti.push(`${daFare} da preparare`);
    if (ritardo > 0) parti.push(`${ritardo} in ritardo`);
    return parti.join(', ') + '.';
}

/** In ritardo: la data è passata e non è uscito. */
export function inRitardo(c: Pick<EditorialContent, 'status' | 'publicationDate'>, oggi: string): boolean {
    return !chiuso(c.status) && c.status !== 'Spostato' && (giornoDi(c.publicationDate) ?? '9') < oggi;
}

/** Un contenuto nuovo, vuoto, per un cliente e un giorno (Bozza: lo vede solo il team). */
export function nuovoContenuto(clientId: string, giorno: string): Omit<EditorialContent, 'id'> {
    return {
        clientId, topic: '', focus: '', format: '', status: 'Bozza', publicationDate: giorno, copy: '',
        facebook: false, instagram: false, igStories: false, fbStories: false, linkedin: false, tiktok: false, youtube: false, gbp: false,
    };
}

/** Il titolo da mostrare su una scheda: il focus (di cosa parla) se c'è, altrimenti il topic, altrimenti l'inizio della caption. */
export function titoloDi(c: Pick<EditorialContent, 'topic' | 'focus' | 'copy'>): string {
    const t = (c.focus || '').trim() || (c.topic || '').trim() || (c.copy || '').trim().slice(0, 60);
    return t || 'Senza titolo';
}

/**
 * L'account di un cliente: il «Social Media Manager Assegnato/a» della scheda; se manca, il primo di managedBy che esiste.
 * Come la colonna «Referente» dell'elenco Clienti.
 */
export function accountDi(c: { socialManagerId?: string | null; managedBy?: string[] | null } | undefined, esiste: (id: string) => boolean): string | null {
    if (!c) return null;
    if (c.socialManagerId && esiste(c.socialManagerId)) return c.socialManagerId;
    return (c.managedBy ?? []).find((id) => esiste(id)) ?? null;
}

/** I contenuti divisi per account: prima chi guarda, poi gli altri in ordine di nome, «senza account» in fondo. */
export function perAccount<T extends { clientId: string }>(items: T[], accountOf: (clientId: string) => string | null, nomeAccount: (id: string) => string, io?: string): { accountId: string | null; items: T[] }[] {
    const map = new Map<string | null, T[]>();
    for (const c of items) {
        const a = accountOf(c.clientId);
        if (!map.has(a)) map.set(a, []);
        map.get(a)!.push(c);
    }
    return Array.from(map.entries())
        .map(([accountId, list]) => ({ accountId, items: list }))
        .sort((x, y) => {
            if (x.accountId === null) return 1;
            if (y.accountId === null) return -1;
            if (io && x.accountId === io) return -1;
            if (io && y.accountId === io) return 1;
            return nomeAccount(x.accountId).localeCompare(nomeAccount(y.accountId));
        });
}
