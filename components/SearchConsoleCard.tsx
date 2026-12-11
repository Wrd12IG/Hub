"use client"

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { CollapsibleCard } from '@/components/CollapsibleCard'
import { Skeleton } from '@/components/ui/skeleton'
import { pagePath, ctrPct } from '@/lib/search-console-format'
import { SortButton, ariaSort, useTableSort, type SortColumns } from '@/components/table-sort'

interface Row { key: string; clicks: number; impressions: number; ctr: number; position: number }
interface Data { siteUrl: string; totals: { clicks: number; impressions: number; ctr: number; position: number }; queries: Row[]; pages: Row[] }

const API_URL = process.env.NEXT_PUBLIC_API_URL || ''
const pos = (v: number) => v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
// Il Hub imposta .tabular-nums con il font monospazio: per i numeri in tabella e nelle frasi basta l'allineamento delle cifre
const NUM = '[font-variant-numeric:tabular-nums]'
const intFmt = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' })

const SC_COLUMNS: SortColumns<Row> = {
  key: { value: (r) => r.key },
  clicks: { value: (r) => r.clicks, numeric: true },
  impressions: { value: (r) => r.impressions, numeric: true },
  ctr: { value: (r) => r.ctr, numeric: true },
  position: { value: (r) => r.position, first: 'asc' },
}

function Table({ title, firstCol, rows, render }: { title: string; firstCol: string; rows: Row[]; render: (r: Row) => React.ReactNode }) {
  const { view, sort, toggle } = useTableSort(rows, SC_COLUMNS)
  const head = (key: string, label: string, right = true) => (
    <th className={`px-3 py-2 font-medium ${right ? 'text-right' : 'text-left'}`} aria-sort={ariaSort(sort, key)}>
      <SortButton label={label} sortKey={key} sort={sort} onSort={toggle} align={right ? 'right' : 'left'} />
    </th>
  )
  return (
    <div className="min-w-0">
      <p className="mb-2 text-sm font-semibold text-foreground">{title}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nessun dato nel periodo.</p> : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[520px] table-fixed text-sm">
            <colgroup><col /><col className="w-[84px]" /><col className="w-[104px]" /><col className="w-[80px]" /><col className="w-[64px]" /></colgroup>
            <thead>
              <tr className="bg-muted/50 text-xs text-muted-foreground">
                {head('key', firstCol, false)}
                {head('clicks', 'Click')}
                {head('impressions', 'Impression')}
                {head('ctr', 'CTR')}
                {head('position', 'Pos.')}
              </tr>
            </thead>
            <tbody>
              {view.map((r) => (
                <tr key={r.key} className="border-t border-border">
                  <td className="truncate px-3 py-2 text-foreground" title={r.key}>{render(r)}</td>
                  <td className={`px-3 py-2 text-right font-medium text-foreground ${NUM}`}>{intFmt.format(r.clicks)}</td>
                  <td className={`px-3 py-2 text-right text-muted-foreground ${NUM}`}>{intFmt.format(r.impressions)}</td>
                  <td className={`px-3 py-2 text-right text-muted-foreground ${NUM}`}>{ctrPct(r.ctr)}</td>
                  <td className={`px-3 py-2 text-right text-muted-foreground ${NUM}`}>{pos(r.position)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Ricerca organica nella Panoramica: le query che portano traffico e le pagine che lo ricevono, sullo stesso periodo del
 * resto della pagina. Il dettaglio completo (100 righe, dispositivi, paesi) sta nella pagina Search Console.
 */
export function SearchConsoleCard({ clientId, days, range, siteId, siteLabel }: {
  clientId: string; days: number; range: { from: string; to: string } | null
  /** Con più siti: quale (la Search Console è per sito). Senza, il primo. */
  siteId?: string
  /** Con più siti: come si chiama («Renault · www.esempio.it»), per distinguere le schede. */
  siteLabel?: string
}) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // La scheda parte aperta, come le altre della Panoramica: i dati si chiedono subito
  const [wanted, setWanted] = useState(true)

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    setLoading(true); setError(null)
    const period = range ? `from=${range.from}&to=${range.to}` : `days=${days <= 7 ? 7 : days >= 90 ? 90 : 30}`
    fetch(`${API_URL}/api/clients/${clientId}/search-console?${period}&compact=1${siteId ? `&site=${encodeURIComponent(siteId)}` : ''}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
      .then(async (res) => {
        const json = await res.json()
        if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
        if (!cancelled) setData(json)
      })
      .catch((e) => { if (!cancelled) { setData(null); setError(e.message) } })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [wanted, clientId, siteId, days, range?.from, range?.to])

  return (
    <div onClickCapture={() => setWanted(true)}>
      <CollapsibleCard
        defaultOpen
        icon={Search}
        title={siteLabel ? `Ricerca organica · ${siteLabel}` : "Ricerca organica"}
        description="Query che portano traffico e pagine più viste su Google, per il periodo selezionato."
        summary={data ? <span className="text-sm font-semibold text-foreground">{intFmt.format(data.totals.clicks)} click</span> : undefined}
        actions={<Link href={`/clients/${clientId}/search-console${siteId ? `?site=${encodeURIComponent(siteId)}` : ''}`} className="text-xs font-medium text-primary hover:underline" onClickCapture={(e) => e.stopPropagation()}>Dettaglio completo</Link>}
      >
        {loading && !data && <Skeleton className="h-40 rounded-xl" />}
        {error && <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">Dati non disponibili: {error}</p>}
        {data && (
          <div className={`space-y-5 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([['Click', intFmt.format(data.totals.clicks)], ['Impression', intFmt.format(data.totals.impressions)], ['CTR', ctrPct(data.totals.ctr)], ['Posizione media', pos(data.totals.position)]] as const).map(([l, v]) => (
                <div key={l} className="rounded-xl border border-border bg-muted/40 px-4 py-3">
                  <p className="text-xs font-medium text-muted-foreground">{l}</p>
                  <p className={`mt-0.5 text-xl font-bold text-foreground ${NUM}`}>{v}</p>
                </div>
              ))}
            </div>
            <div className="space-y-6">
              <Table title="Query principali" firstCol="Query" rows={data.queries} render={(r) => r.key} />
              <Table title="Pagine principali" firstCol="Pagina" rows={data.pages} render={(r) => pagePath(r.key)} />
            </div>
          </div>
        )}
      </CollapsibleCard>
    </div>
  )
}
