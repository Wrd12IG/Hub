import { assemblePlan, normalizeCalendar, normalizePersonas, normalizeResearch, slug, type CreateConfirm, type CreateInput } from '@/lib/marketing-plan/create'
import { computePlan, unassigned } from '@/lib/marketing-plan/engine'
import { sanitizePlan } from '@/lib/marketing-plan/sanitize'

const input: CreateInput = { year: 2027, clientName: 'Prova Auto', city: 'Monza', site: 'https://prova.it', kind: 'concessionaria', include: '', exclude: '', budget: null, notes: '' }

function build(budget: number, kind: CreateInput['kind'] = 'concessionaria', revenues: (number | null)[] = [80_000_000, 40_000_000]) {
  const research = normalizeResearch({
    legalName: 'Prova Auto Srl',
    companies: revenues.map((r, i) => ({ name: `Società ${i + 1}`, revenue: r })),
    products: [],
    events: [{ name: 'Sagra', place: 'Monza', from: '2027-05-10', to: '2027-05-12' }, { name: 'Fiera', place: 'Lissone' }],
    budget: { amount: 180000 },
  }, { ...input, kind })
  const confirm: CreateConfirm = {
    budget,
    products: kind === 'concessionaria'
      ? [{ name: 'Yaris', group: 'Auto nuove Toyota', launch: null }, { name: 'RAV4', group: 'Auto nuove Toyota', launch: 'nuova' }, { name: 'Proace', group: 'Veicoli commerciali', launch: null }, { name: 'Usato garantito', group: 'Usato', launch: null }, { name: 'Service: clienti attivi', group: 'Service', launch: null }]
      : [{ name: 'Cucina Alfa', group: 'Cucine', launch: null }, { name: 'Bagno Beta', group: 'Arredo bagno', launch: null }, { name: 'Assistenza', group: 'Assistenza', launch: null }],
    events: research.events,
    answers: '',
  }
  const ids = new Map(research.companies.map((c) => [c.name.toLowerCase(), slug(c.name)]))
  const personas = normalizePersonas({ products: [{ name: 'RAV4', weight: 30, channel: 'linkedin', companies: ['Società 1'], persona: { Età: '45-60' }, launchMonth: 4, launchText: 'Serata di lancio' }] }, confirm, ids)
  const cal = normalizeCalendar({ months: { nuove: [{ text: 'Volantini', medium: 'volantini' }] }, eventGroups: { sagra: ['nuove', 'usato'] }, toVerify: ['Date della fiera'] }, kind, confirm)
  return sanitizePlan(assemblePlan({ ...input, kind }, research, confirm, personas, cal))
}

describe('crea il piano con l\'AI', () => {
  it('il budget torna tutto nelle attività, senza quote non assegnate', () => {
    const plan = build(180_000)
    const c = computePlan(plan)
    expect(c.total).toBe(180_000)
    expect(unassigned(plan, c)).toEqual([])
    const sum = Object.values(c.activities).reduce((s, a) => s + a.total, 0)
    expect(sum).toBeCloseTo(180_000, 0)
    for (const v of plan.voci) expect(c.pctSum[v.id]).toBeCloseTo(1)
  })

  it('divide le società per fatturato e mette presentazione, eventi e persona', () => {
    const plan = build(180_000)
    const c = computePlan(plan)
    expect(c.companyBudget['societa-1']).toBe(120_000)
    expect(plan.activities.some((a) => a.type === 'presentazione' && a.text === 'Serata di lancio')).toBe(true)
    expect(plan.activities.filter((a) => a.type === 'evento')).toHaveLength(3)
    expect(new Set(plan.events.map((e) => e.company)).size).toBe(2)
    expect(plan.items.find((i) => i.label === 'RAV4')?.companies).toEqual(['societa-1'])
    expect(plan.toVerify).toEqual(['Date della fiera'])
    // i veicoli commerciali prendono il 10% delle auto nuove, anche se da soli nel loro gruppo
    expect(c.items.proace.pct).toBeCloseTo(0.1)
  })

  it('radio e tv solo con budget alto', () => {
    expect(build(100_000).pushMediaOrder).not.toContain('radio')
    expect(build(200_000).pushMediaOrder).toContain('radio')
    expect(build(200_000).pushMediaOrder).not.toContain('televisione')
    expect(build(400_000).pushMediaOrder).toContain('televisione')
  })

  it('senza fatturato il budget è quello scritto, e funziona anche per altre attività', () => {
    const plan = build(60_000, 'altro', [null])
    const c = computePlan(plan)
    expect(c.total).toBe(60_000)
    expect(unassigned(plan, c)).toEqual([])
    expect(plan.voci.map((v) => v.id)).toEqual(['prodotti', 'service'])
  })
})
