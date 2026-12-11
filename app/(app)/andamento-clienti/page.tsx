"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { ReportSectionNav } from '@/components/report-section-nav'
import { ClientMark } from '@/components/client-mark'
import { KpiWeeklyGrid } from '@/components/kpi-weekly-cards'
import { isMonthKey, previousMonthKey } from '@/lib/manual-kpis'
import { KPI_PROFILES, PROFILE_DEFS, type KpiProfile } from '@/lib/kpi-profiles'
import { formatDelta, formatValue, monthLabel, type ClientMonthly, type VerdictState } from '@/lib/kpi-compute'
import { andamentoHeadline, countStates, goingWell, mainKpi, missingData, shortAlert, sortForReview, toWatch, weekMoves } from '@/lib/andamento'
import { reportScope } from '@/lib/report-access'
import { cn } from '@/lib/utils'

/*
 * Andamento clienti (versione del mockup del 4 dicembre): una frase in testa, come stanno tutti i clienti e per settore,
 * una riga per cliente con il KPI principale, i confronti, le settimane e i segnali; il clic apre i grafici per KPI.
 * Le fotografie sono le stesse della mail mensile (lib/kpi-compute.ts). Amministratori: tutti i clienti; Account: solo i
 * propri (il filtro lo fa l'API, lib/report-access.ts).
 */

type Snap = { computedAt: string; result: ClientMonthly }
type Included = { id: string; name: string; profile?: KpiProfile }

const CONCURRENCY = 2
const card = 'rounded-2xl border border-[#DEDAD0] bg-white'
const btn = 'inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DEDAD0] bg-white px-3 text-[13px] font-semibold hover:bg-[#FAF9F5] disabled:cursor-not-allowed disabled:opacity-50'
const STATE: Record<VerdictState, { label: string; color: string; pill: string }> = {
  down: { label: 'In calo', color: '#C4442A', pill: 'bg-[#FBEFEC] text-[#C4442A]' },
  flat: { label: 'Stabile', color: '#77746B', pill: 'bg-[#F3F1EA] text-[#5A5850]' },
  up: { label: 'In crescita', color: '#1F8A5B', pill: 'bg-[#E3F3EA] text-[#1F8A5B]' },
  unknown: { label: 'Dati insufficienti', color: '#DEDAD0', pill: 'bg-[#F3F1EA] text-[#77746B]' },
}
const tone = (t?: string) => (t === 'good' ? 'text-[#1F8A5B]' : t === 'bad' ? 'text-[#C4442A]' : 'text-[#5A5850]')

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

function StateBar({ counts, height = 30, labels = true }: { counts: Record<VerdictState, number>; height?: number; labels?: boolean }) {
  const order: VerdictState[] = ['down', 'flat', 'up', 'unknown']
  return (
    <div className="flex gap-[2px] overflow-hidden rounded-lg" style={{ height }}>
      {order.filter((s) => counts[s] > 0).map((s) => (
        <span key={s} className="flex items-center pl-2.5 text-[13px] font-bold" style={{ flex: counts[s], background: STATE[s].color, color: s === 'unknown' ? '#5A5850' : '#fff' }} title={`${STATE[s].label}: ${counts[s]}`}>{labels ? counts[s] : ''}</span>
      ))}
    </div>
  )
}

function WeekBars({ r }: { r: ClientMonthly }) {
  const moves = weekMoves(r, mainKpi(r))
  if (moves.length === 0) return <span className="text-xs text-[#77746B]">—</span>
  const max = Math.max(1, ...moves.map((m) => Math.abs(m.value ?? 0)))
  return (
    <div className="flex h-9 items-center gap-1.5" title={moves.map((m) => `${m.label}: ${m.value === null ? '—' : `${m.value > 0 ? '+' : ''}${Math.round(m.value)}%`}`).join('\n')}>
      {moves.map((m) => {
        const h = m.value === null ? 0 : Math.max(3, (Math.abs(m.value) / max) * 16)
        const color = m.tone === 'good' ? '#1F8A5B' : m.tone === 'bad' ? '#C4442A' : '#B8B5AC'
        return (
          <span key={m.label} className="relative flex h-full w-5 flex-col">
            <span className="flex flex-1 items-end">{m.value !== null && m.value >= 0 && <span className="w-full rounded-[3px]" style={{ height: h, background: color }} />}</span>
            <span className="h-px bg-[#DEDAD0]" />
            <span className="flex flex-1 items-start">{m.value !== null && m.value < 0 && <span className="w-full rounded-[3px]" style={{ height: h, background: color }} />}</span>
          </span>
        )
      })}
    </div>
  )
}

