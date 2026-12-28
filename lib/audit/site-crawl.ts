/**
 * lib/audit/site-crawl.ts  (solo server)
 *
 * Lettura del sito per l'audit SEO e AI (lib/audit/seo-geo.ts): home, robots.txt, llms.txt, sitemap e fino a
 * MAX_PAGES pagine, con i dati di ogni pagina che servono ai controlli. Come le skill «claude-seo» e «geo-seo-claude»
 * (MIT), ma senza strumenti esterni: solo fetch e lettura dell'HTML.
 */

export const MAX_PAGES = 15;
const TIMEOUT_MS = 12_000;
const UA = 'Mozilla/5.0 (compatible; WRDigitalHubAudit/1.0; +https://wrdigital.it)';

export interface PageData {
    url: string;
    status: number;
    ms: number;
    title: string;
    description: string;
    canonical: string;
    robotsMeta: string;
    lang: string;
    h1: string[];
    h2: string[];
    questionHeadings: number;
    words: number;
    schemaTypes: string[];
    images: number;
    imagesNoAlt: number;
    internalLinks: number;
    externalLinks: number;
    og: boolean;
    hasDate: boolean;
    hasAuthor: boolean;
    hasPhone: boolean;
    hasAddress: boolean;
    /** Testo principale accorciato, per il giudizio dell'AI (citabilità, E-E-A-T). */
    excerpt: string;
    /** Link interni e immagini del sito trovati nella pagina (per il controllo dei link rotti). */
    links: string[];
    /** Frasi con una data di scadenza già passata («valida fino al 31/03/2026»). */
    expired: { text: string; date: string }[];
    /** Quanto testo c'è già nell'HTML (se è quasi vuoto, il sito si disegna con JavaScript e i crawler AI non lo leggono). */
    serverText: boolean;
}

export interface BrokenLink { url: string; status: number; from: string }

export interface SiteData {
    url: string;
    origin: string;
    https: boolean;
    robotsTxt: string | null;
    llmsTxt: string | null;
    sitemapUrls: number;
    sitemapFound: boolean;
    pages: PageData[];
    broken: BrokenLink[];
    linksChecked: number;
    errors: string[];
}

