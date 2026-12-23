/**
 * lib/reporting.ts
 *
 * Aggregates a single client's marketing data across whichever Windsor.ai
 * connectors that client has mapped — Meta Ads/Google Ads/GA4 via the existing
 * metaAdAccountId/googleAdAccountId/ga4PropertyId fields (Setup API tab),
 * Instagram/Search Console/LinkedIn via `Client.windsorAccounts` (lib/data.ts).
 * Used by app/api/clients/[id]/reporting/route.ts for the "Report Marketing"
 * tab (components/MarketingReportTab.tsx) — Fase 1 della roadmap marketing
 * platform.
 *
 * Each platform's fields are intentionally minimal for this first slice — add
 * fields here as the dashboard UI grows, rather than over-fetching up front.
 */

import { getData } from './windsor-client';
import { withMetaDerived } from './meta-metrics';
import { dailyFromRows, metricRowsFromRows, withSumColumn, type DailyPoint, type DailyFieldMap, type MetricRow } from './report-series';
import { PLATFORM_DEFS } from './report-metrics';
import { getGA4Totals, getGA4Daily } from './ga4-client';
import { getSearchConsoleTotals, getSearchConsoleDaily } from './search-console-client';
import { getKlaviyoTotals, getKlaviyoFlowTotals, toKlaviyoTimeframe, presetToKlaviyoTimeframe } from './klaviyo-client';
import { getAwinTotals } from './awin-client';
import { resolvePublicChannel, getPublicVideos } from './youtube-public';
import { youtubePeriodStats, youtubeDailyRows } from './youtube-report';
import { getGoogleAdsAccountTotals as getGoogleAdsAccountTotalsDirect, getGoogleAdsDailySeries } from './google-ads-client';
import { getGoogleAdsAccountTotalsViaComposio } from './google-ads-composio';
import { isComposioConfigured } from './composio-client';

// Fonte Google Ads: l'API diretta resta quella di default. Composio si attiva solo con
// GOOGLE_ADS_SOURCE=composio (e COMPOSIO_API_KEY), così il pilota non tocca la produzione finché non è provato.
const getGoogleAdsAccountTotals = (customerId: string, from: string, to: string) =>
    process.env.GOOGLE_ADS_SOURCE === 'composio' && isComposioConfigured()
        ? getGoogleAdsAccountTotalsViaComposio(customerId, from, to)
        : getGoogleAdsAccountTotalsDirect(customerId, from, to);
import type { Client } from './data';
import { reportTargets } from './client-sites';

// metaAdAccountId/googleAdAccountId/ga4PropertyId are set by the existing "Setup
// API" tab (components/PlatformConnections.tsx) and stored on the client's
// Firestore doc, but aren't part of the typed Client interface (the codebase
// stores several fields this way, read back via `...doc.data()`). Accept them
// here too so a client only has to configure Meta/Google Ads/GA4 once, in the
// place staff already knows, instead of re-entering the same ids for Windsor.
type ClientReportSource = Pick<Client, 'windsorAccounts'> & {
    metaAdAccountId?: string;
    /** Solo Meta: prefisso del nome campagna (clienti senza account proprio, campagne nell'account agenzia). */
    metaCampaignFilter?: string;
    googleAdAccountId?: string;
    ga4PropertyId?: string;
    /**
     * I siti del cliente (lib/client-sites.ts), se ne ha più d'uno: il report legge l'Analytics e la Search Console di ciascuno,
     * una voce per sito. Senza, valgono `ga4PropertyId` e `windsorAccounts.searchconsole` come sempre.
     */
    sites?: unknown;
    /**
     * Klaviyo non sta sul documento del cliente come gli altri: la chiave è
     * cifrata nella sottocollection `integrations`. La risolve la route e la
     * passa qui, così questo modulo resta senza dipendenze da Firestore.
     */
    klaviyo?: { apiKey: string; conversionMetricId?: string; cacheKey?: string };
    /** Id advertiser Awin del cliente; il token è di agenzia (AWIN_API_TOKEN). */
    awinAdvertiserId?: string;
    /** Canale YouTube pubblico (solo ID canale): sta in `integrations`, lo risolve il servizio e lo passa qui. */
    youtube?: { channelId: string };
};

export interface PlatformReport {
    platform: 'facebook' | 'facebook_page' | 'instagram' | 'google_ads' | 'ga4' | 'searchconsole' | 'linkedin_organic' | 'tiktok' | 'gbp' | 'klaviyo' | 'awin' | 'youtube';
    /** Set for platforms that can have several accounts per client (GBP: one per sede). */
    accountLabel?: string;
    connected: boolean;
    error?: string;
    rows: Record<string, string | number | undefined>[];
    /** Same shape as `rows`, for the comparison window. Empty when not comparing. */
    previousRows?: Record<string, string | number | undefined>[];
    /** Andamento giornaliero del periodo corrente (solo canali a pagamento: Meta e Google Ads). Opzionale: se non arriva, il resto del report c'è comunque. */
    series?: DailyPoint[];
    /** Andamento giornaliero con le metriche della piattaforma (una riga per giorno, chiavi del report). Opzionale come `series`. */
    daily?: MetricRow[];
    /** Solo Meta Ads: le campagne del periodo con spesa e lead, dalla più costosa. Facoltativo come `daily`. */
    campaigns?: { name: string; spend: number; leads: number; clicks: number; impressions: number }[];
}

