import { campaignBreakdown, computePlan, deriveFixedParams, itemPercentages, offlineBreakdown, roundThousands, serviceShare, totalsOf, unassigned } from '@/lib/marketing-plan/engine'
import { sanitizePlan, sanitizeResult } from '@/lib/marketing-plan/sanitize'
import type { MarketingPlan } from '@/lib/marketing-plan/types'

/** Un piano piccolo, con numeri tondi: 2 aziende, 2 voci, 3 modelli, 2 mesi + 1 PUSH, 1 evento. */
function plan(): MarketingPlan {
  return {
    year: 2027, title: 'Prova', benchmarkPct: null,
    companies: [{ id: 'a', name: 'A', revenue: 6_000_000, pct: 0.01 }, { id: 'b', name: 'B', revenue: 4_000_000, pct: 0.01 }],
    eventsShare: 0.2,
    voci: [{ id: 'nuove', label: 'Nuove', online: 0.5, offline: 0.25 }, { id: 'service', label: 'Service', online: 0.125, offline: 0.125 }],
    items: [
      { id: 'x', label: 'X', voce: 'nuove', category: 'Nuove', pct: null, basePct: 0.6, channelGroup: 'g', companies: [], persona: [] },
      { id: 'y', label: 'Y', voce: 'nuove', category: 'Nuove', pct: null, basePct: 0.4, channelGroup: 'g', companies: ['a'], persona: [] },
      { id: 's', label: 'S', voce: 'service', category: 'Service', pct: null, basePct: 1, channelGroup: 'g', companies: [], persona: [] },
    ],
    periods: [
      { id: 'm01', label: 'Gennaio', kind: 'month', month: 1, weight: 0.5 },
      { id: 'm02', label: 'Febbraio', kind: 'month', month: 2, weight: 0.5 },
      { id: 'push1', label: 'PUSH 1', kind: 'push', month: 2 },
    ],
    pushOnline: 0.2, pushOffline: 0.5,
    channelGroups: [{ id: 'g', label: 'G', shares: { meta: 0.4, google: 0.6, tiktok: 0, linkedin: 0 } }],
    serviceTypes: [{ id: 'tagliando', label: 'Tagliando' }, { id: 'altro', label: 'Altro', rest: true }],
    serviceMix: { '1': { tagliando: 0.75 }, '2': { tagliando: 0.5 } },
    presentationShare: 0.5,
    events: [{ id: 'fiera', name: 'Fiera', from: null, to: null, company: 'b', quota: 1, definitivo: 2000, dateStatus: '', attendance: '', source: '' }],
    activities: [
      { id: 'x1', itemId: 'x', period: 'm01', from: null, to: null, type: 'mese', text: 'x gen' },
      { id: 'x2', itemId: 'x', period: 'm02', from: null, to: null, type: 'mese', text: 'x feb', share: 'rest' },
      { id: 'x3', itemId: 'x', period: 'm02', from: null, to: null, type: 'presentazione', text: 'x lancio', share: 'presentation' },
      { id: 'x4', itemId: 'x', period: 'push1', from: null, to: null, type: 'push', text: 'x push' },
      { id: 'y1', itemId: 'y', period: 'm01', from: null, to: null, type: 'mese', text: 'y gen' },
      { id: 's1', itemId: 's', period: 'm01', from: null, to: null, type: 'servizio', serviceType: 'tagliando', text: 'tagliando gen' },
      { id: 's2', itemId: 's', period: 'm01', from: null, to: null, type: 'servizio', serviceType: 'altro', text: 'altro gen' },
      { id: 'e1', itemId: 'x', period: 'm02', from: null, to: null, type: 'evento', eventId: 'fiera', text: 'Fiera: x' },
      { id: 'e2', itemId: 'y', period: 'm02', from: null, to: null, type: 'evento', eventId: 'fiera', text: 'Fiera: y' },
      { id: 'z', itemId: 'x', period: null, from: null, to: null, type: 'presentazione', text: 'da definire' },
    ],
  }
}