async function get(url: string): Promise<{ status: number; text: string; ms: number; finalUrl: string } | null> {
    const t0 = Date.now();
    try {
        const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,text/plain,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
        const text = (await res.text()).slice(0, 1_500_000);
        return { status: res.status, text, ms: Date.now() - t0, finalUrl: res.url || url };
    } catch {
        return null;
    }
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const attr = (tag: string, name: string) => decode((tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '').trim());
const metaContent = (html: string, key: string) => {
    const re = new RegExp(`<meta[^>]+(?:name|property)\\s*=\\s*["']${key}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    return tag ? attr(tag, 'content') : '';
};
const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function schemaTypesOf(html: string): string[] {
    const out = new Set<string>();
    for (const m of Array.from(html.matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi))) {
        for (const t of Array.from(m[1].matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]+")/g))) {
            for (const x of t[1].replace(/[[\]"]/g, '').split(',')) if (x.trim()) out.add(x.trim());
        }
    }
    for (const m of Array.from(html.matchAll(/itemtype\s*=\s*["']https?:\/\/schema\.org\/([A-Za-z]+)["']/gi))) out.add(m[1]);
    return Array.from(out).slice(0, 30);
}

export function parsePage(url: string, status: number, ms: number, html: string, origin: string): PageData {
    const body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
    const main = body.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? body.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? body.replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, ' ');
    const text = stripTags(main);
    const allText = stripTags(body);
    const heads = (lvl: number) => Array.from(body.matchAll(new RegExp(`<h${lvl}[^>]*>([\\s\\S]*?)<\\/h${lvl}>`, 'gi'))).map((m) => stripTags(m[1])).filter(Boolean);
    const h1 = heads(1);
    const h2 = heads(2);
    const h3 = heads(3);
    const imgs = Array.from(body.matchAll(/<img\b[^>]*>/gi)).map((m) => m[0]);
    let internal = 0;
    let external = 0;
    const links = new Set<string>();
    for (const m of Array.from(body.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["']/gi))) {
        try {
            const u = new URL(decode(m[1]), url);
            if (!/^https?:$/.test(u.protocol)) continue;
            if (u.origin === origin) { internal++; u.hash = ''; if (!/\/wp-(admin|login)|\?(add-to-cart|replytocom)=|\/feed\/?$|mailto:|tel:/i.test(u.href)) links.add(u.href); } else external++;
        } catch { /* link non valido */ }
    }
    for (const t of imgs) {
        const src = attr(t, 'src');
        try { const u = new URL(src, url); if (u.origin === origin && !/^data:/.test(src)) links.add(u.href); } catch { /* immagine senza src valido */ }
    }
    const canonicalTag = html.match(/<link[^>]+rel\s*=\s*["']canonical["'][^>]*>/i)?.[0];
    return {
        url,
        status,
        ms,
        title: stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
        description: metaContent(html, 'description'),
        canonical: canonicalTag ? attr(canonicalTag, 'href') : '',
        robotsMeta: metaContent(html, 'robots').toLowerCase(),
        lang: attr(html.match(/<html[^>]*>/i)?.[0] ?? '', 'lang'),
        h1,
        h2: h2.slice(0, 20),
        questionHeadings: [...h2, ...h3].filter((h) => /\?\s*$/.test(h) || /^(come|cosa|quanto|quando|perch[eé]|quale|quali|dove|chi)\b/i.test(h)).length,
        words: text ? text.split(/\s+/).length : 0,
        schemaTypes: schemaTypesOf(html),
        images: imgs.length,
        imagesNoAlt: imgs.filter((t) => !/\balt\s*=\s*["'][^"']+["']/i.test(t)).length,
        internalLinks: internal,
        externalLinks: external,
        og: /property\s*=\s*["']og:title["']/i.test(html),
        hasDate: /datePublished|dateModified|<time\b|article:published_time|article:modified_time/i.test(html),
        hasAuthor: /"author"\s*:|rel\s*=\s*["']author["']|name\s*=\s*["']author["']|class\s*=\s*["'][^"']*author/i.test(html),
        hasPhone: /(\+39[\s.]?)?\b0\d{1,3}[\s./-]?\d{5,8}\b|\b3\d{2}[\s./-]?\d{6,7}\b|tel:/i.test(allText + html.slice(0, 0)) || /href\s*=\s*["']tel:/i.test(html),
        hasAddress: /\b(via|viale|piazza|corso|largo|strada)\s+[A-ZÀ-Ü][^,]{2,40},?\s*\d{1,4}/i.test(allText) || /"streetAddress"/i.test(html),
        excerpt: text.slice(0, 1800),
        links: Array.from(links).slice(0, 200),
        expired: expiredOffers(allText),
        serverText: allText.split(/\s+/).length >= 80,
    };
}

const MESI: Record<string, number> = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12 };

/**
 * Le frasi che annunciano una scadenza già passata: «valida fino al 31/03/2026», «promo entro il 2 novembre 2026».
 * Solo vicino a parole da offerta, e solo date degli ultimi 18 mesi (le date più vecchie di solito sono requisiti,
 * come «immatricolate entro il 31/12/2022»). Pura.
 */
export function expiredOffers(text: string, today = new Date()): { text: string; date: string }[] {
    const out: { text: string; date: string }[] = [];
    const re = /\b(valid[aoei]|fino al|fino a|entro il|entro|scade|scadenza|termina|offerta|promo(?:zione)?)\b[^.!?\n]{0,50}?\b(\d{1,2})(?:[\/.-](\d{1,2})[\/.-](\d{2,4})|\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(\d{4}))/gi;
    const t0 = today.getTime();
    for (const m of Array.from(text.matchAll(re))) {
        const d = Number(m[2]);
        const mo = m[3] ? Number(m[3]) : MESI[(m[5] ?? '').toLowerCase()];
        let y = Number(m[4] ?? m[6]);
        if (y < 100) y += 2000;
        if (!d || !mo || d > 31 || mo > 12 || !y) continue;
        const when = new Date(y, mo - 1, d, 23, 59).getTime();
        if (when >= t0 || t0 - when > 548 * 86_400_000) continue;
        const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const at = m.index ?? 0;
        const snip = text.slice(Math.max(0, at - 60), at + m[0].length + 30).replace(/\s+/g, ' ').trim();
        if (!out.some((x) => x.date === iso && x.text === snip)) out.push({ text: snip, date: iso });
        if (out.length >= 5) break;
    }
    return out;
}

function sameSite(u: URL, origin: string) {
    const a = u.hostname.replace(/^www\./, '');
    const b = new URL(origin).hostname.replace(/^www\./, '');
    return a === b;
}

async function sitemapPages(origin: string, robots: string | null): Promise<{ urls: string[]; found: boolean }> {
    const candidates = new Set<string>();
    for (const m of Array.from((robots ?? '').matchAll(/^\s*sitemap:\s*(\S+)/gim))) candidates.add(m[1]);
    candidates.add(`${origin}/sitemap.xml`);
    candidates.add(`${origin}/sitemap_index.xml`);
    const urls: string[] = [];
    let found = false;
    const seen = new Set<string>();
    const queue = Array.from(candidates);
    while (queue.length && seen.size < 6 && urls.length < 400) {
        const sm = queue.shift()!;
        if (seen.has(sm)) continue;
        seen.add(sm);
        const r = await get(sm);
        if (!r || r.status >= 400 || !/<(urlset|sitemapindex)/i.test(r.text)) continue;
        found = true;
        const locs = Array.from(r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)).map((m) => decode(m[1]));
        if (/<sitemapindex/i.test(r.text)) {
            // Prima le sitemap delle pagine, poi quelle degli articoli
            queue.push(...locs.sort((a, b) => Number(/post|news|blog/i.test(a)) - Number(/post|news|blog/i.test(b))));
        } else urls.push(...locs);
    }
    return { urls, found };
}

/** Le pagine da guardare: la home, poi le più «importanti» della sitemap (brevi, di servizio), poi qualche articolo. */
function pickPages(home: string, urls: string[], homeLinks: string[]): string[] {
    const uniq = Array.from(new Set([...urls, ...homeLinks].map((u) => u.split('#')[0]).filter((u) => u && !/\.(jpg|jpeg|png|webp|gif|pdf|zip|xml)$/i.test(u))));
    const depth = (u: string) => new URL(u).pathname.split('/').filter(Boolean).length;
    const key = /chi-siamo|about|contatt|servizi|prodott|offert|promo|assistenza|officina|usat|nuov|prezz|faq/i;
    const sorted = uniq.sort((a, b) => Number(!key.test(b)) - Number(!key.test(a)) || depth(a) - depth(b));
    const blog = uniq.filter((u) => /blog|news|articol|\/20\d\d\//i.test(u)).slice(0, 3);
    return Array.from(new Set([home, ...sorted.filter((u) => !blog.includes(u)).slice(0, MAX_PAGES - 1 - blog.length), ...blog])).slice(0, MAX_PAGES);
}

export async function crawlSite(rawUrl: string): Promise<SiteData> {
    const start = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const errors: string[] = [];
    const home = await get(start);
    if (!home || home.status >= 400) throw new Error(`Il sito ${start} non risponde${home ? ` (errore ${home.status})` : ''}`);
    const finalUrl = new URL(home.finalUrl);
    const origin = finalUrl.origin;
    const [robots, llms] = await Promise.all([get(`${origin}/robots.txt`), get(`${origin}/llms.txt`)]);
    const robotsTxt = robots && robots.status < 400 && !/<html/i.test(robots.text) ? robots.text.slice(0, 20_000) : null;
    const llmsTxt = llms && llms.status < 400 && !/<html/i.test(llms.text) && llms.text.trim().length > 20 ? llms.text.slice(0, 5000) : null;
    const sm = await sitemapPages(origin, robotsTxt);
    const homeLinks = Array.from(home.text.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["']/gi)).map((m) => {
        try { const u = new URL(decode(m[1]), finalUrl.href); return /^https?:$/.test(u.protocol) && sameSite(u, origin) ? u.href : ''; } catch { return ''; }
    }).filter(Boolean);
    const list = pickPages(finalUrl.href, sm.urls.filter((u) => { try { return sameSite(new URL(u), origin); } catch { return false; } }), homeLinks);
    const pages: PageData[] = [parsePage(finalUrl.href, home.status, home.ms, home.text, origin)];
    const rest = list.filter((u) => u !== finalUrl.href);
    for (let i = 0; i < rest.length; i += 5) {
        const batch = await Promise.all(rest.slice(i, i + 5).map(async (u) => {
            const r = await get(u);
            if (!r) { errors.push(`${u}: non risponde`); return null; }
            return parsePage(u, r.status, r.ms, r.text, origin);
        }));
        for (const p of batch) if (p) pages.push(p);
    }
    const { broken, checked } = await checkLinks(pages);
    return { url: finalUrl.href, origin, https: finalUrl.protocol === 'https:', robotsTxt, llmsTxt, sitemapUrls: sm.urls.length, sitemapFound: sm.found, pages, broken, linksChecked: checked, errors };
}

const MAX_LINKS = 160;

/** Controlla i link interni e le immagini del sito trovati nelle pagine lette (al massimo MAX_LINKS). */
async function checkLinks(pages: PageData[]): Promise<{ broken: BrokenLink[]; checked: number }> {
    const read = new Map(pages.map((p) => [p.url.replace(/\/$/, ''), p.status]));
    const from = new Map<string, string>();
    for (const p of pages) for (const l of p.links) if (!from.has(l)) from.set(l, p.url);
    const todo = Array.from(from.keys()).filter((u) => !read.has(u.replace(/\/$/, ''))).slice(0, MAX_LINKS);
    const broken: BrokenLink[] = [];
    // Le pagine già lette contano anche loro
    for (const p of pages) if (p.status >= 400) for (const q of pages) if (q.links.includes(p.url)) broken.push({ url: p.url, status: p.status, from: q.url });
    const one = async (u: string) => {
        try {
            let r = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(8000), cache: 'no-store' });
            // Alcuni server rispondono male a HEAD: si riprova con GET
            if (r.status === 405 || r.status === 403 || r.status === 501) r = await fetch(u, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(8000), cache: 'no-store' });
            if (r.status === 404 || r.status === 410 || r.status >= 500) broken.push({ url: u, status: r.status, from: from.get(u) ?? '' });
        } catch { /* timeout o rete: non si conta come rotto */ }
    };
    for (let i = 0; i < todo.length; i += 8) await Promise.all(todo.slice(i, i + 8).map(one));
    return { broken: broken.slice(0, 60), checked: todo.length + pages.length };
}