// ⚠️ Every field id below must exist in that connector's Windsor catalogue.
// Windsor does NOT reject an unknown field id — it returns the column filled
// with nulls, so a typo shows up as an empty dashboard with no error anywhere.
// Verify ids against the connector's field list (MCP get_fields, or
// GET /{connector}/fields) before adding any; several of these were wrong in
// the first pass precisely because they were guessed from the platforms' own
// API naming (activeUsers, totalRevenue, followers, actions... none exist).
// ga4, searchconsole, klaviyo, awin e google_ads NON passano da Windsor: i primi due sono letti
// nativi da Google col service account dell'agenzia, il terzo dall'API Klaviyo
// con una chiave privata per cliente. Restano nel tipo PlatformReport (la UI li
// mostra come gli altri) ma non hanno un connector qui.
type WindsorPlatform = Exclude<PlatformReport['platform'], 'ga4' | 'searchconsole' | 'klaviyo' | 'awin' | 'google_ads' | 'youtube'>;

/**
 * Colonne giornaliere per piattaforma Windsor: verificate il 19/10/2026 con letture vere (30 giorni di valori, non colonne
 * nulle): Instagram reach/likes/views/follower_count_1d, LinkedIn impression/click/like/visite, GBP le quattro azioni.
 * Meta Ads ha la sua serie (`series`, spesa e lead).
 */
const DAILY_MAPS: Partial<Record<string, { fields: string[]; map: DailyFieldMap }>> = {
    instagram: {
        fields: ['reach', 'likes', 'views', 'follower_count_1d'],
        map: { reach: { field: 'reach' }, likes: { field: 'likes' }, views: { field: 'views' }, new_followers: { field: 'follower_count_1d' } },
    },
    linkedin_organic: {
        fields: ['account_analytics_impression_count', 'account_analytics_click_count', 'account_analytics_like_count', 'all_page_views'],
        map: {
            account_analytics_impression_count: { field: 'account_analytics_impression_count' },
            account_analytics_click_count: { field: 'account_analytics_click_count' },
            account_analytics_like_count: { field: 'account_analytics_like_count' },
            page_views: { field: 'all_page_views' },
        },
    },
    // TikTok (misurato il 09/11/2026): total_followers_count torna 0 sull'ultimo giorno completo (dato non pronto) → skipZero,
    // altrimenti la linea dei follower crolla a 0. Il resto è giornaliero e si somma.
    tiktok: {
        fields: ['total_followers_count', 'profile_views', 'likes', 'comments', 'shares'],
        map: {
            followers: { field: 'total_followers_count', mode: 'last', skipZero: true },
            profile_views: { field: 'profile_views' },
            likes: { field: 'likes' },
            comments: { field: 'comments' },
            shares: { field: 'shares' },
        },
    },
    facebook_page: {
        fields: ['page_fans', 'page_impressions', 'page_impressions_unique', 'page_post_engagements', 'page_daily_follows', 'page_video_views'],
        map: {
            page_fans: { field: 'page_fans', mode: 'last' },
            page_impressions: { field: 'page_impressions' },
            page_impressions_unique: { field: 'page_impressions_unique' },
            page_post_engagements: { field: 'page_post_engagements' },
            page_daily_follows: { field: 'page_daily_follows' },
            page_video_views: { field: 'page_video_views' },
        },
    },
    gbp: {
        fields: ['impressions', 'website_clicks', 'call_clicks', 'direction_requests'],
        map: { impressions: { field: 'impressions' }, website_clicks: { field: 'website_clicks' }, call_clicks: { field: 'call_clicks' }, direction_requests: { field: 'direction_requests' } },
    },
};

const PLATFORM_FIELDS: Record<WindsorPlatform, { connector: import('./windsor-client').WindsorConnector; fields: string[] }> = {
    facebook: { connector: 'facebook', fields: ['spend', 'clicks', 'impressions', 'reach', 'ctr', 'cpc', 'cpm', 'frequency', 'actions_lead'] },
    instagram: { connector: 'instagram', fields: ['followers_count', 'reach', 'profile_views', 'likes'] },
    // Pagina Facebook (non gli annunci): campi verificati il 19/10/2026 con letture vere sulla pagina di City Motors.
    // `page_fans` è uno stato (i follower di oggi): la chiamata senza giorno restituisce l'ultimo valore; `page_impressions_unique`
    // aggregata dà la copertura vera del periodo (la somma dei giorni la conterebbe più volte); `page_daily_follows` non si aggrega
    // e i nuovi follower si ricavano dalla somma dei giorni.
    facebook_page: { connector: 'facebook_organic', fields: ['page_fans', 'page_impressions', 'page_impressions_unique', 'page_post_engagements', 'page_video_views'] },
    linkedin_organic: {
        connector: 'linkedin_organic',
        fields: [
            'account_analytics_impression_count',
            'account_analytics_click_count',
            'account_analytics_like_count',
            'organization_follower_count',
        ],
    },
    tiktok: { connector: 'tiktok_organic', fields: ['profile_views', 'likes', 'comments', 'shares'] },
    // Verificati con get_fields e contro i dati reali delle sedi appena GBP è
    // stato collegato: i quattro id di performance c'erano già giusti. Le due
    // voci sulle recensioni sono nuove — GBP le espone su una riga a parte,
    // dove i campi di performance sono null e viceversa.
    // `review_count` è il numero di recensioni *nel periodo* (segue il
    // selettore Periodo), `review_average_rating_total` è il rating
    // complessivo di sempre: è il numero che un cliente si aspetta di vedere,
    // mentre la media del solo periodo su due recensioni non dice nulla.
    gbp: {
        connector: 'google_my_business',
        fields: [
            'impressions', 'website_clicks', 'call_clicks', 'direction_requests',
            'review_count', 'review_average_rating_total',
        ],
    },
};

/**
 * Windsor returns one row per underlying table/day/post, each carrying only the
 * subset of requested fields that table knows about — Instagram, for example,
 * comes back as ~30 rows where `likes` is per-post, while `followers_count`
 * and `reach` each sit alone on their own row. Reading rows[0] therefore reads
 * an almost-empty row. Summing every non-null numeric per field collapses that
 * into one total, and is correct for the single-row connectors too (a lone
 * value sums to itself).
 */
