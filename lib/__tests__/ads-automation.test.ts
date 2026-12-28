import { describe, expect, it } from 'vitest'
import { alertSignature, isDue, metaCpaBreaches, negativeProposals, pacingAlerts, pmaxIssues, termKey } from '@/lib/ads-automation/rules'

const camp = (o: Partial<{ cost: number; conversions: number }>) => ({ name: 'C', status: 'ENABLED', type: 'SEARCH', cost: 0, clicks: 0, impressions: 0, conversions: 0, value: 0, impressionShare: null, budgetLost: null, rankLost: null, ...o })

describe('parole negative', () => {
  it('propone i termini che sprecano, non quelli già decisi', () => {
    const terms = [
      { campaign: 'C', term: 'gratis', cost: 40, clicks: 20, conversions: 0 },
      { campaign: 'C', term: 'dacia', cost: 30, clicks: 10, conversions: 0 },
      { campaign: 'C', term: 'buono', cost: 50, clicks: 30, conversions: 4 },
    ]
    const a = negativeProposals([camp({ cost: 100, conversions: 10 })], terms, new Set([termKey('C', 'dacia')]))
    expect(a?.items.map((i) => i.label)).toEqual(['gratis'])
    expect(a?.items[0].status).toBe('proposta')
  })
  it('niente proposte se l\'account non converte', () => {
    expect(negativeProposals([camp({ cost: 100 })], [{ campaign: 'C', term: 'x', cost: 50, clicks: 9, conversions: 0 }], new Set())).toBeNull()
  })
})

describe('soglia costo per risultato Meta', () => {
  const rows = [
    { campaign: 'Lead', adset: 'A', objective: 'OUTCOME_LEADS', spend: 100, results: 2 },
    { campaign: 'Lead', adset: 'B', objective: 'OUTCOME_LEADS', spend: 100, results: 10 },
    { campaign: 'Traffico', adset: 'C', objective: 'OUTCOME_TRAFFIC', spend: 300, results: 0 },
    { campaign: 'Lead', adset: 'D', objective: 'OUTCOME_LEADS', spend: 25, results: 0 },
  ]
  it('avvisa solo sulle campagne a conversione sopra soglia', () => {
    expect(metaCpaBreaches(rows, 20)?.items.map((i) => i.label)).toEqual(['A', 'D'])
  })
  it('senza soglia non fa niente', () => { expect(metaCpaBreaches(rows, null)).toBeNull() })
})

describe('ritmo di spesa', () => {
  it('avvisa se a fine mese si supera il previsto oltre il margine', () => {
    const a = pacingAlerts([{ platform: 'Meta Ads', spentToYesterday: 600, planned: 1000 }, { platform: 'Google Ads', spentToYesterday: 300, planned: 1000 }], 11, 30)
    expect(a?.items.map((i) => i.label)).toEqual(['Meta Ads'])
  })
  it('aspetta almeno 3 giorni di dati', () => {
    expect(pacingAlerts([{ platform: 'Meta Ads', spentToYesterday: 600, planned: 100 }], 3, 30)).toBeNull()
  })
})

describe('Performance Max', () => {
  it('segnala le reti senza conversioni e le campagne che non convertono', () => {
    const a = pmaxIssues([
      { campaign: 'PM1', network: 'SEARCH', cost: 200, conversions: 20 },
      { campaign: 'PM1', network: 'CONTENT', cost: 60, conversions: 0 },
      { campaign: 'PM1', network: 'YOUTUBE_WATCH', cost: 10, conversions: 0 },
      { campaign: 'PM2', network: 'SEARCH', cost: 80, conversions: 0 },
    ])
    expect(a?.items.map((i) => i.label)).toEqual(['PM2', 'PM1 · Rete Display'])
  })
})

describe('quando girare', () => {
  it('rispetta la cadenza', () => {
    const now = new Date('2026-12-28T06:00:00Z')
    expect(isDue(null, 7, now)).toBe(true)
    expect(isDue('2026-12-25T06:00:00Z', 7, now)).toBe(false)
    expect(isDue('2026-12-21T06:30:00Z', 7, now)).toBe(true)
  })
  it('la firma non dipende dall\'ordine', () => {
    const a = { key: 'pacing' as const, title: '', detail: '', items: [{ label: 'a', detail: '' }, { label: 'b', detail: '' }] }
    expect(alertSignature(a)).toBe(alertSignature({ ...a, items: [...a.items].reverse() }))
  })
})