export default function AndamentoClientiPage() {
  const { authFetch } = useAuthFetch()
  const { currentUser, clientsById } = useLayoutData()
  const scope = reportScope(currentUser as any)
  const [month, setMonth] = useState(previousMonthKey())
  const [included, setIncluded] = useState<Included[]>([])
  const [snaps, setSnaps] = useState<Record<string, Snap>>({})
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sector, setSector] = useState<KpiProfile | 'all'>('all')
  const [state, setState] = useState<VerdictState | 'all'>('all')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string[]>([])
  const stop = useRef(false)

  const load = useCallback(async () => {
    if (!isMonthKey(month)) return
    setLoading(true)
    try {
      const res = await authFetch(`/api/admin/monthly-kpi-mail/snapshots?month=${month}`)
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j?.error || `Errore ${res.status}`)
      setIncluded(j.included ?? []); setSnaps(j.snapshots ?? {}); setErrors({})
    } catch (e: any) { toast.error(e.message || 'Impossibile leggere') }
    finally { setLoading(false) }
  }, [authFetch, month])

  useEffect(() => { if (scope !== 'none') load() }, [load, scope])

  async function computeOne(c: Included): Promise<void> {
    try {
      const res = await authFetch('/api/admin/monthly-kpi-mail/client', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: c.id, month }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j?.error || `Errore ${res.status}`)
      setSnaps((s) => ({ ...s, [c.id]: { computedAt: new Date().toISOString(), result: j.result } }))
      setErrors((e) => { const n = { ...e }; delete n[c.id]; return n })
    } catch (e: any) { setErrors((x) => ({ ...x, [c.id]: e.message || 'Errore' })) }
  }
  async function run(list: Included[]) {
    if (list.length === 0) return
    stop.current = false; setRunning(true); setProgress({ done: 0, total: list.length })
    let next = 0, done = 0
    const worker = async () => { while (!stop.current) { const c = list[next++]; if (!c) return; await computeOne(c); setProgress({ done: ++done, total: list.length }) } }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
    setRunning(false)
  }
  async function refreshOne(id: string) {
    const c = included.find((x) => x.id === id); if (!c) return
    setBusy((b) => [...b, id]); await computeOne(c); setBusy((b) => b.filter((x) => x !== id))
  }

  const all = useMemo(() => included.map((c) => snaps[c.id]?.result).filter((r): r is ClientMonthly => !!r), [included, snaps])
  const inSector = useMemo(() => (sector === 'all' ? all : all.filter((r) => r.profile === sector)), [all, sector])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sortForReview(inSector.filter((r) => (state === 'all' || r.verdict.state === state) && (!q || r.name.toLowerCase().includes(q))))
  }, [inSector, state, search])
  const counts = countStates(inSector)
  const missing = useMemo(() => included.filter((c) => !snaps[c.id]?.result.weeks), [included, snaps])
  const sectorCounts = useMemo(() => {
    const m: Partial<Record<KpiProfile, Record<VerdictState, number>>> = {}
    for (const r of all) { const c = (m[r.profile] ??= { down: 0, flat: 0, up: 0, unknown: 0 }); c[r.verdict.state]++ }
    return m
  }, [all])

  if (!currentUser) return null
  if (scope === 'none') return <p className="p-6 text-sm text-[#5A5850]">Pagina riservata agli amministratori e alle account.</p>

  const h = andamentoHeadline(inSector)
  const watch = toWatch(inSector, 5)
  const best = goingWell(inSector, 4)
  const gaps = missingData(inSector)
  const label = isMonthKey(month) ? monthLabel(month) : '—'

  return (
    <div className="flex flex-col gap-5">
      <ReportSectionNav />

      <header className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[#77746B]">{label} · {all.length} {all.length === 1 ? 'cliente' : 'clienti'}{scope === 'mine' ? ' che segui' : ''} · confronto con il mese prima</span>
        <h1 className="max-w-5xl text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">
          {loading ? 'Sto leggendo le fotografie…' : all.length === 0 ? 'Nessun cliente ancora calcolato per questo mese.' : (
            <>{h.down && <span className="text-[#C4442A]">{h.down}</span>}{h.down && h.up ? ', ' : ''}{h.up && <span className="text-[#1F8A5B]">{h.up}</span>}{(h.down || h.up) ? '. ' : ''}{h.rest}</>
          )}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-[#5A5850]">
          Il verdetto guarda il KPI principale del profilo contro il mese prima; sotto i 10 eventi diciamo «dati insufficienti» invece di inventare una percentuale.
          {scope === 'all' && <> Chi compare qui e con quali KPI si sceglie in <Link href="/admin/report-mensile" className="font-semibold text-[#8A6A00] hover:underline">Mail mensile KPI</Link>.</>}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="inline-flex h-9 items-center gap-2 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] text-[#5A5850]">Mese
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} disabled={running} className="bg-transparent font-semibold text-[#0F0F0D] outline-none" />
        </label>
        <Seg value={sector} onChange={setSector} options={[{ value: 'all' as const, label: `Tutti ${all.length}` }, ...KPI_PROFILES.filter((p) => sectorCounts[p]).map((p) => ({ value: p, label: `${PROFILE_DEFS[p].label} ${Object.values(sectorCounts[p]!).reduce((a, b) => a + b, 0)}` }))]} />
        <Seg value={state} onChange={setState} options={[{ value: 'all' as const, label: 'Ogni stato' }, { value: 'down' as const, label: `In calo ${counts.down}` }, { value: 'up' as const, label: `In crescita ${counts.up}` }]} />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cerca un cliente…" className="h-9 w-48 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] outline-none" />
        <span className="flex-1" />
        {missing.length > 0 && <button type="button" className={btn} disabled={running || loading} onClick={() => run(missing)}>{running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Calcola i mancanti ({missing.length})</button>}
        <button type="button" className={btn} disabled={running || loading || included.length === 0}
          onClick={() => { if (window.confirm(`Ricalcolo ${included.length === 1 ? 'il cliente' : `i ${included.length} clienti`}? ${included.length > 1 ? 'Richiede alcuni minuti.' : ''}`)) run(included) }}>Ricalcola tutti</button>
        {running && <button type="button" className={btn} onClick={() => { stop.current = true }}>Ferma ({progress.done}/{progress.total})</button>}
      </div>

      {Object.keys(errors).length > 0 && (
        <div className="rounded-xl border border-[#FFD21F] bg-[#FFF6D1] p-3 text-xs text-[#0F0F0D]">
          <b>Non calcolati ({Object.keys(errors).length})</b>, premi «Calcola i mancanti» per riprovare: {included.filter((c) => errors[c.id]).map((c) => `${c.name} (${errors[c.id]})`).join(' · ')}
        </div>
      )}

      {!loading && included.length === 0 && <p className="text-sm text-[#5A5850]">{scope === 'mine' ? 'Nessuno dei clienti che segui è nella mail mensile dei KPI: chiedi a un amministratore di aggiungerlo.' : 'Nessun cliente da mostrare: in «Mail mensile KPI» accendi «Nella mail» e assegna un profilo ai clienti.'}</p>}

      {all.length > 0 && (
        <section aria-label="Come stanno i clienti" className={cn(card, 'grid grid-cols-1 gap-7 p-5 lg:grid-cols-[1.25fr_1fr]')}>
          <div className="flex flex-col gap-3">
            <h2 className="text-[15px] font-semibold">Come stanno {sector === 'all' ? `i ${all.length} clienti` : `i clienti ${PROFILE_DEFS[sector].label.toLowerCase()}`}</h2>
            <StateBar counts={counts} />
            <div className="flex flex-wrap gap-4 text-[13px] text-[#5A5850]">
              {(['down', 'flat', 'up', 'unknown'] as VerdictState[]).map((s) => (
                <button key={s} type="button" onClick={() => setState(state === s ? 'all' : s)} className={cn('inline-flex items-center gap-1.5 hover:text-[#0F0F0D]', state === s && 'font-semibold text-[#0F0F0D]')}>
                  <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STATE[s].color }} />{STATE[s].label.toLowerCase()} <b className="text-[#0F0F0D]">{counts[s]}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[15px] font-semibold">Per settore</h2>
            {KPI_PROFILES.filter((p) => sectorCounts[p]).map((p) => {
              const c = sectorCounts[p]!
              return (
                <button key={p} type="button" onClick={() => setSector(sector === p ? 'all' : p)} className={cn('grid grid-cols-[130px_minmax(0,1fr)_32px] items-center gap-3 rounded-md text-left text-[13px] hover:bg-[#FAF9F5]', sector === p && 'font-semibold')}>
                  <span>{PROFILE_DEFS[p].label}</span><StateBar counts={c} height={10} labels={false} /><b className="text-right font-semibold text-[#5A5850]">{c.down + c.flat + c.up + c.unknown}</b>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {all.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-label="Tutti i clienti" className={cn(card, 'overflow-hidden')}>
            <div className="flex flex-wrap items-baseline gap-2.5 border-b border-[#ECE9E1] px-5 py-4">
              <h2 className="text-[15px] font-semibold">{state === 'all' ? 'Tutti i clienti' : STATE[state].label}</h2>
              <span className="text-[13px] text-[#77746B]">{shown.length} · dal calo più forte · clic per i grafici</span>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[980px]">
                <div className="grid grid-cols-[38px_minmax(170px,1.3fr)_minmax(150px,1fr)_80px_80px_140px_minmax(140px,1fr)_110px] items-center gap-3.5 border-b border-[#ECE9E1] px-5 py-2.5 text-xs text-[#77746B]">
                  <span /><span>Cliente</span><span>KPI principale</span><span>vs mese prima</span><span>vs anno prima</span><span>Settimane</span><span>Segnali</span><span />
                </div>
                {shown.map((r) => {
                  const k = mainKpi(r)
                  const isOpen = open === r.clientId
                  return (
                    <div key={r.clientId} className={cn('border-b border-[#ECE9E1] last:border-b-0', isOpen && 'bg-[#FAF9F5]')}>
                      <button type="button" onClick={() => setOpen(isOpen ? null : r.clientId)} aria-expanded={isOpen}
                        className="grid w-full grid-cols-[38px_minmax(170px,1.3fr)_minmax(150px,1fr)_80px_80px_140px_minmax(140px,1fr)_110px] items-center gap-3.5 px-5 py-3 text-left hover:bg-[#FAF9F5]">
                        <ClientMark client={clientsById[r.clientId]} name={r.name} size={36} />
                        <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{r.name}</span><span className="text-xs text-[#77746B]">{PROFILE_DEFS[r.profile]?.label ?? r.profile}</span></span>
                        <span className="flex min-w-0 flex-col"><span className="truncate text-xs text-[#77746B]">{k?.label ?? '—'}</span><span className="text-[17px] font-semibold tracking-tight">{k && k.value !== null ? formatValue(k.value, k.unit) : '—'}{k?.kind === 'proxy' && <sup className="text-[#8A6A00]">*</sup>}</span></span>
                        <span className={cn('text-[13.5px] font-bold', tone(k?.vsPrev?.tone))}>{k?.vsPrev ? formatDelta(k.vsPrev, k.unit) : '—'}</span>
                        <span className={cn('text-[13.5px] font-bold', tone(k?.vsYoy?.tone))}>{k?.vsYoy ? formatDelta(k.vsYoy, k.unit) : '—'}</span>
                        <WeekBars r={r} />
                        <span className="flex flex-wrap gap-1">{r.alerts.slice(0, 2).map((a, i) => { const s = shortAlert(a); return <span key={i} title={a} className={cn('rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold', s.tone === 'bad' ? 'bg-[#FBEFEC] text-[#C4442A]' : 'bg-[#F3F1EA] text-[#5A5850]')}>{s.text}</span> })}</span>
                        <span className={cn('justify-self-end rounded-full px-2.5 py-1 text-xs font-bold', STATE[r.verdict.state].pill)}>{STATE[r.verdict.state].label}</span>
                      </button>
                      {isOpen && (
                        <div className="flex flex-col gap-3 px-5 pb-5 pl-[72px]">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <p className="max-w-3xl text-sm text-[#3F3D38]">{r.verdict.headline}{r.alerts.length > 0 && <span className="text-[#5A5850]"> {r.alerts.join(' ')}</span>}</p>
                            <span className="flex gap-2">
                              <Link href={`/clienti/${encodeURIComponent(r.clientId)}`} className={btn}>Apri la scheda</Link>
                              <button type="button" className={btn} disabled={running || busy.includes(r.clientId)} onClick={() => refreshOne(r.clientId)}><RefreshCw className={cn('h-3.5 w-3.5', busy.includes(r.clientId) && 'animate-spin')} />Aggiorna</button>
                            </span>
                          </div>
                          <KpiWeeklyGrid snap={r} />
                        </div>
                      )}
                    </div>
                  )
                })}
                {shown.length === 0 && <p className="px-5 py-5 text-sm text-[#5A5850]">Nessun cliente con questi filtri.</p>}
              </div>
            </div>
          </section>

          <aside className="flex flex-col gap-5">
            <section aria-label="Da guardare subito" className={cn(card, 'px-5 py-4')}>
              <h2 className="mb-1 text-[15px] font-semibold">Da guardare subito</h2>
              {watch.length === 0 && <p className="py-2 text-sm text-[#5A5850]">Nessun cliente in calo.</p>}
              {watch.map((w) => (
                <button key={w.r.clientId} type="button" onClick={() => setOpen(w.r.clientId)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-[#ECE9E1] py-2.5 text-left first-of-type:border-t-0 hover:underline">
                  <b className="truncate text-sm font-semibold">{w.r.name}</b><span className="text-sm font-bold text-[#C4442A]">{w.delta}</span>
                  <small className="col-span-2 truncate text-xs text-[#77746B]">{w.why}</small>
                </button>
              ))}
            </section>
            {best.length > 0 && (
              <section aria-label="Chi va meglio" className={cn(card, 'px-5 py-4')}>
                <h2 className="mb-1 text-[15px] font-semibold">Chi va meglio</h2>
                {best.map((w) => (
                  <button key={w.r.clientId} type="button" onClick={() => setOpen(w.r.clientId)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-[#ECE9E1] py-2.5 text-left first-of-type:border-t-0 hover:underline">
                    <b className="truncate text-sm font-semibold">{w.r.name}</b><span className="text-sm font-bold text-[#1F8A5B]">{w.delta}</span>
                    <small className="col-span-2 truncate text-xs text-[#77746B]">{w.why}</small>
                  </button>
                ))}
              </section>
            )}
            {gaps.length > 0 && (
              <section aria-label="Dati mancanti" className={cn(card, 'px-5 py-4')}>
                <h2 className="mb-1 text-[15px] font-semibold">Dati mancanti <span className="text-sm font-medium text-[#77746B]">{gaps.length}</span></h2>
                {gaps.slice(0, 6).map((g) => (
                  <div key={g.name} className="border-t border-[#ECE9E1] py-2 first-of-type:border-t-0">
                    <b className="block truncate text-sm font-semibold">{g.name}</b>
                    <small className="text-xs text-[#77746B]">{g.what.join(', ')}</small>
                  </div>
                ))}
                {gaps.length > 6 && <p className="pt-1 text-xs text-[#77746B]">e altri {gaps.length - 6}</p>}
                {scope === 'all' && <Link href="/admin/report-mensile/dati-reali" className="mt-2 inline-block text-[13px] font-semibold text-[#8A6A00] hover:underline">Inserisci i dati reali</Link>}
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
