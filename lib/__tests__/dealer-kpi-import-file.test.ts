import { describe, expect, it } from 'vitest'
import { monthsFromRows } from '@/lib/dealer-kpi/import-file'

describe('file con le colonne dello Sheet', () => {
  it('diventa mesi da file', () => {
    const r = monthsFromRows([
      ['Mese', 'Tipo', 'Marca', 'Provenienza', 'Quantità'],
      ['2026-11', 'Lead', 'Renault', 'Google', '12'],
      ['11/2026', 'Vendita', 'Dacia', 'Showroom', '3'],
      ['2026-12', 'Lead', 'Dacia', 'Meta', '5'],
    ], '2026-12-28T10:00:00Z', 'kpi.xlsx')
    expect(r.error).toBeUndefined()
    expect(r.months.map((m) => m.month)).toEqual(['2026-11', '2026-12'])
    expect(r.months[0].origin).toBe('import')
    expect(r.months[0].totals.byType.lead).toBe(12)
    expect(r.months[0].totals.byType.vendita).toBe(3)
  })
  it('dice cosa manca se le colonne non ci sono', () => {
    const r = monthsFromRows([['Data', 'Cliente'], ['1/11', 'Rossi']], 'x')
    expect(r.months).toHaveLength(0)
    expect(r.error).toBeTruthy()
  })
})
