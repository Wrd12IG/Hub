/**
 * lib/site-monitor/scan.ts
 *
 * Una scansione di un sito cliente. Tutto ciò che tocca l'esterno entra da `deps` (Firecrawl, controlli diretti, sitemap, archivio):
 * nei test sono finti. Sola lettura sul sito del cliente. Nessun task e nessuna notifica da qui: i task si creano a parte.
 */
import { analyzePage, dedupeSiteWide } from './analyze';
import { pagesAllowed, monthKey, type BudgetConfig } from './budget';
import { classifyImageCheck, classifyLinkCheck } from './checks';
import { fingerprint, canonicalUrl } from './fingerprint';
import { isPublicHttpUrl, type FirecrawlClient } from './firecrawl';
import { parseSitemap, staleSitemapFinding, type SitemapInfo } from './sitemap';
import type { FindingRecord, ScanRecord, SiteMonitorStore } from './store';
import type { Finding, FindingType, ImageRef, UrlCheck } from './types';
import { isExcluded, isOpenFinding } from './reconcile';

export interface ScanDeps {
    firecrawl: FirecrawlClient;
    store: SiteMonitorStore;
    /** Controllo diretto (gratuito, non usa Firecrawl) di un indirizzo: stato, rimandi, peso. */
    checkUrl: (url: string) => Promise<UrlCheck>;
    /** Testo di un file semplice (sitemap). `null` se non c'è. */
    fetchText: (url: string) => Promise<string | null>;
    budget: BudgetConfig;
    now: Date;
    /** true = non scrive niente. I crediti dell'analisi vengono comunque spesi. */
    dryRun?: boolean;
}

export const MAX_LINK_CHECKS = 40;
export const MAX_IMAGE_CHECKS = 40;
export const MAX_CHILD_SITEMAPS = 5;

export interface ScanResult { scan: ScanRecord; findings: FindingRecord[] }

const SITE_WIDE_TYPES = new Set<FindingType>(['stale_copyright', 'stale_sitemap']);
const CONTENT_TYPES = new Set<FindingType>(['empty_page', 'expired_content', 'image_no_alt']);
const LINK_TYPES = new Set<FindingType>(['broken_link', 'redirect_chain']);
const IMAGE_TYPES = new Set<FindingType>(['image_broken', 'image_heavy']);

/** Cosa si è visto di una pagina riletta: se si è letta bene, e quali link e immagini contiene ora. */
interface SeenPage { ok: boolean; links: Set<string>; images: Set<string> }

/**
 * Un problema noto e aperto, non ritrovato, si può dire risolto anche se la scansione è parziale, purché la sua pagina sia stata
 * riletta e il controllo che lo aveva trovato sia stato rifatto. Per link e immagini: la risorsa non è più nella pagina, oppure è
 * stata ricontrollata e non dà più problemi. Copyright e sitemap (di tutto il sito) solo a scansione completa.
 */
export function resolvedOnPartialScan(f: Pick<Finding, 'type' | 'url' | 'key'>, pages: Map<string, SeenPage>, checked: Set<string>, stillFound: Set<string>): boolean {
    if (SITE_WIDE_TYPES.has(f.type)) return false;
    const p = pages.get(canonicalUrl(f.url));
    if (!p) return false;
    if (f.type === 'http_error') return p.ok;
    if (!p.ok) return false;
    if (CONTENT_TYPES.has(f.type)) return true;
    const inPage = LINK_TYPES.has(f.type) ? p.links.has(f.key) : IMAGE_TYPES.has(f.type) ? p.images.has(f.key) : true;
    if (!inPage) return true;
    return checked.has(f.key) && !stillFound.has(`${f.type}|${f.key}`);
}

const sameHost = (a: string, b: string) => new URL(canonicalUrl(a)).host === new URL(canonicalUrl(b)).host;