/**
 * Campi che NON vanno sommati anche se numerici, perché non sono quantità per
 * riga ma tassi, medie o totali già calcolati da chi ce li manda. Sommarli dà
 * numeri assurdi in silenzio: un rating 4,5 ripetuto su due righe diventa 9,0,
 * un totale recensioni di 117 diventa 234, un CTR dell'1% diventa 30% su
 * trenta giorni. Per questi si tiene il primo valore non nullo.
 *
 * Oggi la maggior parte di questi connector risponde con una riga sola e il
 * problema non si vede — ma è esattamente il tipo di bug che compare mesi dopo,
 * quando Windsor cambia granularità, e che nessuno collega alla causa.
 */
const NON_SUMMABLE = new Set([
    'ctr', 'cpc', 'cpm', 'frequency', 'position',
    'bounce_rate', 'engagement_rate', 'session_conversion_rate',
    'average_session_duration', 'screen_page_views_per_session',
    'followers_count', 'organization_follower_count', 'page_fans', 'page_follows', 'followers',
    'review_count', 'review_total_count',
    'review_average_rating', 'review_average_rating_total',
]);

/**
 * Facebook (pagina): i «nuovi follower» non si possono aggregare su Windsor (colonna nulla senza il giorno), quindi sono la
 * somma dei giorni del periodo. Per le altre piattaforme la riga resta com'è.
 */
function withPageExtras(platform: string, row: Record<string, string | number | undefined>, dailyRows: Record<string, unknown>[]) {
    if (platform === 'tiktok') {
        // Follower di oggi = ultimo totale giornaliero valido (i giorni a 0 sono dato non ancora pronto)
        const last = dailyRows
            .filter((r) => typeof r.total_followers_count === 'number' && (r.total_followers_count as number) > 0)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .pop();
        return last ? { ...row, followers: last.total_followers_count as number } : row;
    }
    if (platform !== 'facebook_page') return row;
    const follows = dailyRows.reduce((s, r) => s + (typeof r.page_daily_follows === 'number' ? r.page_daily_follows : 0), 0);
    return follows > 0 ? { ...row, new_follows: follows } : row;
}

/** Contatti di una sede: chiamate + richieste di indicazioni + click sul sito. */
export function withGbpContacts(row: Record<string, string | number | undefined>): Record<string, string | number | undefined> {
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const contacts = n(row.call_clicks) + n(row.direction_requests) + n(row.website_clicks);
    return { ...row, contacts: contacts || undefined };
}

function aggregateRows(rows: Record<string, string | number | undefined>[]): Record<string, string | number | undefined> {
    const totals: Record<string, string | number | undefined> = {};
    for (const row of rows) {
        for (const [key, value] of Object.entries(row)) {
            if (value === null || value === undefined) continue;
            if (typeof value === 'number' && !NON_SUMMABLE.has(key)) {
                totals[key] = ((totals[key] as number) || 0) + value;
            } else if (totals[key] === undefined) {
                totals[key] = value; // account_id / account_name, tassi e medie
            }
        }
    }
    return totals;
}

/**
 * Tempo massimo concesso a una singola piattaforma.
 *
 * Senza questo limite una sorgente lenta si porta dietro tutte le altre: le
 * fetch stanno in un Promise.all dentro un'unica funzione serverless, quindi
 * quando il totale supera la durata massima Vercel uccide la richiesta e il
 * client non riceve **niente** — non un report parziale, proprio nessuna
 * risposta, con la pagina che resta a caricare all'infinito.
 *
 * È successo davvero: Google Ads su Windsor risponde in ~13 secondi (misurato),
 * e aggiungerlo a un cliente che aveva già Klaviyo — che per i rate limit deve
 * chiamare in sequenza — più Awin e Meta ha spinto il totale oltre il limite.
 * Da fuori sembrava che il Hub si fosse rotto.
 *
 * Con il limite, una piattaforma lenta diventa la **sua** scheda in errore e
 * tutte le altre arrivano.
 */
// Misurato il 19/10/2026: una sola lettura Meta su Windsor impiega 8-12 s (a volte di più con due finestre),
// quindi 20 s tagliavano il report proprio quando Windsor era lento. La route ha maxDuration 60 s.
const PLATFORM_TIMEOUT_MS = 45_000;

async function withTimeout<T>(label: string, promise: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error(
                `${label} non ha risposto entro ${PLATFORM_TIMEOUT_MS / 1000} secondi. `
                + 'Le altre piattaforme sono state caricate: riprova, oppure restringi il periodo.'
            )),
            PLATFORM_TIMEOUT_MS
        );
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer!);
    }
}

export type CompareMode = 'prev_period' | 'prev_year' | 'none';

/** yyyy-MM-dd, N giorni fa: la Search Console API non accetta "Ndaysago". */
function isoDaysAgo(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
}

/** GA4's API takes "Ndaysago", not Windsor's presets. */
function presetToDays(preset: string): number {
    const m = /^last_(\d+)d$/.exec(preset);
    return m ? parseInt(m[1], 10) : 30;
}

/** Shape the "Performance Dominio" panel reads: a value plus its % change. */
export interface Metric { val: number; chg: number }

export interface GA4Overview {
    traffic: { sessions: Metric; users: Metric; newUsers: Metric; returningUsers: Metric };
    behavior: { bounceRate: Metric; engagementRate: Metric; avgSessionDuration: Metric; pagesPerSession: Metric };
    conversions: { totalConversions: Metric; conversionRate: Metric; transactions: Metric; revenue: Metric };
}

/**
 * GA4 numbers for the "Performance Dominio" panel, read natively from Google's
 * own API with the agency service account (see lib/ga4-client.ts) rather than
 * through Windsor. Same numbers — verified side by side on the pilot property,
 * 5536 vs 5517 sessions, a difference explained entirely by the rolling window
 * shifting between the two calls — but free, unlimited by Windsor's connected
 * account count, and with the full GA4 metric catalogue available.
 */
