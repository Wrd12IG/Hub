import { parsePage } from '@/lib/audit/site-crawl'
import { geoScore, robotsBlocks, scoreOf, siteControls } from '@/lib/audit/seo-geo'
import { googleControls, healthOf, metaControls, wasteList } from '@/lib/audit/ads'

const page = (html: string, url = 'https://x.it/') => parsePage(url, 200, 100, html, 'https://x.it')

describe('audit SEO e AI', () => {
  it('robots.txt: gruppo specifico prima di «*»', () => {
    const r = 'User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n'
    expect(robotsBlocks(r, 'GPTBot')).toBe(true)
    expect(robotsBlocks(r, 'ClaudeBot')).toBe(false)
    expect(robotsBlocks('User-agent: *\nDisallow: /', 'PerplexityBot')).toBe(true)
    expect(robotsBlocks(null, 'GPTBot')).toBe(false)
  })
  it('legge title, h1, schema, alt e domande', () => {
    const p = page(`<html lang="it"><head><title>Concessionaria Suzuki a Monza</title><meta name="description" content="x"><script type="application/ld+json">{"@type":"AutoDealer"}</script></head><body><h1>Suzuki</h1><h2>Quanto costa il tagliando?</h2><img src="a.jpg"><img src="b.jpg" alt="b"><p>${'parola '.repeat(120)}</p></body></html>`)
    expect(p.title).toBe('Concessionaria Suzuki a Monza')
    expect(p.lang).toBe('it')
    expect(p.schemaTypes).toContain('AutoDealer')
    expect(p.imagesNoAlt).toBe(1)
    expect(p.questionHeadings).toBe(1)
    expect(p.serverText).toBe(true)
  })
  it('controlli e punteggi', () => {
    const home = page('<html><head><title>Home</title></head><body><h1>a</h1></body></html>')
    const c = siteControls({ url: 'https://x.it/', origin: 'https://x.it', https: true, robotsTxt: 'User-agent: ClaudeBot\nDisallow: /', llmsTxt: null, sitemapUrls: 0, sitemapFound: false, pages: [home], broken: [{ url: 'https://x.it/a', status: 404, from: 'https://x.it/' }], linksChecked: 3, errors: [] }, null)
    expect(c.find((x) => x.id === 'ai-crawlers')?.status).toBe('fail')
    expect(c.find((x) => x.id === 'schema-org')?.status).toBe('fail')
    expect(c.find((x) => x.id === 'broken-links')?.status).toBe('fail')
    expect(scoreOf(c).score).toBeLessThan(60)
    expect(geoScore({ technical: 50, schema: null })).toBe(50)
  })
})

describe('audit annunci', () => {
  const g = [
    { name: 'A', status: 'ENABLED', type: 'SEARCH', cost: 800, clicks: 200, impressions: 4000, conversions: 10, value: 0, impressionShare: 0.5, budgetLost: 0.1, rankLost: 0.4 },
    { name: 'B', status: 'ENABLED', type: 'SEARCH', cost: 400, clicks: 50, impressions: 3000, conversions: 0, value: 0, impressionShare: null, budgetLost: null, rankLost: null },
  ]
  it('google: spreco, ranking, termini', () => {
    const terms = [{ campaign: 'A', term: 'lavoro concessionaria', cost: 350, clicks: 8, conversions: 0 }, { campaign: 'A', term: 'suzuki', cost: 30, clicks: 8, conversions: 0 }, { campaign: 'A', term: 'suzuki monza', cost: 200, clicks: 20, conversions: 5 }]
    const c = googleControls(g, terms)
    expect(c.find((x) => x.id === 'g-conv')?.status).toBe('pass')
    expect(c.find((x) => x.id === 'g-waste-campaigns')?.status).toBe('fail')
    expect(c.find((x) => x.id === 'g-rank')?.status).toBe('fail')
    expect(c.find((x) => x.id === 'g-terms')?.status).toBe('fail')
    const w = wasteList(g, terms, [])
    expect(w[0].name).toBe('B')
    expect(w.some((x) => x.name === 'lavoro concessionaria')).toBe(true)
    expect(w.some((x) => x.name === 'suzuki')).toBe(false)
    expect(healthOf(c).score).toBeLessThan(80)
  })
  it('meta: le campagne traffico non sono spreco', () => {
    const camps = [{ name: 'T', status: 'ACTIVE', objective: 'OUTCOME_TRAFFIC', spend: 900, impressions: 90000, clicks: 900, linkClicks: 800, results: 0, reach: 40000, frequency: 2 }, { name: 'L', status: 'ACTIVE', objective: 'OUTCOME_LEADS', spend: 300, impressions: 30000, clicks: 300, linkClicks: 250, results: 12, reach: 20000, frequency: 1.5 }]
    expect(metaControls(camps).find((x) => x.id === 'm-waste')?.status).toBe('pass')
    expect(wasteList([], null, camps)).toHaveLength(0)
  })
  it('meta: nessun risultato = tracciamento critico', () => {
    const c = metaControls([{ name: 'M', status: 'ACTIVE', spend: 300, impressions: 30000, clicks: 400, linkClicks: 200, results: 0, reach: 10000, frequency: 3 }])
    expect(c.find((x) => x.id === 'm-conv')?.status).toBe('fail')
    expect(c.find((x) => x.id === 'm-waste')?.status).toBe('unknown')
  })
})

import { parseJsonWithKey } from '@/lib/json-loose'
describe('risposta AI', () => {
  it('prende l\'oggetto con la chiave attesa anche se il JSON intero non è valido', () => {
    const t = '{"summary":"Le campagne "Dacia" spendono","actions":[{"title":"A","why":"b"}]} {"summary":"ok","actions":[]}'
    expect(parseJsonWithKey(t, 'summary').summary).toBe('ok')
  })
})

import { expiredOffers } from '@/lib/audit/site-crawl'
describe('offerte scadute', () => {
  const today = new Date(2026, 11, 28)
  it('trova le scadenze passate vicino a parole da offerta', () => {
    expect(expiredOffers('Promozione valida fino al 31/03/2026 per infissi.', today)[0].date).toBe('2026-03-31')
    expect(expiredOffers('Offerta valida fino al 2 novembre 2026.', today)[0].date).toBe('2026-11-02')
  })
  it('ignora date future e requisiti vecchi', () => {
    expect(expiredOffers('Promo valida fino al 31/12/2026.', today)).toHaveLength(0)
    expect(expiredOffers('Per auto immatricolate entro il 31/12/2022.', today)).toHaveLength(0)
    expect(expiredOffers('Recensione del 05/11/2026 molto bella.', today)).toHaveLength(0)
  })
})
describe('offerte scadute: parole intere', () => {
  it('non scambia «Centro» per «entro»', () => {
    expect(expiredOffers('Elio Cazzaro, fondatore di Centro CarCazzaro 12 Ottobre 2026 In memoria', new Date(2026, 11, 28))).toHaveLength(0)
  })
})
