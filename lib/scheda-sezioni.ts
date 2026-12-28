/**
 * lib/scheda-sezioni.ts
 *
 * Le sezioni della nuova scheda cliente (/clienti/[id]) e gli strumenti che stanno in ognuna: tutto quello che c'era
 * nella scheda classica e nelle sue pagine, messo in ordine. Pura: la pagina decide come disegnarle.
 */
import type { PlatformKey } from './report-metrics';

export type SezioneId = 'risultati' | 'andamento' | 'campagne' | 'piano' | 'social' | 'sito' | 'contenuti' | 'lavoro' | 'ai' | 'setup';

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
    /**
     * Sotto-schede della sezione: la prima è il contenuto della sezione; le altre aprono dentro la scheda una pagina di
     * dettaglio del cliente (components/scheda-pagine.tsx), così non si torna mai alle pagine vecchie.
     */
    viste?: { id: string; label: string; page?: string }[];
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
        viste: [{ id: 'periodo', label: 'Il periodo' }, { id: 'kpi', label: 'KPI mese per mese', page: 'dealer-kpi' }],
    },
    {
        id: 'campagne', label: 'Campagne', report: true,
        hint: 'le campagne Meta e Google Ads e il piano media',
        strumenti: [],
        classic: ['campaigns', 'mediaplan'],
        viste: [{ id: 'elenco', label: 'Tutte le campagne' }, { id: 'meta', label: 'Meta Ads', page: 'meta-ads' }, { id: 'google', label: 'Google Ads', page: 'google-ads' }, { id: 'audit', label: 'Audit annunci', page: 'audit-ads' }, { id: 'automazioni', label: 'Automazioni', page: 'ads-automation' }],
    },
    {
        id: 'piano', label: 'Piano marketing', report: true,
        hint: 'il budget dell\'anno diviso per modello, mese, canale ed evento, con i risultati compilati riga per riga',
        strumenti: [],
        classic: [],
        viste: [{ id: 'riepilogo', label: 'Riepilogo' }, { id: 'piano', label: 'Attività e risultati' }, { id: 'eventi', label: 'Eventi' }, { id: 'parametri', label: 'Parametri' }],
    },
    {
        id: 'social', label: 'Social', report: true,
        hint: 'i profili organici e la scheda Google: ultimi 30 giorni contro i 30 prima',
        strumenti: [],
        classic: [],
        viste: [{ id: 'riepilogo', label: 'Riepilogo' }, { id: 'instagram', label: 'Instagram', page: 'instagram' }, { id: 'facebook', label: 'Facebook', page: 'facebook' }, { id: 'linkedin', label: 'LinkedIn', page: 'linkedin' }, { id: 'tiktok', label: 'TikTok', page: 'tiktok' }, { id: 'youtube', label: 'YouTube', page: 'youtube' }, { id: 'google', label: 'Schede Google', page: 'gbp' }],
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
        viste: [{ id: 'riepilogo', label: 'Riepilogo' }, { id: 'ga4', label: 'Google Analytics', page: 'ga4' }, { id: 'search-console', label: 'Search Console', page: 'search-console' }, { id: 'audit', label: 'Audit SEO e AI', page: 'audit-seo' }, { id: 'monitor', label: 'Monitor sito', page: 'site-monitor' }, { id: 'klaviyo', label: 'Klaviyo', page: 'klaviyo' }, { id: 'awin', label: 'Awin', page: 'awin' }],
        platforms: ['ga4', 'searchconsole', 'klaviyo', 'awin'],
    },
    {
        id: 'contenuti', label: 'Contenuti',
        hint: 'piano editoriale, idee, grafiche e brief',
        strumenti: [], // disegnati nella scheda: components/scheda-inline.tsx
        classic: [],
        viste: [{ id: 'mese', label: 'Il piano del mese' }, { id: 'ai', label: 'Piano con l\'AI', page: 'ped-plan' }, { id: 'creative', label: 'Creative Lab', page: 'creative' }, { id: 'brief', label: 'Brief', page: 'briefs' }],
    },
    {
        id: 'lavoro', label: 'Lavoro',
        hint: 'task, progetti e calendario del cliente',
        strumenti: [], // disegnati nella scheda: components/scheda-inline.tsx
        classic: [],
        viste: [{ id: 'lavagna', label: 'Task e progetti' }, { id: 'contatti', label: 'Contatti e registro', page: 'scheda' }],
    },
    { id: 'ai', label: 'AI', hint: 'cosa sappiamo del cliente: pubblico, concorrenti, idee', strumenti: [], classic: ['intelligence'] },
    { id: 'setup', label: 'Setup', hint: 'collega Meta, Google, GA4, social, Clarity', strumenti: [], classic: ['settings'] },
];

/** Il piano marketing c'è per i concessionari (profilo KPI auto) e per chi ne ha già uno. */
export function haPianoMarketing(c: { kpiProfile?: string | null; marketingPlanYears?: number[] | null } | null | undefined): boolean {
    return !!c && (c.kpiProfile === 'auto' || (c.marketingPlanYears?.length ?? 0) > 0);
}

/** Le sezioni che questa persona vede: chi non vede i report (grafica, contenuti) non ha Andamento, Campagne, Piano, Social e Sito. */
export function sezioniPer(opts: { noReports: boolean; client?: { kpiProfile?: string | null; marketingPlanYears?: number[] | null } | null }): Sezione[] {
    return SEZIONI.filter((s) => !(s.report && opts.noReports) && (s.id !== 'piano' || haPianoMarketing(opts.client)));
}

export function sezioneDa(param: string | null | undefined, visibili: Sezione[]): Sezione {
    return visibili.find((s) => s.id === param) ?? visibili[0];
}

/** La sotto-scheda aperta: quella dell'indirizzo, altrimenti la prima (il contenuto della sezione). */
export function vistaDa(sezione: Sezione, param: string | null | undefined): { id: string; label: string; page?: string } | null {
    if (!sezione.viste?.length) return null;
    return sezione.viste.find((v) => v.id === param) ?? sezione.viste[0];
}

/** Dove sta nella scheda nuova una pagina di dettaglio del cliente (es. «meta-ads» → Campagne › Meta Ads). Pura. */
export function vistaPerPagina(page: string): { sezione: SezioneId; vista: string } | null {
    for (const s of SEZIONI) for (const v of s.viste ?? []) if (v.page === page) return { sezione: s.id, vista: v.id };
    return null;
}