export async function scanSite(clientId: string, siteUrl: string, deps: ScanDeps): Promise<ScanResult> {
    const { firecrawl, store, now } = deps;
    const startedAt = now.toISOString();
    const id = `${startedAt.replace(/[-:.TZ]/g, '').slice(0, 14)}`;
    const base: ScanRecord = { id, startedAt, status: 'ok', pagesScanned: 0, creditsUsed: 0, findingsNew: 0, findingsOpen: 0, findingsResolved: 0 };
    const finish = async (scan: ScanRecord, findings: FindingRecord[]) => ({ scan, findings });

    if (!isPublicHttpUrl(siteUrl)) return finish({ ...base, status: 'errore', note: 'indirizzo del sito non valido' }, []);
    const origin = new URL(siteUrl).origin;

    // 1. Budget
    const month = monthKey(now);
    const state = await store.getState(clientId);
    const spent = state && state.month === month ? state.creditsUsed : 0;
    const allowed = pagesAllowed(deps.budget, spent, await firecrawl.creditsRemaining());
    if (allowed.pages < 1) {
        const rec = { ...base, status: 'budget_esaurito' as const, note: allowed.reason };
        if (!deps.dryRun) await store.saveScan(clientId, rec);
        return finish(rec, []);
    }

    // 2. Quali pagine: la home e quelle della sitemap (stesso sito), nell'ordine, fino al limite
    const sitemapUrl = `${origin}/sitemap.xml`;
    const xml = await deps.fetchText(sitemapUrl);
    const info: SitemapInfo = xml ? parseSitemap(xml) : { urls: [], sitemaps: [] };
    // Indice di sitemap (WordPress, Rank Math…): si leggono le sitemap figlie, gratis, fino a MAX_CHILD_SITEMAPS.
    for (const child of info.sitemaps.slice(0, MAX_CHILD_SITEMAPS)) {
        if (!isPublicHttpUrl(child) || !sameHost(child, origin)) continue;
        const cx = await deps.fetchText(child);
        if (!cx) continue;
        const ci = parseSitemap(cx);
        info.urls.push(...ci.urls);
        if (ci.newest && (!info.newest || ci.newest > info.newest)) info.newest = ci.newest;
    }
    // Prima le pagine con problemi ancora aperti (per vedere se sono stati corretti), poi la home e la sitemap.
    const exclusions = [...(await store.getGlobalExclusions()), ...(state?.exclusions ?? [])];
    const knownList = await store.getFindings(clientId);
    const openPages = knownList.filter((r) => isOpenFinding(r) && !SITE_WIDE_TYPES.has(r.type) && !isExcluded(r, exclusions)).map((r) => r.url);
    const queue: string[] = [];
    const seen = new Set<string>();
    for (const u of [...openPages, origin + '/', ...info.urls.map((x) => x.loc)]) {
        if (!isPublicHttpUrl(u) || !sameHost(u, origin)) continue;
        const k = canonicalUrl(u);
        if (!seen.has(k)) { seen.add(k); queue.push(u); }
    }

    // 3. Lettura pagine con Firecrawl
    const found: Finding[] = [];
    const links = new Map<string, string>(); // indirizzo -> pagina da cui viene
    const images = new Map<string, string>();
    const pages = new Map<string, SeenPage>();
    let credits = 0;
    let stopped = false;
    for (const url of queue.slice(0, allowed.pages)) {
        const page = await firecrawl.scrape(url);
        credits += page.credits;
        if (page.error?.startsWith('firecrawl_402') || page.error?.startsWith('firecrawl_429')) { stopped = true; break; }
        base.pagesScanned++;
        const a = analyzePage(page, now);
        found.push(...a.findings);
        const imgs = (a.images as ImageRef[]).map((i) => i.src);
        const seenPage: SeenPage = { ok: !a.findings.some((f) => f.type === 'http_error'), links: new Set(a.links), images: new Set(imgs) };
        pages.set(canonicalUrl(url), seenPage);
        if (page.url) pages.set(canonicalUrl(page.url), seenPage);
        for (const l of a.links) if (!links.has(l) && !isExcluded({ key: l, url }, exclusions)) links.set(l, url);
        for (const src of imgs) if (!images.has(src) && !isExcluded({ key: src, url }, exclusions)) images.set(src, url);
    }

    // 4. Controlli diretti gratuiti (limitati). Prima le risorse che avevano un problema aperto, per vedere se è stato corretto.
    const openKeys = new Set(knownList.filter(isOpenFinding).map((r) => r.key));
    const priority = <T,>(list: Array<[string, T]>) => [...list.filter(([k]) => openKeys.has(k)), ...list.filter(([k]) => !openKeys.has(k))];
    const checked = new Set<string>();
    for (const [l, from] of priority(Array.from(links)).slice(0, MAX_LINK_CHECKS)) {
        if (!isPublicHttpUrl(l)) continue;
        checked.add(l);
        found.push(...classifyLinkCheck(await deps.checkUrl(l), from, sameHost(l, origin)));
    }
    for (const [src, from] of priority(Array.from(images)).slice(0, MAX_IMAGE_CHECKS)) {
        if (!isPublicHttpUrl(src)) continue;
        checked.add(src);
        found.push(...classifyImageCheck(await deps.checkUrl(src), from));
    }
    const stale = staleSitemapFinding(info, sitemapUrl, now);
    if (stale) found.push(stale);

    // 5. Confronto con quanto già noto
    const current = new Map<string, Finding>();
    // Le risorse escluse (pattern sull'indirizzo) non generano problemi.
    for (const f of dedupeSiteWide(found)) if (!isExcluded(f, exclusions)) current.set(fingerprint(f), f);
    const known = new Map(knownList.map((r) => [r.fingerprint, r]));
    const out: FindingRecord[] = [];
    for (const [fp, f] of Array.from(current)) {
        const prev = known.get(fp);
        if (prev) {
            // un problema ignorato o già con task resta com'è; uno risolto che ricompare torna nuovo
            // ricompare dopo essere stato risolto: si riapre, senza il vecchio task (già chiuso), e se ne può creare uno nuovo
            const reopened = prev.status === 'risolto';
            out.push({
                ...prev, ...f, fingerprint: fp, lastSeen: startedAt, scanId: id, status: reopened ? 'nuovo' : prev.status,
                ...(reopened ? { taskId: null, resolvedVia: null, resolvedAt: null, resolvedBy: null } : {}),
            });
            if (reopened) base.findingsNew++;
        } else {
            out.push({ ...f, fingerprint: fp, status: 'nuovo', firstSeen: startedAt, lastSeen: startedAt, scanId: id });
            base.findingsNew++;
        }
    }
    // Spariti: a scansione completa tutti quelli non ritrovati; a scansione parziale solo quelli la cui pagina (e il cui controllo)
    // è stata rifatta in questa scansione (vedi resolvedOnPartialScan).
    const complete = !stopped && queue.length <= allowed.pages;
    const stillFound = new Set(Array.from(current.values()).map((f) => `${f.type}|${f.key}`));
    for (const [fp, prev] of Array.from(known)) {
        if (current.has(fp) || !isOpenFinding(prev) || isExcluded(prev, exclusions)) continue;
        if (complete || resolvedOnPartialScan(prev, pages, checked, stillFound)) {
            out.push({ ...prev, status: 'risolto', resolvedVia: 'scansione', resolvedAt: startedAt, resolvedBy: null, lastSeen: startedAt });
            base.findingsResolved++;
        }
    }
    const merged = new Map(known);
    for (const f of out) merged.set(f.fingerprint, f);
    base.findingsOpen = Array.from(merged.values()).filter((f) => isOpenFinding(f) && !isExcluded(f, exclusions)).length;
    base.creditsUsed = credits;
    base.status = stopped ? 'budget_esaurito' : queue.length > allowed.pages ? 'parziale' : 'ok';
    if (queue.length > allowed.pages) base.note = `lette ${allowed.pages} pagine su ${queue.length} trovate`;

    if (!deps.dryRun) {
        await store.saveFindings(clientId, out);
        await store.saveScan(clientId, base);
        await store.saveState(clientId, { month, creditsUsed: spent + credits, lastScanAt: startedAt });
    }
    return finish(base, out);
}