describe('marketing plan engine', () => {
  it('arrotonda alle migliaia come Excel', () => {
    expect(roundThousands(160_402.8)).toBe(160_000)
    expect(roundThousands(1500)).toBe(2000)
  })

  it('le percentuali scritte a mano tolgono spazio alle altre, riproporzionate', () => {
    const p = plan()
    expect(itemPercentages(p.items.filter((i) => i.voce === 'nuove'))).toEqual({ x: 0.6, y: 0.4 })
    p.items[0].pct = 0.9
    expect(itemPercentages(p.items.filter((i) => i.voce === 'nuove'))).toEqual({ x: 0.9, y: expect.closeTo(0.1, 10) })
  })

  it('il tipo «resto» del service prende quello che manca nel mese', () => {
    expect(serviceShare(plan(), 1, 'altro')).toBeCloseTo(0.25)
  })

  it('budget: aziende, eventi, voci e modelli', () => {
    const c = computePlan(plan())
    expect(c.companyBudget).toEqual({ a: 60_000, b: 40_000 })
    expect(c.total).toBe(100_000)
    expect(c.eventsTotal).toBe(20_000)
    expect(c.eventsByCompany.b).toBe(8_000)
    expect(c.voci.nuove.online).toBe(40_000)
    expect(c.items.x.online).toBeCloseTo(24_000)
    // B vende solo X: la sua parte delle auto nuove (60.000 × 40%) va tutta su X
    expect(c.items.x.companies.b).toBeCloseTo(24_000)
    expect(c.items.y.companies.b).toBe(0)
    expect(c.items.y.companies.a).toBeCloseTo(24_000)
  })

  it('attività: mesi, PUSH, presentazione, canali, service ed eventi', () => {
    const c = computePlan(plan())
    // gennaio: 24.000 online × (1-0,2) × 0,5 = 9.600, diviso 40/60 tra Meta e Google
    expect(c.activities.x1.online).toBeCloseTo(9_600)
    expect(c.activities.x1.channels.meta).toBeCloseTo(3_840)
    expect(c.activities.x1.offline).toBeCloseTo(12_000 * 0.5 * 0.5)
    // febbraio diviso a metà con la presentazione
    expect(c.activities.x2.total).toBeCloseTo(c.activities.x3.total)
    expect(c.activities.x2.total + c.activities.x3.total).toBeCloseTo(c.activities.x1.total)
    // PUSH: 20% dell'online e 50% dell'offline (un solo PUSH)
    expect(c.activities.x4.online).toBeCloseTo(24_000 * 0.2)
    // service di gennaio: tagliando 75%, il resto 25%
    expect(c.activities.s1.total / (c.activities.s1.total + c.activities.s2.total)).toBeCloseTo(0.75)
    // evento di B diviso tra le sue due righe, tutto a B, con il definitivo in proporzione
    expect(c.activities.e1.offline).toBeCloseTo(4_000)
    expect(c.activities.e1.companies).toEqual({ b: 4_000 })
    expect(c.activities.e1.definitivoFromEvent).toBeCloseTo(1_000)
    // senza data: nessun budget
    expect(c.activities.z.total).toBe(0)
  })

  it('segnala il budget che non finisce in nessuna riga', () => {
    const p = plan()
    const c = computePlan(p)
    const u = unassigned(p, c)
    // Y non ha febbraio né PUSH, il service non ha febbraio né PUSH
    expect(u.map((x) => x.voce).sort()).toEqual(['nuove', 'service'])
  })

  it('somma budget e risultati, con il definitivo dall\'evento se non è scritto', () => {
    const p = plan()
    const c = computePlan(p)
    const t = totalsOf(p.activities, c, { x1: { lead: 10, vendite: 2, definitivo: 5000 }, e1: { lead: 3 } })
    expect(t.lead).toBe(13)
    expect(t.vendite).toBe(2)
    expect(t.definitivo).toBeCloseTo(5000 + 1000 + 1000)
    expect(t.rows).toBe(p.activities.length)
  })

  it('pulisce piano e risultati', () => {
    const p = sanitizePlan({ ...plan(), extra: 'no', activities: [...plan().activities, { id: 'bad id!', itemId: 'x', type: 'boh' }] })
    expect((p as any).extra).toBeUndefined()
    expect(p.activities.at(-1)).toMatchObject({ id: 'badid', type: 'mese', period: null })
    expect(p.serviceMix['3']).toEqual({ tagliando: 0 })
    expect(() => sanitizePlan({ year: 1990, companies: [{ id: 'a' }] })).toThrow()
    expect(() => sanitizePlan({ ...plan(), activities: [plan().activities[0], plan().activities[0]] })).toThrow()
    expect(sanitizeResult({ lead: 4.4, vendite: -1, definitivo: '', altro: 3 })).toEqual({ lead: 4, definitivo: null })
  })
})

