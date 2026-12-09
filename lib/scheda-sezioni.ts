/**
 * lib/scheda-sezioni.ts
 *
 * Le sezioni della nuova scheda cliente (/clienti/[id]) e gli strumenti che stanno in ognuna: tutto quello che c'era
 * nella scheda classica e nelle sue pagine, messo in ordine. Pura: la pagina decide come disegnarle.
 */
import type { PlatformKey } from './report-metrics';

export type SezioneId = 'risultati' | 'andamento' | 'campagne' | 'social' | 'sito' | 'contenuti' | 'lavoro' | 'ai' | 'setup';

/** Le parti della scheda classica mostrate dentro una sezione (components: client-detail-view.tsx). */
export type ClassicPart = 'overview' | 'intelligence' | 'campaigns' | 'mediaplan' | 'settings' | 'heatmaps';

export interface Strumento {
    label: string;
    /** Una riga: che cosa ci trovi. */
    desc: string;
    /** Dove porta. `c` è il cliente, per i collegamenti che dipendono da un suo dato (es. il progetto Clarity). */
    href: (id: string, c?: ClientLike) => string;
    /** true/false se si sa se la fonte è collegata; undefined se non c'entra. */
    connected?: (c: ClientLike) => boolean;
}

export interface Sezione {
    id: SezioneId;
    label: string;
    /** Sotto il titolo della sezione. */
    hint: string;
    strumenti: Strumento[];
    classic: ClassicPart[];
    /** Piattaforme di cui mostrare i numeri nella sezione (components/platform-panels.tsx). */
    platforms?: PlatformKey[];
    /** Riservata a chi vede i report (grafica e contenuti no: lib/report-access.ts). */
    report?: boolean;
}

export interface ClientLike {
    metaAdAccountId?: string | null;
    googleAdAccountId?: string | null;
    ga4PropertyId?: string | null;
    clarityProjectId?: string | null;
    hasYoutubeToken?: boolean;
    hasTiktokToken?: boolean;
    hasLinkedinToken?: boolean;
    gbpLocations?: unknown[] | null;
    gbpLocationId?: string | null;
    windsorAccounts?: { instagram?: string; searchconsole?: string; linkedin_organic?: string; facebook_page?: string; gbp?: string[]; tiktok?: string } | null;
    metaPageId?: string | null;
}

const w = (c: ClientLike) => c.windsorAccounts ?? {};

export const SEZIONI: Sezione[] = [
    { id: 'risultati', label: 'Risultati', hint: 'come va il mese, lavoro aperto, contenuti fermi, contatti', strumenti: [], classic: [] },
    {
        id: 'andamento', label: 'Andamento', report: true,
        hint: 'il periodo che scegli: spesa e risultati, sito, audit SEO, ricerca, account e concorrenza; il Report PDF è nella barra del periodo',
        strumenti: [],
        classic: ['overview'],
    },
    {
        id: 'campagne', label: 'Campagne', report: true,
        hint: 'le campagne Meta e Google Ads e il piano media',
        strumenti: [],
        classic: ['campaigns', 'mediaplan'],
    },
    {
        id: 'social', label: 'Social', report: true,
        hint: 'i profili organici e la scheda Google: ultimi 30 giorni contro i 30 prima',
        strumenti: [],
        classic: [],
        platforms: ['instagram', 'facebook_page', 'linkedin_organic', 'tiktok', 'youtube', 'gbp'],
    },
    {
        id: 'sito', label: 'Sito', report: true,
        hint: 'traffico, ricerca su Google, mail e affiliazione: ultimi 30 giorni contro i 30 prima',
        strumenti: [
            { label: 'Clarity', desc: 'mappe di calore e registrazioni delle visite (si aprono su Clarity)', href: (id, c) => (c?.clarityProjectId ? `https://clarity.microsoft.com/projects/view/${c.clarityProjectId}/dashboard?date=Last%2030%20days` : `/clienti/${id}?sezione=setup`), connected: (c) => !!c.clarityProjectId },
        ],
        // Le heatmap di Clarity non si possono mostrare dentro l'Hub (Microsoft lo blocca): basta il collegamento sopra
        classic: [],
        platforms: ['ga4', 'searchconsole', 'klaviyo', 'awin'],
    },
    {
        id: 'contenuti', label: 'Contenuti',
        hint: 'piano editoriale, idee, grafiche e brief',
        strumenti: [], // disegnati nella scheda: components/scheda-inline.tsx
        classic: [],
    },
    {
        id: 'lavoro', label: 'Lavoro',
        hint: 'task, progetti e calendario del cliente',
        strumenti: [], // disegnati nella scheda: components/scheda-inline.tsx
        classic: [],
    },
    { id: 'ai', label: 'AI', hint: 'cosa sappiamo del cliente: pubblico, concorrenti, idee', strumenti: [], classic: ['intelligence'] },
    { id: 'setup', label: 'Setup', hint: 'collega Meta, Google, GA4, social, Clarity', strumenti: [], classic: ['settings'] },
];

/** Le sezioni che questa persona vede: chi non vede i report (grafica, contenuti) non ha Andamento, Campagne, Social e Sito. */
export function sezioniPer(opts: { noReports: boolean }): Sezione[] {
    return SEZIONI.filter((s) => !(s.report && opts.noReports));
}

export function sezioneDa(param: string | null | undefined, visibili: Sezione[]): Sezione {
    return visibili.find((s) => s.id === param) ?? visibili[0];
}
