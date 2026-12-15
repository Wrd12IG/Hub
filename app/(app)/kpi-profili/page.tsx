"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Spiega } from '@/components/spiega';
import Link from 'next/link'
import { Download, Loader2 } from 'lucide-react'
import { ReportSectionNav } from '@/components/report-section-nav'
import { ClientMark } from '@/components/client-mark'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { formatDelta, formatValue, monthLabel, shiftMonth } from '@/lib/kpi-compute'
import { KPI_PROFILES, PROFILE_DEFS, type KpiProfile } from '@/lib/kpi-profiles'
import { buildProfileOverview, cellText, cellTint, columnSummary, deltaText, overviewHeadline, overviewToCsv, type OverviewClient, type SnapshotMap } from '@/lib/kpi-overview'
import { reportScope } from '@/lib/report-access'
import { cn } from '@/lib/utils'

/*
 * KPI per profilo (versione del 4 dicembre): i clienti dello stesso tipo affiancati in una mappa a colori. Ogni cella ha il
 * valore del mese e la variazione sul mese prima; il fondo è verde se il KPI migliora, rosso se peggiora, più intenso quanto
 * più si muove. In testa la riga «tutto il profilo» (somma per conteggi ed euro, mediana per il resto).
 */

const MONTHS_SHOWN = 6
const card = 'rounded-2xl border border-[#DEDAD0] bg-white'
const btn = 'inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DEDAD0] bg-white px-3 text-[13px] font-semibold hover:bg-[#FAF9F5] disabled:cursor-not-allowed disabled:opacity-50'
const toneCls = { good: 'text-[#1F8A5B]', bad: 'text-[#C4442A]', neutral: 'text-[#77746B]' } as const

function currentMonthKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap rounded-full border border-[#DEDAD0] bg-white p-[3px]">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={cn('rounded-full px-3 py-1 text-[13px] font-semibold', value === o.value ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>{o.label}</button>
      ))}
    </div>
  )
}