describe('divisioni dell\'anno', () => {
  it('online per tipo di campagna e offline per mezzo, con quote riproporzionate', () => {
    const p = sanitizePlan({
      ...plan(),
      campaignTypes: [{ id: 'ao', label: 'Always On' }, { id: 'lead', label: 'Lead' }],
      campaignMix: { meta: { ao: 0.5, lead: 0.5 }, google: { ao: 2, lead: 2 } },
      offlineMedia: [{ id: 'vol', label: 'Volantini' }, { id: 'aff', label: 'Affissioni' }],
      offlineGroups: [{ id: 'n', label: 'Nuove', categories: ['Nuove'] }],
      offlineMix: { n: { vol: 0.25, aff: 0.75 } },
    })
    const c = computePlan(p)
    const cb = campaignBreakdown(p, c)!
    const meta = p.activities.reduce((s, a) => s + c.activities[a.id].channels.meta, 0)
    expect(cb.byChannel.meta.ao).toBeCloseTo(meta / 2)
    expect(cb.byChannel.google.ao).toBeCloseTo(cb.byChannel.google.lead)
    const ob = offlineBreakdown(p, c)!
    expect(ob.byGroup.n.events).toBeCloseTo(8000)
    expect(ob.byGroup.n.media.aff).toBeCloseTo((ob.byGroup.n.offline - 8000) * 0.75)
    expect(campaignBreakdown(plan(), c)).toBeNull()
  })
})

describe('mezzi pagati con i PUSH', () => {
  it('il mezzo prende la sua quota dell\'offline dei PUSH, il PUSH tiene il resto, il totale non cambia', () => {
    const base = plan()
    const p = sanitizePlan({
      ...base,
      offlineMedia: [{ id: 'vol', label: 'Volantini' }],
      offlineGroups: [{ id: 'n', label: 'Nuove', categories: ['Nuove'] }],
      offlineMix: { n: { vol: 1 } },
      pushMediaShare: { n: { vol: 0.3 } },
      activities: [...base.activities, { id: 'm1', itemId: 'x', period: 'm02', from: null, to: null, type: 'mezzo', text: 'Volantini PUSH', medium: 'vol', pushPeriods: ['push1'] }],
    })
    const before = computePlan(sanitizePlan(base))
    const c = computePlan(p)
    expect(c.activities.m1.online).toBe(0)
    expect(c.activities.m1.offline).toBeCloseTo(before.activities.x4.offline * 0.3)
    expect(c.activities.x4.offline).toBeCloseTo(before.activities.x4.offline * 0.7)
    expect(c.activities.x4.online).toBeCloseTo(before.activities.x4.online)
    const sum = (k: typeof c) => Object.values(k.activities).reduce((s, b) => s + b.total, 0)
    expect(sum(c)).toBeCloseTo(sum(before))
    // Y non ha attività di volantini: il suo PUSH (se ci fosse) non cederebbe niente
    expect(c.activities.y1.total).toBeCloseTo(before.activities.y1.total)
  })
})

describe('foto dei modelli', () => {
  it('accetta solo foto dell\'Hub o di Firebase Storage', async () => {
    const { imageUrl } = await import('@/lib/marketing-plan/sanitize')
    expect(imageUrl('/piani-marketing/sarco-2027/toyota-yaris.webp')).toBe('/piani-marketing/sarco-2027/toyota-yaris.webp')
    expect(imageUrl('https://firebasestorage.googleapis.com/v0/b/x/o/a.png?alt=media')).toMatch(/^https:/)
    expect(imageUrl('https://example.com/a.png')).toBeNull()
    expect(imageUrl('javascript:alert(1)')).toBeNull()
    expect(imageUrl('/piani-marketing/../x.webp')).toBeNull()
  })
})

describe('quote dei PUSH per mezzo ricalcolate', () => {
  it('raggiungono la quota del mezzo, tolto quello che il mese spende già, senza superare il 100%', () => {
    const base = plan()
    const p = sanitizePlan({
      ...base,
      offlineMedia: [{ id: 'vol', label: 'Volantini' }, { id: 'radio', label: 'Radio' }, { id: 'altro', label: 'Altro' }],
      offlineGroups: [{ id: 'n', label: 'Nuove', categories: ['Nuove'] }],
      offlineMix: { n: { vol: 0.5, radio: 0.9, altro: 0.6 } }, // fanno 2: si riproporzionano
      pushMediaOrder: ['vol', 'radio'],
      activities: [
        ...base.activities.map((a) => (a.id === 'x1' ? { ...a, medium: 'vol' } : a)),
        { id: 'm1', itemId: 'x', period: 'm02', from: null, to: null, type: 'mezzo', text: 'Volantini', medium: 'vol', pushPeriods: ['push1'] },
        { id: 'm2', itemId: 'x', period: 'm02', from: null, to: null, type: 'mezzo', text: 'Radio', medium: 'radio', pushPeriods: ['push1'] },
      ],
    })
    const c = computePlan(p)
    const xOff = c.items.x.offline, yOff = c.items.y.offline
    const pool = xOff * 0.5 // solo X ha i mezzi; PUSH = 50% dell'offline
    const already = xOff * c.periodShare.m01.offline
    const vol = Math.min(1, Math.max(0, (0.25 * (xOff + yOff) - already) / pool))
    expect(c.pushMediaShare.n.vol).toBeCloseTo(vol)
    expect(c.pushMediaShare.n.radio).toBeCloseTo(Math.min(1 - vol, (0.45 * (xOff + yOff)) / pool))
    expect(c.pushMediaShare.n.vol + c.pushMediaShare.n.radio).toBeLessThanOrEqual(1 + 1e-12)
    // con pushMediaOrder le quote scritte non contano
    const q = sanitizePlan({ ...p, pushMediaShare: { n: { vol: 0.01, radio: 0.01 } } })
    expect(computePlan(q).pushMediaShare.n.vol).toBeCloseTo(vol)
  })
})

