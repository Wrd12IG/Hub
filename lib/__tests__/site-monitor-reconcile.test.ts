// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { cleanExclusions, DEFAULT_GLOBAL_EXCLUSIONS, isExcluded, matchesPattern, reconcileFindings, suggestPattern, type TaskSnapshot } from '@/lib/site-monitor/reconcile';
import { scanSite, type ScanDeps } from '@/lib/site-monitor/scan';
import { memoryStore, type FindingRecord } from '@/lib/site-monitor/store';
import { fingerprint } from '@/lib/site-monitor/fingerprint';
import { DEFAULT_BUDGET } from '@/lib/site-monitor/budget';
import type { Finding } from '@/lib/site-monitor/types';

const NOW = '2026-12-21T09:00:00.000Z';
const RENEW = 'https://cdn.motork.net//cars/seals/200/renewgold.png';
const rec = (f: Partial<FindingRecord> & Pick<Finding, 'type' | 'url' | 'key'>): FindingRecord => {
    const full: Finding = { severity: 'bassa', evidence: 'e', confidence: 'alta', ...f } as Finding;
    return { ...full, fingerprint: fingerprint(full), status: 'nuovo', firstSeen: '', lastSeen: '', scanId: 's', ...f } as FindingRecord;
};

describe('esclusioni', () => {
    it('di default esclude le icone Renew di MotorK', () => {
        expect(isExcluded({ key: RENEW, url: 'https://a.it/' }, DEFAULT_GLOBAL_EXCLUSIONS)).toBe(true);
        expect(isExcluded({ key: 'https://a.it/foto.jpg', url: 'https://a.it/' }, DEFAULT_GLOBAL_EXCLUSIONS)).toBe(false);
    });
    it('pattern con * e senza maiuscole', () => {
        expect(matchesPattern('https://a.it/IMG/Logo-2024.PNG', '/img/logo-*.png')).toBe(true);
        expect(matchesPattern('https://a.it/img/foto.png', '/img/logo-*.png')).toBe(false);
    });
    it('pulisce la lista e propone la cartella della risorsa', () => {
        expect(cleanExclusions(' a \n\n a \nbcd ')).toEqual(['a', 'bcd']);
        expect(suggestPattern({ key: RENEW, url: 'https://a.it/' })).toBe('//cars/seals/200/');
    });
});

describe('allineamento con i task', () => {
    const open = rec({ type: 'expired_content', url: 'https://a.it/x', key: 'k', status: 'task_creato', taskId: 't1' });
    const tasks = (t: TaskSnapshot | null) => new Map([['t1', t]]);
    it('task approvato → risolto con data e chi lo ha approvato', () => {
        const [r] = reconcileFindings([open], tasks({ status: 'Approvato', statusChangedAt: '2026-12-20T10:00:00Z', approvals: [{ userId: 'giada' }] }), [], NOW);
        expect(r).toMatchObject({ status: 'risolto', resolvedVia: 'task', resolvedAt: '2026-12-20T10:00:00Z', resolvedBy: 'giada' });
    });
    it('task riaperto → di nuovo task creato; task eliminato → da gestire', () => {
        const done = { ...open, status: 'risolto' as const, resolvedVia: 'task' as const };
        expect(reconcileFindings([done], tasks({ status: 'In Lavorazione' }), [], NOW)[0]).toMatchObject({ status: 'task_creato', resolvedVia: null });
        expect(reconcileFindings([open], tasks(null), [], NOW)[0]).toMatchObject({ status: 'nuovo', taskId: null });
        expect(reconcileFindings([done], tasks(null), [], NOW)[0]).toMatchObject({ status: 'nuovo', taskId: null });
    });
    it('task ancora aperto, task non cercato o risolto dalla scansione: nessun cambio', () => {
        expect(reconcileFindings([open], tasks({ status: 'Da Fare' }), [], NOW)).toEqual([]);
        expect(reconcileFindings([open], new Map(), [], NOW)).toEqual([]);
        const scanned = { ...open, status: 'risolto' as const, resolvedVia: 'scansione' as const };
        expect(reconcileFindings([scanned], tasks({ status: 'Da Fare' }), [], NOW)).toEqual([]);
    });
    it('problemi aperti su risorse escluse → ignorati', () => {
        const renew = rec({ type: 'image_no_alt', url: 'https://a.it/usato/1', key: RENEW, status: 'task_creato', taskId: 't1' });
        expect(reconcileFindings([renew], tasks({ status: 'Da Fare' }), DEFAULT_GLOBAL_EXCLUSIONS, NOW)[0]).toMatchObject({ status: 'ignorato', ignoredVia: 'esclusione' });
    });
});