export async function getGA4Overview(
    propertyId: string,
    windows: { current: { dateFrom: string; dateTo: string }; previous: { dateFrom: string; dateTo: string } | null }
): Promise<GA4Overview> {
    const fetchWindow = (w: { dateFrom: string; dateTo: string }) =>
        getGA4Totals(propertyId, w.dateFrom, w.dateTo);

    const [cur, prev] = await Promise.all([
        fetchWindow(windows.current),
        windows.previous ? fetchWindow(windows.previous) : Promise.resolve({}),
    ]);

    const num = (r: Record<string, string | number | undefined>, k: string) =>
        typeof r[k] === 'number' ? (r[k] as number) : 0;

    const metric = (key: string, derive?: (r: Record<string, string | number | undefined>) => number): Metric => {
        const c = derive ? derive(cur) : num(cur, key);
        const p = derive ? derive(prev) : num(prev, key);
        return { val: Math.round(c * 100) / 100, chg: p === 0 ? 0 : Math.round(((c - p) / p) * 1000) / 10 };
    };

    // GA4 has no "returning users" metric; it's active users minus new ones.
    const returning = (r: Record<string, string | number | undefined>) =>
        Math.max(0, num(r, 'active_users') - num(r, 'newusers'));
    // GA4 returns rates as fractions (0.2761 = 27.61%).
    const asPercent = (key: string) => (r: Record<string, string | number | undefined>) => num(r, key) * 100;

    return {
        traffic: {
            sessions: metric('sessions'),
            users: metric('active_users'),
            newUsers: metric('newusers'),
            returningUsers: metric('', returning),
        },
        behavior: {
            bounceRate: metric('', asPercent('bounce_rate')),
            engagementRate: metric('', asPercent('engagement_rate')),
            avgSessionDuration: metric('average_session_duration'),
            pagesPerSession: metric('screen_page_views_per_session'),
        },
        conversions: {
            totalConversions: metric('conversions'),
            conversionRate: metric('', asPercent('session_conversion_rate')),
            transactions: metric('transactions'),
            revenue: metric('purchase_revenue'),
        },
    };
}

function toIso(d: Date): string {
    return d.toISOString().slice(0, 10);
}

/**
 * Current window and the one it's compared against, as explicit dates.
 * Windsor's date_preset can't express "the 30 days before the last 30", so
 * comparison windows are always sent as date_from/date_to instead.
 */
export function buildWindows(days: number, compare: CompareMode) {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - days);

    const current = { dateFrom: toIso(start), dateTo: toIso(end) };
    if (compare === 'none') return { current, previous: null };

    const prevEnd = new Date(start);
    const prevStart = new Date(start);
    if (compare === 'prev_year') {
        prevEnd.setFullYear(prevEnd.getFullYear() - 1);
        prevStart.setFullYear(prevStart.getFullYear() - 1);
        prevEnd.setDate(prevEnd.getDate() + days);
    } else {
        prevStart.setDate(prevStart.getDate() - days);
    }
    return { current, previous: { dateFrom: toIso(prevStart), dateTo: toIso(prevEnd) } };
}

/**
 * Fetch every platform this client has connected on Windsor, in parallel.
 * A single platform failing (missing account, Windsor error, etc.) never takes
 * down the whole report — it comes back as its own `{connected:false, error}`
 * entry so the UI can show a per-platform state instead of a blank page.
 *
 * When `compare` is set, the same query runs for the comparison window and the
 * totals land in `previousRows`, so the UI can show deltas without a second
 * round trip.
 */