describe('preventivi scritti a mano', () => {
  it('la riga prende il valore, le altre del modello si dividono il resto, il budget del modello non cambia', () => {
    const base = sanitizePlan(plan())
    const before = computePlan(base)
    const xRows = base.activities.filter((a) => a.itemId === 'x' && a.type !== 'evento')
    const xBudget = xRows.reduce((s, a) => s + before.activities[a.id].total, 0)
    const p = sanitizePlan({ ...plan(), activityBudget: { x1: 1000 } })
    const c = computePlan(p)
    expect(c.activities.x1.total).toBeCloseTo(1000)
    expect(xRows.reduce((s, a) => s + c.activities[a.id].total, 0)).toBeCloseTo(xBudget)
    // le altre righe in proporzione
    expect(c.activities.x2.total / c.activities.x4.total).toBeCloseTo(before.activities.x2.total / before.activities.x4.total)
    // online/offline della riga scritta restano nella stessa proporzione
    expect(c.activities.x1.online / c.activities.x1.total).toBeCloseTo(before.activities.x1.online / before.activities.x1.total)
    // gli altri modelli e gli eventi non cambiano
    expect(c.activities.y1.total).toBeCloseTo(before.activities.y1.total)
    expect(c.activities.e1.total).toBeCloseTo(before.activities.e1.total)
    expect(c.overBudget).toEqual([])
  })
  it('evento: le righe dello stesso evento si dividono il suo budget; oltre il budget si segnala', () => {
    const c = computePlan(sanitizePlan({ ...plan(), activityBudget: { e1: 3000 } }))
    expect(c.activities.e1.total).toBeCloseTo(3000)
    expect(c.activities.e2.total).toBeCloseTo(5000)
    const o = computePlan(sanitizePlan({ ...plan(), activityBudget: { e1: 9000 } }))
    expect(o.activities.e2.total).toBe(0)
    expect(o.overBudget).toEqual([{ kind: 'event', id: 'fiera', over: 1000 }])
    expect(sanitizePlan({ ...plan(), activityBudget: { nonce: 5, x1: -3 } }).activityBudget).toBeUndefined()
  })
})

describe('proposta dell\'AI', () => {
  it('prompt con modelli, mesi e storico; lettura che riproporziona e scarta id sconosciuti; applicazione delle scelte', async () => {
    const { buildProposalPrompt, normalizeProposal, applyProposal } = await import('@/lib/marketing-plan/ai')
    const p = sanitizePlan(plan())
    const c = computePlan(p)
    const { prompt } = buildProposalPrompt(p, c, { clientName: 'Prova', focus: ['items', 'months'], notes: 'spingere X', leads: [{ month: '2026-01', lead: 10, vendite: 2 }] })
    expect(prompt).toContain('id=x')
    expect(prompt).toContain('id=m01')
    expect(prompt).toContain('2026-01: 10 lead')
    expect(prompt).toContain('spingere X')
    const raw = { summary: 'ok', items: [{ id: 'x', pct: 80, reason: 'più richiesto' }, { id: 'y', pct: 40 }, { id: 'boh', pct: 50 }], months: [{ id: 'm01', weight: 30 }, { id: 'm02', weight: 10 }], warnings: ['manca il venduto'] }
    const pr = normalizeProposal(raw, p, c, ['items', 'months'])
    const nuove = pr.items.find((v) => v.voce === 'nuove')!
    expect(nuove.rows.map((r) => r.id)).toEqual(['x', 'y'])
    expect(nuove.rows[0].proposed).toBeCloseTo(80 / 120)
    expect(pr.months.find((m) => m.id === 'm01')!.proposed).toBeCloseTo(0.75)
    expect(pr.items.some((v) => v.voce === 'service')).toBe(false) // una sola voce di service: niente da dividere
    // applico solo X e gennaio: X scritta a mano, febbraio riproporzionato perché i pesi facciano 100%
    const next = applyProposal(p, pr, new Set(['item:x', 'month:m01']))
    expect(next.items.find((i) => i.id === 'x')!.pct).toBeCloseTo(80 / 120, 5)
    expect(next.items.find((i) => i.id === 'y')!.pct).toBeNull()
    const w = next.periods.filter((x) => x.kind === 'month').map((x) => x.weight!)
    expect(w[0]).toBeCloseTo(0.75)
    expect(w[0] + w[1]).toBeCloseTo(1)
    expect(p.items.find((i) => i.id === 'x')!.pct).toBeNull() // il piano di partenza non cambia
  })
})

