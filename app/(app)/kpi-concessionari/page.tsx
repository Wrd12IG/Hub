"use client"

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Download, Loader2 } from 'lucide-react'
import { ReportSectionNav } from '@/components/report-section-nav'
import { ClientMark } from '@/components/client-mark'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { monthLabel } from '@/lib/kpi-compute'
import { overviewToCsv, type Breakdown, type Overview } from '@/lib/dealer-kpi/overview'
import { ENTRY_TYPES, TYPE_LABEL, type EntryType } from '@/lib/dealer-kpi/types'
import { cn } from '@/lib/utils'

/*
 * KPI concessionari (versione del 4 dicembre): in testa una frase sull'imbuto del mese, poi l'imbuto di tutti i
 * concessionari, una riga per concessionario con il suo imbuto in piccolo e i tassi, e marca e provenienza dei lead come
 * barre. I numeri vengono dagli Sheet compilati dai clienti (lib/dealer-kpi).
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white'
const btn = 'inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DCD8CE] bg-white px-3 text-[13px] font-semibold hover:bg-[#FAF9F5] disabled:cursor-not-allowed disabled:opacity-50'
const fmt = (n: number) => n.toLocaleString('it-IT')
const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`)
const COLOR: Record<EntryType, string> = { lead: '#F5C518', appuntamento: '#E0A800', preventivo: '#B9862A', vendita: '#1F8A5B' }

function Funnel({ o }: { o: Overview }) {
  const max = Math.max(1, ...ENTRY_TYPES.map((t) => o.totals[t]))
  const rate: Record<EntryType, string | null> = {
    lead: null,
    appuntamento: o.rates.appointmentRate === null ? null : `${pct(o.rates.appointmentRate)} dei lead`,
    preventivo: o.rates.quoteRate === null ? null : `${pct(o.rates.quoteRate)} degli appuntamenti`,
    vendita: o.rates.saleRate === null ? null : `${pct(o.rates.saleRate)} dei lead`,
  }
  return (
    <div className="flex flex-col gap-2.5">
      {ENTRY_TYPES.map((t) => (
        <div key={t} className="grid grid-cols-[120px_minmax(0,1fr)_190px] items-center gap-4">
          <span className="text-[13px] text-[#5F626B]">{TYPE_LABEL[t]}</span>
          <div className="h-8 overflow-hidden rounded-lg bg-[#F3F1EB]">
            <div className="flex h-full items-center rounded-lg pl-3 text-[13px] font-bold text-[#141518]" style={{ width: `${Math.max(3, (o.totals[t] / max) * 100)}%`, background: COLOR[t] }}>{o.totals[t] / max > 0.12 ? fmt(o.totals[t]) : ''}</div>
          </div>
          <span className="text-right text-[13px]"><b className="text-[15px] font-semibold">{fmt(o.totals[t])}</b>{rate[t] && <span className="ml-2 text-[#7E818A]">{rate[t]}</span>}</span>
        </div>
      ))}
    </div>
  )
}

function MiniFunnel({ byType }: { byType: Record<EntryType, number> }) {
  const max = Math.max(1, byType.lead)
  return (
    <div className="flex h-8 items-end gap-1" aria-hidden="true">
      {ENTRY_TYPES.map((t) => <span key={t} className="w-4 rounded-t-[3px]" style={{ height: `${Math.max(byType[t] ? 8 : 0, (byType[t] / max) * 100)}%`, background: COLOR[t] }} title={`${TYPE_LABEL[t]}: ${fmt(byType[t])}`} />)}
    </div>
  )
}

function BarList({ title, rows }: { title: string; rows: Breakdown[] }) {
  const sorted = rows.slice().sort((a, b) => b.byType.lead - a.byType.lead)
  const max = Math.max(1, ...sorted.map((r) => r.byType.lead))
  return (
    <section aria-label={title} className={cn(card, 'flex flex-col gap-2.5 p-5')}>
      <div className="flex items-baseline justify-between"><h2 className="text-[15px] font-semibold">{title}</h2><span className="text-xs text-[#7E818A]">lead · vendite</span></div>
      {sorted.length === 0 && <p className="text-sm text-[#5F626B]">Nessun dato.</p>}
      {sorted.slice(0, 10).map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(90px,140px)_minmax(0,1fr)_88px] items-center gap-3 text-[13px]">
          <span className="truncate font-semibold">{r.key}</span>
          <div className="h-2.5 overflow-hidden rounded-full bg-[#F3F1EB]"><div className="h-full rounded-full bg-[#F5C518]" style={{ width: `${(r.byType.lead / max) * 100}%` }} /></div>
          <span className="text-right"><b className="font-semibold">{fmt(r.byType.lead)}</b><span className="text-[#7E818A]"> · {fmt(r.byType.vendita)}</span></span>
        </div>
      ))}
      {sorted.length > 10 && <p className="text-xs text-[#7E818A]">e altri {sorted.length - 10}</p>}
    </section>
  )
}

export default function KpiConcessionariPage() {
  const { authFetch } = useAuthFetch()
  const { clientsById } = useLayoutData()
  const [months, setMonths] = useState<string[] | null>(null)
  const [month, setMonth] = useState<string | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (m: string | null) => {
    setLoading(true); setError(null)
    try {
      const res = await authFetch(`/api/dealer-kpi/overview${m ? `?month=${m}` : ''}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const list: string[] = json.availableMonths ?? []
      setMonths(list)
      if (!m) { setMonth(list.length ? list[list.length - 1] : null); return }
      setOverview(json.overview ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore')
    } finally { setLoading(false) }
  }, [authFetch])

  useEffect(() => { load(null) }, [load])
  useEffect(() => { if (month) load(month) }, [month, load])

  const rows = useMemo(() => (overview ? overview.rows.slice().sort((a, b) => Number(b.hasData) - Number(a.hasData) || b.byType.lead - a.byType.lead) : []), [overview])

  const download = () => {
    if (!overview) return
    const blob = new Blob([overviewToCsv(overview)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `kpi-concessionari-${overview.month}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const o = overview
  return (
    <div className="flex flex-col gap-5">
      <ReportSectionNav />

      <header className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[#7E818A]">Concessionari{o ? ` · ${monthLabel(o.month)} · ${o.withData} su ${o.rows.length} con i dati` : ''} · dagli Sheet dei clienti</span>
        <h1 className="max-w-5xl text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">
          {loading && !o ? 'Sto leggendo gli Sheet…' : !o ? 'Nessuno Sheet ha ancora dati.' : (
            <>{fmt(o.totals.lead)} lead, {fmt(o.totals.appuntamento)} appuntamenti{o.rates.appointmentRate !== null ? ` (${pct(o.rates.appointmentRate)})` : ''} e <span className="text-[#1F8A5B]">{fmt(o.totals.vendita)} vendite</span>{o.rates.saleRate !== null ? `: ${pct(o.rates.saleRate)} dei lead diventa una vendita.` : '.'}</>
          )}
        </h1>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        {months && months.length > 0 && (
          <div className="flex flex-wrap rounded-full border border-[#DCD8CE] bg-white p-[3px]">
            {months.slice().reverse().map((m) => (
              <button key={m} type="button" onClick={() => setMonth(m)} aria-pressed={m === month} className={cn('rounded-full px-3 py-1 text-[13px] font-semibold', m === month ? 'bg-[#141518] text-white' : 'text-[#5F626B] hover:text-[#141518]')}>{monthLabel(m)}</button>
            ))}
          </div>
        )}
        <span className="flex-1" />
        {loading && <Loader2 className="h-4 w-4 animate-spin text-[#7E818A]" />}
        <button onClick={download} disabled={!o || o.withData === 0} className={btn}><Download className="h-4 w-4" /> Scarica CSV</button>
      </div>

      {error && <p className="text-sm text-[#C4442A]">{error}</p>}
      {months && months.length === 0 && !loading && (
        <p className={cn(card, 'p-6 text-sm text-[#5F626B]')}>Nessuno Sheet ha ancora dati. Collega lo Sheet di un concessionario da <Link href="/admin/report-mensile/dati-reali" className="font-semibold text-[#8A6A00] hover:underline">Dati reali</Link> e premi «Rileggi gli Sheet».</p>
      )}

      {o && (
        <>
          <section aria-label="Imbuto" className={cn(card, 'flex flex-col gap-4 p-5')}>
            <h2 className="text-[15px] font-semibold">L&apos;imbuto di tutti i concessionari</h2>
            <Funnel o={o} />
          </section>

          <div className="grid grid-cols-1 items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
            <section aria-label="Per concessionario" className={cn(card, 'overflow-hidden')}>
              <div className="flex items-baseline gap-2.5 border-b border-[#ECE9E1] px-5 py-4"><h2 className="text-[15px] font-semibold">Per concessionario</h2><span className="text-[13px] text-[#7E818A]">dal più lead · clic per la sua pagina</span></div>
              <div className="overflow-x-auto">
                <div className="min-w-[860px]">
                  <div className="grid grid-cols-[36px_minmax(180px,1.4fr)_90px_repeat(4,72px)_repeat(3,84px)] items-center gap-3 border-b border-[#ECE9E1] px-5 py-2.5 text-xs text-[#7E818A]">
                    <span /><span>Cliente</span><span>Imbuto</span>{ENTRY_TYPES.map((t) => <span key={t} className="text-right">{TYPE_LABEL[t]}</span>)}
                    <span className="text-right" title="Appuntamenti su lead">App. / lead</span><span className="text-right" title="Preventivi su appuntamenti">Prev. / app.</span><span className="text-right" title="Vendite su lead">Vend. / lead</span>
                  </div>
                  {rows.map((r) => (
                    <Link key={r.clientId} href={`/clients/${encodeURIComponent(r.clientId)}/dealer-kpi`} className={cn('grid grid-cols-[36px_minmax(180px,1.4fr)_90px_repeat(4,72px)_repeat(3,84px)] items-center gap-3 border-b border-[#ECE9E1] px-5 py-3 last:border-b-0 hover:bg-[#FAF9F5]', !r.hasData && 'opacity-60')}>
                      <ClientMark client={clientsById[r.clientId]} name={r.name} size={32} />
                      <span className="truncate text-sm font-semibold">{r.name}{!r.hasData && <span className="ml-2 text-xs font-medium text-[#7E818A]">senza dati nel mese</span>}</span>
                      {r.hasData ? <MiniFunnel byType={r.byType} /> : <span />}
                      {ENTRY_TYPES.map((t) => <span key={t} className="text-right text-[13.5px] font-semibold [font-variant-numeric:tabular-nums]">{r.hasData ? fmt(r.byType[t]) : '—'}</span>)}
                      <span className="text-right text-[13px] text-[#5F626B]">{r.hasData ? pct(r.appointmentRate) : '—'}</span>
                      <span className="text-right text-[13px] text-[#5F626B]">{r.hasData ? pct(r.quoteRate) : '—'}</span>
                      <span className={cn('text-right text-[13px] font-semibold', r.hasData && r.saleRate !== null && o.rates.saleRate !== null ? (r.saleRate >= o.rates.saleRate ? 'text-[#1F8A5B]' : 'text-[#C4442A]') : 'text-[#5F626B]')}>{r.hasData ? pct(r.saleRate) : '—'}</span>
                    </Link>
                  ))}
                </div>
              </div>
              <p className="border-t border-[#ECE9E1] px-5 py-3 text-xs text-[#7E818A]">Vendite su lead in verde se sopra la media di tutti ({pct(o.rates.saleRate)}), in rosso se sotto. Analytics, Meta Ads e Google Ads di ogni concessionario sono nella sua pagina.</p>
            </section>

            <div className="flex flex-col gap-5">
              <BarList title="Per marca" rows={o.byBrand} />
              <BarList title="Per provenienza" rows={o.bySource} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