export async function getClientMarketingReport(
    client: ClientReportSource,
    datePreset = 'last_30d',
    windows?: { current: { dateFrom: string; dateTo: string }; previous: { dateFrom: string; dateTo: string } | null },
    options: { fresh?: boolean; onProgress?: (e: { done: number; total: number; label: string; ok: boolean }) => void } = {}
): Promise<PlatformReport[]> {
    const fresh = !!options.fresh;
    // facebook/google_ads/ga4 prefer the ids already entered in "Setup API";
    // instagram/linkedin_organic only exist under windsorAccounts.
    const mapping: Record<string, string | undefined> = {
        facebook: client.metaAdAccountId,
        ga4: client.ga4PropertyId,
        instagram: client.windsorAccounts?.instagram,
        facebook_page: client.windsorAccounts?.facebook_page,
        linkedin_organic: client.windsorAccounts?.linkedin_organic,
        tiktok: client.windsorAccounts?.tiktok,
    };

    const platforms = (Object.keys(PLATFORM_FIELDS) as WindsorPlatform[])
        .filter((platform) => mapping[platform]);

    // GBP is the one platform a client can have several of (one account per
    // sede), so it's fetched per-account rather than once per platform. Each
    // sede becomes its own entry, labelled with the name Windsor returns.
    const gbpAccountIds = (client.windsorAccounts?.gbp || []).filter(Boolean);

    // Analytics e Search Console di TUTTI i siti del cliente (di solito uno per marca). Con un sito solo è quello di sempre.
    const targets = reportTargets({ ga4PropertyId: client.ga4PropertyId, windsorAccounts: client.windsorAccounts, sites: client.sites });

    // ⚠️ Questa guardia deve contare TUTTE le piattaforme native, non solo
    // quelle Windsor: un cliente che ha soltanto fonti native usciva di qui
    // con un report vuoto senza alcun errore, pur avendo dati validi.
    //
    // È già successo due volte. La prima con GA4 e Search Console, appena
    // diventate native. La seconda con Google Ads, diventato nativo dopo e mai
    // aggiunto qui: un cliente con solo Google Ads collegato riceveva un
    // report vuoto in silenzio. Il caso non si vedeva perché quasi tutti
    // hanno anche Facebook o GBP, che tenevano `platforms` non vuoto.
    //
    // Chi aggiunge una piattaforma nativa la aggiunga anche qui.
    if (platforms.length === 0 && gbpAccountIds.length === 0
        && targets.ga4.length === 0 && targets.searchConsole.length === 0 && !client.klaviyo
        && !client.awinAdvertiserId && !client.googleAdAccountId && !client.youtube) {
        return [];
    }

    const fetchOne = async (
        platform: WindsorPlatform,
        accountId: string
    ): Promise<PlatformReport> => {
        const { connector, fields } = PLATFORM_FIELDS[platform];
        const allFields = [...fields, 'account_id', 'account_name'];
        // Meta: lead, costo per lead e percentuali si ricalcolano sui totali aggregati.
        const derive = platform === 'facebook' ? withMetaDerived : (r: Record<string, string | number | undefined>) => r;
        // Solo Meta: campagne del cliente dentro l'account agenzia, riconosciute dal prefisso del nome
        const campaignPrefix = platform === 'facebook' ? client.metaCampaignFilter : undefined;
        try {
            const dailyCfg = DAILY_MAPS[platform];
            const [rows, previousRows, dailyRows, otherDaily, campaignRows] = await withTimeout(platform, Promise.all([
                getData({
                    connector, accountId, fields: allFields, fresh, campaignPrefix,
                    ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                }),
                windows?.previous
                    ? getData({
                        connector, accountId, fields: allFields, fresh, campaignPrefix,
                        dateFrom: windows.previous.dateFrom, dateTo: windows.previous.dateTo,
                    })
                    : Promise.resolve([]),
                // Righe per giorno (spesa e lead) per il grafico di andamento. Facoltativa: un errore qui non fa fallire Meta.
                platform === 'facebook'
                    ? getData({
                        connector, accountId, fresh, campaignPrefix, fields: ['date', 'spend', 'clicks', 'impressions', 'actions_lead', 'account_id'],
                        ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                    }).catch((e) => { console.error('[reporting] serie giornaliera Meta non disponibile:', e.message); return [] as any[]; })
                    : Promise.resolve([] as any[]),
                // Righe per giorno delle altre piattaforme Windsor (Instagram, LinkedIn…): facoltative come quelle di Meta
                dailyCfg
                    ? getData({
                        connector, accountId, fresh, fields: ['date', ...dailyCfg.fields, 'account_id'],
                        ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                    }).catch((e) => { console.error(`[reporting] serie giornaliera ${platform} non disponibile:`, e.message); return [] as any[]; })
                    : Promise.resolve([] as any[]),
                // Meta: una riga per campagna (spesa, lead, click). Facoltativa come le serie giornaliere.
                platform === 'facebook'
                    ? getData({
                        connector, accountId, fresh, campaignPrefix, fields: ['campaign', 'spend', 'actions_lead', 'clicks', 'impressions', 'account_id'],
                        ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                    }).catch((e) => { console.error('[reporting] campagne Meta non disponibili:', e.message); return [] as any[]; })
                    : Promise.resolve([] as any[]),
            ]));
            return {
                platform,
                connected: true,
                accountLabel: (rows[0]?.account_name as string) || undefined,
                ...(dailyCfg && otherDaily.length > 0 ? { daily: metricRowsFromRows(otherDaily, dailyCfg.map) } : {}),
                ...(dailyRows.length > 0 ? { series: dailyFromRows(dailyRows, { spend: 'spend', results: 'actions_lead', clicks: 'clicks', impressions: 'impressions' }) } : {}),
                ...(campaignRows.length > 0 ? { campaigns: campaignsFromRows(campaignRows) } : {}),
                // One aggregated row — see aggregateRows for why raw rows can't
                // be read positionally.
                rows: rows.length > 0 ? [withPageExtras(platform, derive(aggregateRows(rows)), otherDaily)] : [],
                previousRows: previousRows.length > 0 ? [derive(aggregateRows(previousRows))] : [],
            };
        } catch (err: any) {
            console.error(`[reporting] ${platform} failed for account ${accountId}:`, err.message);
            return { platform, connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };

    // GBP: tutte le sedi in UNA chiamata per finestra. Prima ogni sede faceva la sua (due finestre ×
    // N sedi), e ognuna riceveva da Windsor tutte le 75 sedi collegate per tenerne una: ~20 s a
    // chiamata, quindi il limite di 20 s scattava su tutte e quattro le sedi di City Motors.
    // Con il filtro `account_id in [...]` lato Windsor la stessa lettura impiega ~3 s.
    const fetchGbpBatch = async (accountIds: string[]): Promise<PlatformReport[]> => {
        const { connector, fields } = PLATFORM_FIELDS.gbp;
        const allFields = [...fields, 'account_id', 'account_name'];
        try {
            const gbpDaily = DAILY_MAPS.gbp!;
            const [rows, previousRows, dailyRows] = await withTimeout('gbp', Promise.all([
                getData({
                    connector, accountIds, fields: allFields, fresh,
                    ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                }),
                windows?.previous
                    ? getData({
                        connector, accountIds, fields: allFields, fresh,
                        dateFrom: windows.previous.dateFrom, dateTo: windows.previous.dateTo,
                    })
                    : Promise.resolve([]),
                // Una riga per giorno e per sede (facoltativa): il grafico di ogni sede
                getData({
                    connector, accountIds, fresh, fields: ['date', ...gbpDaily.fields, 'account_id'],
                    ...(windows ? { dateFrom: windows.current.dateFrom, dateTo: windows.current.dateTo } : { datePreset }),
                }).catch((e) => { console.error('[reporting] serie giornaliera GBP non disponibile:', e.message); return [] as any[]; }),
            ]));
            return accountIds.map((accountId): PlatformReport => {
                const cur = rows.filter((r) => String(r.account_id) === accountId);
                const prev = previousRows.filter((r) => String(r.account_id) === accountId);
                return {
                    platform: 'gbp',
                    connected: true,
                    // Resta riconoscibile anche quando Windsor non restituisce righe (sede non interrogabile)
                    accountLabel: (cur[0]?.account_name as string) || accountId,
                    rows: cur.length > 0 ? [withGbpContacts(aggregateRows(cur))] : [],
                    previousRows: prev.length > 0 ? [withGbpContacts(aggregateRows(prev))] : [],
                    ...(() => {
                        const mine = dailyRows.filter((r) => String(r.account_id) === accountId);
                        if (mine.length === 0) return {};
                        return { daily: withSumColumn(metricRowsFromRows(mine, gbpDaily.map), 'contacts', ['call_clicks', 'direction_requests', 'website_clicks']) };
                    })(),
                };
            });
        } catch (err: any) {
            console.error(`[reporting] gbp failed for ${accountIds.length} sedi:`, err.message);
            return accountIds.map((accountId): PlatformReport => ({
                platform: 'gbp', connected: false, error: err.message, accountLabel: accountId, rows: [], previousRows: [],
            }));
        }
    };

    // GA4 is read natively from Google (service account), not through Windsor:
    // free, no per-client OAuth, and it doesn't consume a Windsor account slot.
    // It still emits the same keys the UI reads, so nothing downstream changes.
    const fetchGa4 = async (propertyId: string, label?: string): Promise<PlatformReport> => {
        try {
            const [cur, prev, daily] = await withTimeout('GA4', Promise.all([
                windows
                    ? getGA4Totals(propertyId, windows.current.dateFrom, windows.current.dateTo)
                    : getGA4Totals(propertyId, `${presetToDays(datePreset)}daysAgo`, 'today'),
                windows?.previous
                    ? getGA4Totals(propertyId, windows.previous.dateFrom, windows.previous.dateTo)
                    : Promise.resolve(null),
                // Sessioni, utenti ed eventi chiave per giorno (facoltativi)
                (windows
                    ? getGA4Daily(propertyId, windows.current.dateFrom, windows.current.dateTo)
                    : getGA4Daily(propertyId, `${presetToDays(datePreset)}daysAgo`, 'today'))
                    .catch((e) => { console.error('[reporting] serie giornaliera GA4 non disponibile:', e.message); return [] as { date: string }[]; }),
            ]));
            return {
                platform: 'ga4',
                ...(label ? { accountLabel: label } : {}),
                connected: true,
                rows: [cur],
                previousRows: prev ? [prev] : [],
                ...(daily.length > 0 ? { daily: daily as MetricRow[] } : {}),
            };
        } catch (err: any) {
            console.error(`[reporting] ga4 failed for property ${propertyId}:`, err.message);
            return { platform: 'ga4', ...(label ? { accountLabel: label } : {}), connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };

    // Search Console: stessa storia di GA4 — API ufficiale di Google col service
    // account dell'agenzia. L'id salvato è già l'URL della proprietà, quindi
    // vale tale e quale sia per Windsor sia per l'API nativa.
    const fetchSearchConsole = async (siteUrl: string, label?: string): Promise<PlatformReport> => {
        try {
            const [cur, prev, daily] = await withTimeout('Search Console', Promise.all([
                windows
                    ? getSearchConsoleTotals(siteUrl, windows.current.dateFrom, windows.current.dateTo)
                    : getSearchConsoleTotals(siteUrl, isoDaysAgo(presetToDays(datePreset)), isoDaysAgo(0)),
                windows?.previous
                    ? getSearchConsoleTotals(siteUrl, windows.previous.dateFrom, windows.previous.dateTo)
                    : Promise.resolve(null),
                // Click e impression per giorno (facoltativi)
                (windows
                    ? getSearchConsoleDaily(siteUrl, windows.current.dateFrom, windows.current.dateTo)
                    : getSearchConsoleDaily(siteUrl, isoDaysAgo(presetToDays(datePreset)), isoDaysAgo(0)))
                    .catch((e) => { console.error('[reporting] serie giornaliera Search Console non disponibile:', e.message); return [] as { date: string }[]; }),
            ]));
            return { platform: 'searchconsole', ...(label ? { accountLabel: label } : {}), connected: true, rows: [cur], previousRows: prev ? [prev] : [], ...(daily.length > 0 ? { daily: daily as MetricRow[] } : {}) };
        } catch (err: any) {
            console.error(`[reporting] searchconsole failed for ${siteUrl}:`, err.message);
            return { platform: 'searchconsole', ...(label ? { accountLabel: label } : {}), connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };


type KlaviyoLike = Record<string, number>;

/**
 * Campagne e flussi in una scheda sola.
 *
 * I flussi non sono un dettaglio: su un e-commerce reale generano il 77% del
 * fatturato email con il 3% degli invii (misurato sull'account pilota —
 * €84.115 da 12.933 invii contro €25.435 da 370.486). Mostrare le sole
 * campagne significa raccontare al cliente meno di un quarto di quello che
 * l'email gli porta.
 *
 * I totali sommabili si sommano; i tassi si ricalcolano sui totali uniti,
 * perché la media fra un invio da 12.000 e uno da 370.000 non vuole dire nulla.
 */
function mergeKlaviyo(campaigns: KlaviyoLike, flows: KlaviyoLike | null): KlaviyoLike {
    const f = flows || {};
    const sum = (k: string) => (campaigns[k] || 0) + (f[k] || 0);
    const delivered = sum('delivered');
    const rate = (n: number) => (delivered > 0 ? (n / delivered) * 100 : 0);

    return {
        campaigns: campaigns.campaigns || 0,
        flows: f.campaigns || 0,
        recipients: sum('recipients'),
        delivered,
        opens_unique: sum('opens_unique'),
        clicks_unique: sum('clicks_unique'),
        unsubscribes: sum('unsubscribes'),
        bounced: sum('bounced'),
        spam_complaints: sum('spam_complaints'),
        conversions: sum('conversions'),
        conversion_value: Math.round(sum('conversion_value') * 100) / 100,
        // Separati, perché è la loro proporzione a dire dove sta il valore.
        campaign_value: campaigns.conversion_value || 0,
        flow_value: f.conversion_value || 0,
        open_rate: rate(sum('opens_unique')),
        click_rate: rate(sum('clicks_unique')),
        unsubscribe_rate: rate(sum('unsubscribes')),
    };
}

    // Klaviyo: API diretta con la chiave privata del cliente, non Windsor.
    const fetchKlaviyo = async (
        cfg: { apiKey: string; conversionMetricId?: string; cacheKey?: string }
    ): Promise<PlatformReport> => {
        try {
            if (!cfg.conversionMetricId) {
                // Senza metrica di conversione l'endpoint dei report rifiuta la
                // chiamata: meglio dirlo che mostrare una scheda vuota.
                throw new Error(
                    'Nessuna metrica di conversione "Placed Order" su questo account Klaviyo. '
                    + 'Ricollega la chiave da Setup API dopo aver collegato l\'e-commerce.'
                );
            }
            const tfCur = windows
                ? toKlaviyoTimeframe(windows.current.dateFrom, windows.current.dateTo)
                : presetToKlaviyoTimeframe(datePreset);
            const tfPrev = windows?.previous
                ? toKlaviyoTimeframe(windows.previous.dateFrom, windows.previous.dateTo)
                : null;

            // Klaviyo limita i report a 1 richiesta al secondo e **2 al minuto**.
            // Un report completo ne vorrebbe quattro (campagne e flussi, periodo
            // corrente e precedente), quindi le chiamate partono in sequenza e
            // nell'ordine di importanza: prima i totali del periodo corrente,
            // poi i confronti. Se il budget finisce, si perde la variazione
            // percentuale — non i numeri che il cliente deve leggere.
            // Dal secondo caricamento in poi risponde la cache (vedi
            // lib/klaviyo-client.ts) e il problema non si pone.
            const optional = async (fn: () => Promise<KlaviyoLike>): Promise<KlaviyoLike | null> => {
                try { return await fn(); } catch { return null; }
            };

            const campaigns = await withTimeout('Klaviyo', getKlaviyoTotals(cfg.apiKey, cfg.conversionMetricId, tfCur, cfg.cacheKey));
            const flows = await optional(() =>
                getKlaviyoFlowTotals(cfg.apiKey, cfg.conversionMetricId!, tfCur, cfg.cacheKey));
            const campaignsPrev = tfPrev
                ? await optional(() => getKlaviyoTotals(cfg.apiKey, cfg.conversionMetricId!, tfPrev, cfg.cacheKey))
                : null;
            const flowsPrev = tfPrev
                ? await optional(() => getKlaviyoFlowTotals(cfg.apiKey, cfg.conversionMetricId!, tfPrev, cfg.cacheKey))
                : null;

            const cur = mergeKlaviyo(campaigns, flows);
            const prev = campaignsPrev ? mergeKlaviyo(campaignsPrev, flowsPrev) : null;
            return { platform: 'klaviyo', connected: true, rows: [cur], previousRows: prev ? [prev] : [] };
        } catch (err: any) {
            console.error('[reporting] klaviyo failed:', err.message);
            return { platform: 'klaviyo', connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };

    // Google Ads: API ufficiale con le credenziali d'agenzia, non Windsor.
    // Stesse chiavi di prima per la UI, ma 0,7 secondi invece di ~13 — era la
    // voce più lenta del report e con tre piattaforme Windsor attive rendeva
    // la pagina insopportabile.
    const fetchGoogleAds = async (customerId: string): Promise<PlatformReport> => {
        const range = windows
            ? windows.current
            : { dateFrom: isoDaysAgo(presetToDays(datePreset)), dateTo: isoDaysAgo(0) };
        try {
            const [cur, prev, series] = await withTimeout('Google Ads', Promise.all([
                getGoogleAdsAccountTotals(customerId, range.dateFrom, range.dateTo),
                windows?.previous
                    ? getGoogleAdsAccountTotals(customerId, windows.previous.dateFrom, windows.previous.dateTo)
                    : Promise.resolve(null),
                // Righe per giorno per il grafico: dall'API diretta, facoltativa (con Composio si salta)
                process.env.GOOGLE_ADS_SOURCE === 'composio'
                    ? Promise.resolve([])
                    : getGoogleAdsDailySeries(customerId, range.dateFrom, range.dateTo)
                        .catch((e) => { console.error('[reporting] serie giornaliera Google Ads non disponibile:', e.message); return []; }),
            ]));
            return { platform: 'google_ads', connected: true, rows: [cur], previousRows: prev ? [prev] : [], ...(series.length > 0 ? { series } : {}) };
        } catch (err: any) {
            console.error(`[reporting] google_ads failed for ${customerId}:`, err.message);
            return { platform: 'google_ads', connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };

    // YouTube: dati pubblici del canale con la chiave API (solo ID canale, nessun accesso al canale). Il periodo precedente si
    // confronta solo sui video usciti in quella finestra: i totali del canale non hanno storico.
    const fetchYoutube = async (channelId: string): Promise<PlatformReport> => {
        const range = windows
            ? windows.current
            : { dateFrom: isoDaysAgo(presetToDays(datePreset)), dateTo: isoDaysAgo(0) };
        try {
            const { channel, videos } = await withTimeout('YouTube', (async () => {
                const ch = await resolvePublicChannel(channelId);
                if (!ch) throw new Error('Canale YouTube non trovato: controlla l\'ID canale in Setup API.');
                const vs = ch.uploadsPlaylistId ? await getPublicVideos(ch.uploadsPlaylistId, 50).catch(() => []) : [];
                return { channel: ch, videos: vs };
            })());
            const cur = {
                videos: channel.videos,
                views: channel.views,
                ...(channel.hiddenSubscribers ? {} : { subscribers: channel.subscribers }),
                ...youtubePeriodStats(videos, { dateFrom: range.dateFrom, dateTo: range.dateTo }),
            };
            const prev = windows?.previous ? youtubePeriodStats(videos, windows.previous) : null;
            const daily = youtubeDailyRows(videos, range);
            return {
                platform: 'youtube', connected: true, accountLabel: channel.title,
                rows: [cur], previousRows: prev ? [prev] : [],
                ...(daily.length > 0 ? { daily } : {}),
            };
        } catch (err: any) {
            console.error(`[reporting] youtube failed for channel ${channelId}:`, String(err.message).replace(/key=[^&\s]+/gi, ''));
            return { platform: 'youtube', connected: false, error: String(err.message).replace(/key=[^&\s]+/gi, '').slice(0, 160), rows: [], previousRows: [] };
        }
    };

    // Awin: API diretta con il token di agenzia, id advertiser per cliente.
    const fetchAwin = async (advertiserId: string): Promise<PlatformReport> => {
        const token = process.env.AWIN_API_TOKEN;
        if (!token) {
            return {
                platform: 'awin', connected: false, rows: [], previousRows: [],
                error: 'AWIN_API_TOKEN non configurato sul server.',
            };
        }
        const range = windows
            ? windows.current
            : { dateFrom: isoDaysAgo(presetToDays(datePreset)), dateTo: isoDaysAgo(0) };
        try {
            const [cur, prev] = await withTimeout('Awin', Promise.all([
                getAwinTotals(token, advertiserId, range.dateFrom, range.dateTo),
                windows?.previous
                    ? getAwinTotals(token, advertiserId, windows.previous.dateFrom, windows.previous.dateTo)
                    : Promise.resolve(null),
            ]));
            return { platform: 'awin', connected: true, rows: [cur], previousRows: prev ? [prev] : [] };
        } catch (err: any) {
            console.error(`[reporting] awin failed for advertiser ${advertiserId}:`, err.message);
            return { platform: 'awin', connected: false, error: err.message, rows: [], previousRows: [] };
        }
    };

    // Ogni fonte parte subito (come prima) e, quando finisce, avvisa chi ascolta: serve alla barra di avanzamento.
    // L'ordine del risultato resta quello di sempre: fonti nell'ordine elencato, GBP in coda.
    const jobs: { label: string; promise: Promise<PlatformReport | PlatformReport[]> }[] = [
        ...platforms.map((platform) => ({ label: PLATFORM_DEFS[platform].label, promise: fetchOne(platform, mapping[platform]!) })),
        ...(client.googleAdAccountId ? [{ label: PLATFORM_DEFS.google_ads.label, promise: fetchGoogleAds(client.googleAdAccountId) }] : []),
        // Un'unica voce per ogni sito: con più siti il report le mostra una per una e i KPI le sommano (dove ha senso)
        ...targets.ga4.map((t) => ({ label: PLATFORM_DEFS.ga4.label + (t.label ? ` · ${t.label}` : ''), promise: fetchGa4(t.id, t.label) })),
        ...targets.searchConsole.map((t) => ({ label: PLATFORM_DEFS.searchconsole.label + (t.label ? ` · ${t.label}` : ''), promise: fetchSearchConsole(t.id, t.label) })),
        ...(client.klaviyo ? [{ label: PLATFORM_DEFS.klaviyo.label, promise: fetchKlaviyo(client.klaviyo) }] : []),
        ...(client.awinAdvertiserId ? [{ label: PLATFORM_DEFS.awin.label, promise: fetchAwin(client.awinAdvertiserId) }] : []),
        ...(client.youtube ? [{ label: PLATFORM_DEFS.youtube.label, promise: fetchYoutube(client.youtube.channelId) }] : []),
        ...(gbpAccountIds.length > 0 ? [{ label: PLATFORM_DEFS.gbp.label, promise: fetchGbpBatch(gbpAccountIds) }] : []),
    ];
    const total = jobs.length;
    let done = 0;
    options.onProgress?.({ done, total, label: '', ok: true });
    const results = await Promise.all(jobs.map(async (job) => {
        const r = await job.promise;
        done += 1;
        const ok = Array.isArray(r) ? r.every((x) => x.connected) : r.connected;
        options.onProgress?.({ done, total, label: job.label, ok });
        return r;
    }));

    return results.flat();
}

/** Righe Windsor per campagna (anche più righe per la stessa) → una per campagna, dalla più costosa. Pura. */
export function campaignsFromRows(rows: Record<string, unknown>[]): NonNullable<PlatformReport['campaigns']> {
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
    const by = new Map<string, { name: string; spend: number; leads: number; clicks: number; impressions: number }>();
    for (const r of rows) {
        const name = String(r.campaign ?? '').trim() || 'Senza nome';
        const c = by.get(name) ?? { name, spend: 0, leads: 0, clicks: 0, impressions: 0 };
        c.spend += n(r.spend); c.leads += n(r.actions_lead); c.clicks += n(r.clicks); c.impressions += n(r.impressions);
        by.set(name, c);
    }
    return Array.from(by.values()).filter((c) => c.spend > 0 || c.leads > 0).sort((a, b) => b.spend - a.spend).slice(0, 20)
        .map((c) => ({ ...c, spend: Math.round(c.spend * 100) / 100 }));
}