describe('scansione parziale', () => {
    const WORDS = 'parola '.repeat(60);
    function setup(pages: Record<string, string>, sitemap: string[]) {
        const scrape = vi.fn(async (url: string) => ({ url, status: pages[url] === undefined ? 404 : 200, html: pages[url] ?? '', credits: 1 }));
        const store = memoryStore();
        const deps: ScanDeps = {
            firecrawl: { scrape, creditsRemaining: async () => 5000 }, store, now: new Date(NOW), budget: { ...DEFAULT_BUDGET, maxPages: 1 },
            checkUrl: async (url) => ({ url, status: 200 }),
            fetchText: async (url) => (url.endsWith('sitemap.xml') ? `<urlset>${sitemap.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>` : null),
        };
        return { deps, scrape, store };
    }
    it('rilegge prima le pagine con problemi aperti e segna risolti quelli corretti', async () => {
        const { deps, scrape, store } = setup({ 'https://a.it/': `<p>${WORDS}</p>`, 'https://a.it/z': `<p>${WORDS}</p><img src="/ok.jpg" alt="Auto">` }, ['https://a.it/z']);
        const old = rec({ type: 'image_no_alt', url: 'https://a.it/z', key: 'https://a.it/ok.jpg', status: 'task_creato', taskId: 't9' });
        await store.saveFindings('c1', [old]);
        const r = await scanSite('c1', 'https://a.it', deps);
        expect(scrape).toHaveBeenCalledWith('https://a.it/z');
        expect(scrape).toHaveBeenCalledTimes(1);
        expect(r.scan).toMatchObject({ status: 'parziale', findingsResolved: 1 });
        expect((await store.getFindings('c1'))[0]).toMatchObject({ status: 'risolto', resolvedVia: 'scansione' });
    });
    it('un problema ancora presente resta aperto; un risolto che ricompare si riapre senza il vecchio task', async () => {
        const html = `<p>${WORDS}</p><img src="/no.jpg">`;
        const { deps, store } = setup({ 'https://a.it/': `<p>${WORDS}</p>`, 'https://a.it/z': html }, ['https://a.it/z']);
        deps.budget = { ...DEFAULT_BUDGET, maxPages: 2 };
        const still = rec({ type: 'image_no_alt', url: 'https://a.it/z', key: 'https://a.it/no.jpg', status: 'risolto', resolvedVia: 'task', taskId: 't1' });
        await store.saveFindings('c1', [{ ...still, status: 'nuovo', resolvedVia: null, taskId: null }]);
        await scanSite('c1', 'https://a.it', deps);
        expect((await store.getFindings('c1'))[0].status).toBe('nuovo');
        await store.saveFindings('c1', [still]);
        const r = await scanSite('c1', 'https://a.it', deps);
        expect((await store.getFindings('c1'))[0]).toMatchObject({ status: 'nuovo', taskId: null, resolvedVia: null });
        expect(r.scan.findingsNew).toBe(1);
    });
    it('le risorse escluse non creano problemi', async () => {
        const { deps, store } = setup({ 'https://a.it/': `<p>${WORDS}</p><img src="${RENEW}">` }, []);
        await scanSite('c1', 'https://a.it', deps);
        expect(await store.getFindings('c1')).toEqual([]);
    });
});
