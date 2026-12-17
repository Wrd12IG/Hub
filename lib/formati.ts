/**
 * lib/formati.ts
 *
 * «Formati»: le misure da avere a portata di mano. Due parti:
 *  - SOCIAL: le misure standard per piattaforma (uguali per tutti i clienti), verificate a dicembre 2026;
 *  - per ogni cliente (Firestore clientFormats/{clientId}): le misure del suo sito e le note (font, colori, cosa evitare…),
 *    scritte e aggiornate da chiunque dello staff.
 */

export interface SocialFormat {
    nome: string;
    /** Larghezza × altezza in pixel. */
    misura: string;
    rapporto?: string;
    nota?: string;
}

export interface SocialPlatform {
    id: string;
    nome: string;
    formati: SocialFormat[];
}

/** Aggiornato a dicembre 2026. Le zone libere sono quelle coperte dall'interfaccia dell'app (nome, didascalia, pulsanti). */
export const SOCIAL_VERIFICATO = 'dicembre 2026';

export const SOCIAL: SocialPlatform[] = [
    {
        id: 'instagram', nome: 'Instagram', formati: [
            { nome: 'Post verticale', misura: '1080 × 1350', rapporto: '4:5', nota: 'Il più usato nel feed.' },
            { nome: 'Post 3:4', misura: '1080 × 1440', rapporto: '3:4', nota: 'Come appare nella griglia del profilo.' },
            { nome: 'Post quadrato', misura: '1080 × 1080', rapporto: '1:1' },
            { nome: 'Carosello', misura: '1080 × 1350', rapporto: '4:5', nota: 'Tutte le slide della stessa misura.' },
            { nome: 'Reel', misura: '1080 × 1920', rapporto: '9:16', nota: 'Testi lontani dal bordo basso: c\'è la didascalia.' },
            { nome: 'Copertina reel', misura: '1080 × 1920', rapporto: '9:16', nota: 'Lascia liberi 480 px sopra e sotto: nella griglia si vede tagliata.' },
            { nome: 'Storia', misura: '1080 × 1920', rapporto: '9:16', nota: 'Lascia liberi 310 px sopra e sotto.' },
            { nome: 'Foto profilo', misura: '320 × 320', rapporto: '1:1', nota: 'Si vede tonda.' },
        ],
    },
    {
        id: 'facebook', nome: 'Facebook', formati: [
            { nome: 'Post verticale', misura: '1080 × 1350', rapporto: '4:5' },
            { nome: 'Post quadrato', misura: '1080 × 1080', rapporto: '1:1' },
            { nome: 'Post orizzontale / link', misura: '1200 × 630', rapporto: '1.91:1' },
            { nome: 'Storia e reel', misura: '1080 × 1920', rapporto: '9:16' },
            { nome: 'Copertina pagina', misura: '851 × 315', nota: 'Su telefono si taglia ai lati: niente testo vicino ai bordi.' },
            { nome: 'Copertina evento', misura: '1920 × 1005' },
        ],
    },
    {
        id: 'linkedin', nome: 'LinkedIn', formati: [
            { nome: 'Post verticale', misura: '1080 × 1350', rapporto: '4:5' },
            { nome: 'Post quadrato', misura: '1080 × 1080', rapporto: '1:1' },
            { nome: 'Immagine del link', misura: '1200 × 627', rapporto: '1.91:1' },
            { nome: 'Documento (carosello PDF)', misura: '1080 × 1350', rapporto: '4:5', nota: 'Si carica come PDF.' },
            { nome: 'Copertina pagina aziendale', misura: '1128 × 191' },
            { nome: 'Copertina profilo personale', misura: '1584 × 396' },
            { nome: 'Foto profilo', misura: '400 × 400', rapporto: '1:1' },
        ],
    },
    {
        id: 'tiktok', nome: 'TikTok', formati: [
            { nome: 'Video', misura: '1080 × 1920', rapporto: '9:16', nota: 'Testi lontani dal lato destro (pulsanti) e dal basso.' },
            { nome: 'Foto profilo', misura: '200 × 200', rapporto: '1:1' },
        ],
    },
    {
        id: 'youtube', nome: 'YouTube', formati: [
            { nome: 'Video', misura: '1920 × 1080', rapporto: '16:9' },
            { nome: 'Shorts', misura: '1080 × 1920', rapporto: '9:16' },
            { nome: 'Miniatura', misura: '1280 × 720', rapporto: '16:9' },
            { nome: 'Banner canale', misura: '2560 × 1440', nota: 'Testi e logo nell\'area centrale 1546 × 423: è l\'unica che si vede ovunque.' },
            { nome: 'Foto profilo', misura: '800 × 800', rapporto: '1:1' },
        ],
    },
    {
        id: 'pinterest', nome: 'Pinterest', formati: [
            { nome: 'Pin', misura: '1000 × 1500', rapporto: '2:3' },
        ],
    },
    {
        id: 'x', nome: 'X', formati: [
            { nome: 'Post', misura: '1600 × 900', rapporto: '16:9', nota: 'Vanno bene anche 1080 × 1080 e 1080 × 1350.' },
            { nome: 'Intestazione', misura: '1500 × 500', rapporto: '3:1' },
        ],
    },
];

/** Le voci più comuni dei siti, da aggiungere con un clic alla scheda di un cliente. */
export const SITO_VOCI = ['Slider home', 'Immagine in evidenza articolo', 'Banner promo', 'Popup', 'Logo', 'Favicon', 'Immagine di condivisione (OG)', 'Pagina offerta / landing', 'Newsletter / DEM'] as const;

export interface FormatoCliente {
    id: string;
    voce: string;
    misura: string;
    nota?: string;
}

export interface FormatiCliente {
    voci: FormatoCliente[];
    note: string;
    updatedAt?: string;
    updatedBy?: string;
    updatedByName?: string;
}

export const VUOTO: FormatiCliente = { voci: [], note: '' };

/** Da un documento Firestore (qualunque cosa ci sia) ai formati di un cliente, scartando le voci vuote. */
export function leggiFormati(raw: unknown): FormatiCliente {
    const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const voci = Array.isArray(d.voci) ? d.voci : [];
    return {
        voci: voci
            .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object')
            .map((v, i) => ({ id: typeof v.id === 'string' && v.id ? v.id : `v${i}`, voce: String(v.voce ?? ''), misura: String(v.misura ?? ''), ...(v.nota ? { nota: String(v.nota) } : {}) }))
            .filter((v) => v.voce.trim() || v.misura.trim()),
        note: typeof d.note === 'string' ? d.note : '',
        ...(typeof d.updatedAt === 'string' ? { updatedAt: d.updatedAt } : {}),
        ...(typeof d.updatedByName === 'string' ? { updatedByName: d.updatedByName } : {}),
    };
}

/** Quanti dati ha la scheda di un cliente: per la lista (0 = scheda da fare). */
export function contaFormati(f: FormatiCliente | undefined): number {
    if (!f) return 0;
    return f.voci.length + (f.note.trim() ? 1 : 0);
}

/** Pulisce prima di salvare: niente righe vuote, spazi tolti, note vuote omesse. */
export function perSalvare(f: FormatiCliente, by: { id: string; name: string }, now = new Date()): FormatiCliente {
    return {
        voci: f.voci
            .map((v) => ({ id: v.id, voce: v.voce.trim(), misura: v.misura.trim(), ...(v.nota?.trim() ? { nota: v.nota.trim() } : {}) }))
            .filter((v) => v.voce || v.misura),
        note: f.note.trim(),
        updatedAt: now.toISOString(),
        updatedBy: by.id,
        updatedByName: by.name,
    };
}