describe('proposta dell\'AI: risposte in forme diverse', () => {
  it('accetta id con «id=», nomi dei modelli, numeri come testo, oggetti al posto delle liste', async () => {
    const { normalizeProposal } = await import('@/lib/marketing-plan/ai')
    const p = sanitizePlan(plan())
    const c = computePlan(p)
    const pr = normalizeProposal({ items: { 'id=x': { pct: '75%', reason: 'a' }, Y: '25' }, mesi: [{ mese: 'Gennaio', peso: '60,5' }, { id: 'm02', weight: 39.5 }] }, p, c, ['items', 'months'])
    const nuove = pr.items.find((v) => v.voce === 'nuove')!
    expect(nuove.rows.find((r) => r.id === 'x')!.proposed).toBeCloseTo(0.75)
    expect(nuove.rows.find((r) => r.id === 'y')!.proposed).toBeCloseTo(0.25)
    expect(pr.months[0].proposed).toBeCloseTo(0.605)
  })
})

describe('attività aggiunte o duplicate', () => {
  it('due righe con la stessa regola si dividono la quota: il budget del modello non cresce', () => {
    const base = sanitizePlan(plan())
    const before = computePlan(base)
    const p = sanitizePlan({ ...plan(), activities: [...plan().activities, { ...plan().activities[0], id: 'x1-copia', text: 'copia' }] })
    const c = computePlan(p)
    expect(c.activities.x1.total).toBeCloseTo(before.activities.x1.total / 2)
    expect(c.activities['x1-copia'].total).toBeCloseTo(before.activities.x1.total / 2)
  })
})

describe('piano caricato da Excel (fixedBudgets)', () => {
  it('usa i budget del foglio riga per riga e somma voci, modelli ed eventi', () => {
    const p = plan()
    p.fixedBudgets = Object.fromEntries(p.activities.map((a, i) => [a.id, { online: 100 * (i + 1), offline: 10, channels: { meta: 100 * (i + 1) } }]))
    const c = computePlan(sanitizePlan(p))
    const sum = p.activities.reduce((s, _a, i) => s + 100 * (i + 1) + 10, 0)
    expect(c.total).toBeCloseTo(sum)
    expect(c.activities.x1.online).toBe(100)
    expect(c.activities.x1.channels.meta).toBe(100)
    expect(c.eventBudget.fiera).toBeCloseTo(c.activities.e1.total + c.activities.e2.total)
    expect(c.activities.e1.companies.b).toBeCloseTo(c.activities.e1.total)
    expect(unassigned(p, c)).toEqual([])
    expect(c.items.x.total + c.items.y.total).toBeCloseTo(c.voci.nuove.total)
  })
})

describe('piano da Excel modificabile', () => {
  it('i parametri ricavati tornano le righe; cambiandoli le righe si riproporzionano', () => {
    const p = plan()
    p.fixedBudgets = Object.fromEntries(p.activities.filter((a) => a.period).map((a, i) => [a.id, { online: 100 * (i + 1), offline: 20, channels: { meta: 60 * (i + 1), google: 40 * (i + 1) } }]))
    const d = deriveFixedParams(sanitizePlan(p))
    const c = computePlan(d)
    expect(c.activities.x1.online).toBeCloseTo(100)
    expect(c.activities.x1.channels.meta).toBeCloseTo(60)
    const q = structuredClone(d)
    q.companies[0].pct *= 2
    q.items.find((i) => i.id === 'x')!.pct = 0.5
    const e = computePlan(q)
    expect(Object.values(e.activities).reduce((s, a) => s + a.total, 0)).toBeCloseTo(e.total)
    expect(e.items.x.online).toBeCloseTo(e.voci.nuove.online * 0.5)
    expect(e.total).toBeGreaterThan(c.total)
  })
})
