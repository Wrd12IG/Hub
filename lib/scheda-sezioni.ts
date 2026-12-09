/**
 * lib/scheda-sezioni.ts
 *
 * Le sezioni della nuova scheda cliente (/clienti/[id]) e gli strumenti che stanno in ognuna: tutto quello che c'era
 * nella scheda classica e nelle sue pagine, messo in ordine. Pura: la pagina decide come disegnarle.
 */

export type SezioneId = 'risultati' | 'andamento' | 'campagne' | 'social' | 'sito' | 'contenuti' | 'lavoro' | 'ai' | 'setup';

/** Le parti della scheda classica mostrate dentro una sezione (components: client-detail-view.tsx). */
export type ClassicPart = 'overview' | 'intelligence' | 'campaigns' | 'mediaplan' | 'settings' | 'heatmaps';

export interface Strumento {
    label: string;
    /** Una riga: che cosa ci trovi. */
    desc: string;
    href: (id: string) => string;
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
        hint: 'il periodo che scegli: spesa e risultati, sito, audit SEO, ricerca, account e concorrenza',
        strumenti: [
            { label: 'KPI del cliente', desc: 'i KPI del profilo mese per mese', href: (id) => `/clients/${id}/dealer-kpi` },
            { label: 'Report PDF', desc: 'il report del periodo da mandare', href: (id) => `/report-pdf/${id}` },
            { label: 'Growth report', desc: 'crescita e opportunità', href: (id) => `/reports?client=${id}` },
        ],
        classic: ['overview'],
    },
    {
        id: 'campagne', label: 'Campagne', report: true,
        hint: 'le campagne Meta e Google Ads, il piano media e le automazioni',
        strumenti: [
            { label: 'Meta Ads', desc: 'campagne, gruppi, annunci e risultati', href: (id) => `/clients/${id}/meta-ads`, connected: (c) => !!c.metaAdAccountId },
            { label: 'Google Ads', desc: 'campagne, parole chiave e conversioni', href: (id) => `/clients/${id}/google-ads`, connected: (c) => !!c.googleAdAccountId },
            { label: 'Nuova campagna Meta', desc: 'crea una campagna guidata', href: (id) => `/clients/${id}/meta-ads/new` },
            { label: 'Automazioni Ads', desc: 'regole e controlli automatici', href: (id) => `/clients/${id}/ads-automation` },
        ],
        classic: ['campaigns', 'mediaplan'],
    },
    {
        id: 'social', label: 'Social', report: true,
        hint: 'i profili organici e la scheda Google',
        strumenti: [
            { label: 'Instagram', desc: 'post, reel, copertura e follower', href: (id) => `/clients/${id}/instagram`, connected: (c) => !!w(c).instagram },
            { label: 'Facebook', desc: 'pagina, post e interazioni', href: (id) => `/clients/${id}/facebook`, connected: (c) => !!(w(c).facebook_page || c.metaPageId) },
            { label: 'LinkedIn', desc: 'pagina aziendale e post', href: (id) => `/clients/${id}/linkedin`, connected: (c) => !!(c.hasLinkedinToken || w(c).linkedin_organic) },
            { label: 'TikTok', desc: 'video e visualizzazioni', href: (id) => `/clients/${id}/tiktok`, connected: (c) => !!(c.hasTiktokToken || w(c).tiktok) },
            { label: 'YouTube', desc: 'canale, video e iscritti', href: (id) => `/clients/${id}/youtube`, connected: (c) => !!c.hasYoutubeToken },
            { label: 'Schede Google', desc: 'chiamate, indicazioni, recensioni', href: (id) => `/clients/${id}/gbp`, connected: (c) => !!((c.gbpLocations && c.gbpLocations.length) || c.gbpLocationId || (w(c).gbp && w(c).gbp!.length)) },
        ],
        classic: [],
    },
    {
        id: 'sito', label: 'Sito', report: true,
        hint: 'traffico, ricerca su Google, salute del sito, heatmap',
        strumenti: [
            { label: 'Google Analytics 4', desc: 'sessioni, canali, conversioni', href: (id) => `/clients/${id}/ga4`, connected: (c) => !!c.ga4PropertyId },
            { label: 'Search Console', desc: 'ricerche, clic e posizioni su Google', href: (id) => `/clients/${id}/search-console`, connected: (c) => !!w(c).searchconsole },
            { label: 'Monitor sito', desc: 'il sito risponde? pagine rotte e velocità', href: (id) => `/clients/${id}/site-monitor` },
            { label: 'Klaviyo', desc: 'mail e automazioni', href: (id) => `/clients/${id}/klaviyo` },
            { label: 'Awin', desc: 'affiliazione', href: (id) => `/clients/${id}/awin` },
        ],
        classic: ['heatmaps'],
    },
    {
        id: 'contenuti', label: 'Contenuti',
        hint: 'piano editoriale, idee, grafiche e brief',
        strumenti: [
            { label: 'Piano editoriale', desc: 'i post del mese e le approvazioni', href: (id) => `/clients/${id}/editorial-plan` },
            { label: 'Piano dei contenuti', desc: 'il PED generato con l\'AI', href: (id) => `/clients/${id}/ped-plan` },
            { label: 'Creative Lab', desc: 'genera grafiche e testi', href: (id) => `/clients/${id}/creative` },
            { label: 'Creative Board', desc: 'le grafiche e i file del cliente', href: (id) => `/documents?tab=media&client=${id}` },
            { label: 'Brief', desc: 'i brief raccolti', href: (id) => `/clients/${id}/briefs` },
        ],
        classic: [],
    },
    {
        id: 'lavoro', label: 'Lavoro',
        hint: 'task, progetti e calendario del cliente',
        strumenti: [
            { label: 'Task', desc: 'tutti i task del cliente', href: (id) => `/clients/${id}/tasks` },
            { label: 'Progetti', desc: 'i progetti aperti e chiusi', href: (id) => `/clients/${id}/projects` },
            { label: 'Calendario', desc: 'scadenze e attività', href: (id) => `/clients/${id}/calendar` },
            { label: 'Contatti e registro', desc: 'email, telefono, note dei contatti', href: (id) => `/clients/${id}/scheda` },
        ],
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