export default function KpiPerProfiloPage() {
  const { currentUser, clientsById } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const cur = useMemo(currentMonthKey, [])
  const months = useMemo(() => Array.from({ length: MONTHS_SHOWN }, (_, i) => shiftMonth(cur, -i)), [cur])
  const [profile, setProfile] = useState<KpiProfile>('auto')
  const [month, setMonth] = useState<string>(shiftMonth(cur, -1)) // l'ultimo mese chiuso: è quello della mail
  const [data, setData] = useState<{ clients: OverviewClient[]; snapshots: SnapshotMap } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<string | null>(null)
  const request = useRef(0) // una risposta vecchia non deve coprire quella nuova

  const scope = reportScope(currentUser as any)
  const canSee = scope !== 'none' // amministratori e Account (queste solo con i loro clienti)

  const load = useCallback(async (p: KpiProfile, m: string) => {
    const n = ++request.current
    setLoading(true); setError(null)
    try {
      const res = await authFetch(`/api/admin/kpi-profili?profile=${p}&month=${m}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      if (n === request.current) setData({ clients: json.clients ?? [], snapshots: json.snapshots ?? {} })
    } catch (e) {
      if (n === request.current) { setData(null); setError(e instanceof Error ? e.message : 'Errore') }
    } finally {
      if (n === request.current) setLoading(false)
    }
  }, [authFetch])

  useEffect(() => { if (canSee) load(profile, month) }, [canSee, profile, month, load])
  useEffect(() => { setSortBy(null) }, [profile])

  const overview = useMemo(() => (data ? buildProfileOverview({ profile, month, clients: data.clients, snapshots: data.snapshots }) : null), [data, profile, month])
  const rows = useMemo(() => {
    if (!overview) return []
    const withData = overview.rows.filter((r) => r.hasSnapshot), without = overview.rows.filter((r) => !r.hasSnapshot)
    if (sortBy) withData.sort((a, b) => (b.cells[sortBy]?.vsPrev?.value ?? -Infinity) - (a.cells[sortBy]?.vsPrev?.value ?? -Infinity))
    return [...withData, ...without]
  }, [overview, sortBy])

  const download = () => {
    if (!overview) return
    const blob = new Blob(['﻿' + overviewToCsv(overview)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `kpi-${profile}-${month}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  if (!currentUser) return null
  if (!canSee) return <p className="p-6 text-sm text-[#5A5850]">Pagina riservata agli amministratori e alle account.</p>

  const def = PROFILE_DEFS[profile]
  const partial = overview?.rows.find((r) => r.partialDays !== null)?.partialDays ?? null
  const h = overview ? overviewHeadline(overview) : null

  return (
    <div className="flex flex-col gap-5">
      <ReportSectionNav />

      <header className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[#77746B]">{def.label} · {monthLabel(month)}{month === cur ? ' (in corso)' : ''}</span>
        <h1 className="max-w-5xl text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">
          {loading || !h ? 'Sto leggendo i numeri…' : overview!.total === 0 ? `Nessun cliente con il profilo «${def.label}».` : (
            <>{h.main}.{h.firstLabel && (h.up || h.down) ? <> Sul {h.firstLabel.toLowerCase()}: {h.up > 0 && <span className="text-[#1F8A5B]">{h.up} migliorano</span>}{h.up > 0 && h.down > 0 ? ', ' : ''}{h.down > 0 && <span className="text-[#C4442A]">{h.down} peggiorano</span>}.</> : null}</>
          )}
        </h1>
        <p className="max-w-3xl text-sm text-[#5A5850]">{def.description} Verde = migliora sul mese prima, rosso = peggiora, più intenso quanto più si muove. Clic sul nome di un KPI per mettere in cima chi cresce di più.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        <Seg value={profile} onChange={setProfile} options={KPI_PROFILES.map((p) => ({ value: p, label: PROFILE_DEFS[p].label }))} />
        <Seg value={month} onChange={setMonth} options={months.slice().reverse().map((m) => ({ value: m, label: `${monthLabel(m).replace(/ \d{4}$/, '')}${m === cur ? ' (in corso)' : ''}` }))} />
        <span className="flex-1" />
        <button onClick={download} disabled={!overview || overview.withData === 0} className={btn}><Download className="h-4 w-4" /> Scarica CSV</button>
      </div>

      {error && <p role="alert" className="text-sm text-[#C4442A]">{error}</p>}
      {loading && <p className="flex items-center gap-2 text-sm text-[#5A5850]"><Loader2 className="h-4 w-4 animate-spin" /> Carico i dati…</p>}

      {overview && !loading && overview.total > 0 && (
        <section aria-label="Mappa dei KPI" className={cn(card, 'overflow-hidden')}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-xs text-[#77746B]">
                  <th className="sticky left-0 z-10 min-w-[220px] border-b border-[#ECE9E1] bg-white px-4 py-3 text-left font-medium">Cliente</th>
                  {overview.columns.map((c, i) => (
                    <th key={c.id} className="min-w-[118px] border-b border-[#ECE9E1] px-3 py-3 text-right font-medium">
                      <button type="button" onClick={() => setSortBy(sortBy === c.id ? null : c.id)} className={cn('inline-flex items-center gap-1 text-right hover:text-[#0F0F0D]', sortBy === c.id && 'font-semibold text-[#0F0F0D]')} title="Metti in cima chi cresce di più">
                        {c.label}{i === 0 && <span className="rounded bg-[#FFF6D1] px-1 text-[10px] font-bold text-[#8A6A00]">principale</span>}{sortBy === c.id ? ' ↓' : ''}
                      </button>
                      <Spiega label={c.label} className="ml-1" />
                    </th>
                  ))}
                </tr>
                {overview.withData > 1 && (
                  <tr className="bg-[#FAF9F5]">
                    <th className="sticky left-0 z-10 border-b border-[#ECE9E1] bg-[#FAF9F5] px-4 py-2.5 text-left text-[13px] font-semibold">Tutto il profilo</th>
                    {overview.columns.map((c) => {
                      const s = columnSummary(overview, c)
                      const d = s.value !== null && s.previous ? ((s.value - s.previous) / s.previous) * 100 : null
                      return (
                        <th key={c.id} className="border-b border-[#ECE9E1] px-3 py-2.5 text-right font-normal">
                          <div className="text-[13px] font-semibold">{s.value === null ? '—' : formatValue(s.value, c.unit)}</div>
                          <div className="text-[11px] text-[#77746B]">{s.label}{d !== null ? ` · ${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toLocaleString('it-IT', { maximumFractionDigits: Math.abs(d) < 10 ? 1 : 0 })}%` : ''}</div>
                        </th>
                      )
                    })}
                  </tr>
                )}
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.clientId} className="group">
                    <td className="sticky left-0 z-10 border-b border-[#ECE9E1] bg-white px-4 py-2.5 group-hover:bg-[#FAF9F5]">
                      <Link href={`/clienti/${encodeURIComponent(r.clientId)}`} className="flex items-center gap-2.5 hover:underline">
                        <ClientMark client={clientsById[r.clientId]} name={r.name} size={28} />
                        <span className="truncate text-[13.5px] font-semibold">{r.name}</span>
                      </Link>
                    </td>
                    {r.hasSnapshot
                      ? overview.columns.map((c) => {
                          const k = r.cells[c.id]
                          const tone = k?.vsPrev && !k.vsPrev.small ? k.vsPrev.tone : 'neutral'
                          return (
                            <td key={c.id} className="border-b border-l border-[#ECE9E1] px-3 py-2 text-right [font-variant-numeric:tabular-nums]" style={{ background: cellTint(k) }}
                              title={k?.value === null ? k?.missing : k?.kind === 'proxy' ? 'Stima della piattaforma: manca il dato reale.' : k?.vsYoy ? `Sull'anno prima: ${formatDelta(k.vsYoy, k.unit)}` : undefined}>
                              <div className="text-[13.5px] font-semibold">{cellText(k)}</div>
                              <div className={cn('text-[11px] font-semibold', toneCls[tone])}>{deltaText(k)}</div>
                            </td>
                          )
                        })
                      : <td colSpan={Math.max(1, overview.columns.length)} className="border-b border-[#ECE9E1] px-3 py-2.5 text-right text-xs text-[#77746B]">{r.inMail === false ? 'Non è nella mail mensile, quindi non si calcola' : <>Da calcolare in <Link href="/andamento-clienti" className="font-semibold text-[#8A6A00] hover:underline">Andamento clienti</Link></>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-[#ECE9E1] px-4 py-3 text-xs text-[#77746B]">
            «~» stima della piattaforma, «—» dato che manca; variazione grigia = base troppo piccola per un giudizio.{partial !== null && <> Mese in corso: numeri dei primi {partial} giorni.</>}
            {profile === 'auto' && <> Imbuto, marca e provenienza dei lead sono in <Link href="/kpi-concessionari" className="font-semibold text-[#8A6A00] hover:underline">KPI concessionari</Link>.</>}
          </p>
        </section>
      )}
    </div>
  )
}
