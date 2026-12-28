"use client"

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, CalendarCheck, CalendarDays, Car, Coins, Download, ExternalLink, Eye, FileText,
  Inbox, Info, Loader2, Upload, MapPin, Megaphone, MousePointerClick, Phone, RefreshCw, Sheet as SheetIcon, Table2, TrendingDown, TrendingUp, Users, Wallet,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { btn } from '@/app/(app)/outreach/shared'
import { CollapsibleCard } from '@/components/CollapsibleCard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { funnelRate } from '@/lib/dealer-kpi/totals'
import { clientToCsv, type ClientCsvKpi } from '@/lib/dealer-kpi/overview'
import { formatDelta, formatValue, type KpiResult } from '@/lib/kpi-compute'
import { previousMonthKey, isMonthKey } from '@/lib/manual-kpis'
import { ENTRY_TYPES, SOURCES, TYPE_LABEL, type EntryType, type MonthTotals } from '@/lib/dealer-kpi/types'
import type { CampaignRow, SyncStatus } from '@/lib/dealer-kpi/sync'

type KpiRange = { from: string; to: string; days: number; previousFrom: string; previousTo: string; wholeMonths: string[] | null }
type Period = { kind: 'month'; month: string } | { kind: 'range'; from: string; to: string }
type KpiPayload = { month: string | null; range?: KpiRange | null; profile?: string; profileLabel?: string; groups: { label: string; ids: string[] }[]; kpis: KpiResult[]; alerts: string[]; partial: { days: number } | null; computedAt?: string; cached?: boolean; stale?: boolean }

type Payload = {
  clientName: string
  kpiProfile?: string | null
  config: { spreadsheetId: string; tab: string; status?: SyncStatus | null } | null
  serviceAccountEmail: string | null
  months: MonthTotals[]
  /** Dettaglio per campagna dei mesi importati da CSV. */
  campaigns?: Record<string, CampaignRow[]>
}

const STATUS_CLS: Record<string, string> = {
  ok: 'text-emerald-600 dark:text-emerald-400', avvisi: 'text-amber-600 dark:text-amber-400', errore: 'text-red-600 dark:text-red-400',
}
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const monthLabel = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
const pct = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('it-IT')}%`)
const int = (n: number) => n.toLocaleString('it-IT')
const timeLabel = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : '')
/** Il mese in corso (ora locale). Il giorno 1 non ha ancora un giorno chiuso: si parte dal mese prima. */
function defaultMonthKey(now = new Date()): string {
  if (now.getDate() === 1) return previousMonthKey(now)
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return isoDay(d) }
const dayLabel = (iso: string, withYear = true) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) })
const rangeLabel = (from: string, to: string) => (from === to ? dayLabel(to) : `${dayLabel(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dayLabel(to)}`)
const periodLabel = (p: Period) => (p.kind === 'month' ? monthLabel(p.month) : rangeLabel(p.from, p.to))
const periodQuery = (p: Period) => (p.kind === 'month' ? `month=${p.month}` : `from=${p.from}&to=${p.to}`)
const periodSlug = (p: Period) => (p.kind === 'month' ? p.month : `${p.from}_${p.to}`)
/** I mesi interi coperti da un intervallo (dal giorno 1 all'ultimo giorno di un mese), altrimenti null. */
function wholeMonthsOf(from: string, to: string): string[] | null {
  const lastDay = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()
  if (from.slice(8) !== '01' || Number(to.slice(8)) !== lastDay(to.slice(0, 7))) return null
  const out: string[] = []
  let [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))]
  while (true) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    out.push(key)
    if (key >= to.slice(0, 7)) break
    m++; if (m > 12) { m = 1; y++ }
  }
  return out
}
/** Somma dei totali dello Sheet di più mesi (per un intervallo di mesi interi). */
function sumMonths(list: MonthTotals[], label: string): MonthTotals | null {
  if (list.length === 0) return null
  const zero = () => Object.fromEntries(ENTRY_TYPES.map((t) => [t, 0])) as Record<EntryType, number>
  const maps = () => Object.fromEntries(ENTRY_TYPES.map((t) => [t, {}])) as Record<EntryType, Record<string, number>>
  const out: MonthTotals = { month: label, byType: zero(), byBrand: maps(), bySource: maps() }
  for (const m of list) for (const t of ENTRY_TYPES) {
    out.byType[t] += m.byType[t] ?? 0
    for (const [k, v] of Object.entries(m.byBrand?.[t] ?? {})) out.byBrand[t][k] = (out.byBrand[t][k] ?? 0) + v
    for (const [k, v] of Object.entries(m.bySource?.[t] ?? {})) out.bySource[t][k] = (out.bySource[t][k] ?? 0) + v
  }
  return out
}

/** Un'icona per KPI, così la griglia si legge a colpo d'occhio. */
const KPI_ICON: Record<string, LucideIcon> = {
  sessions: MousePointerClick, users: Users, ads_impressions: Eye, meta_reach: Megaphone, gbp_calls: Phone, gbp_directions: MapPin,
  leads_real: Inbox, cost_per_lead_total: Coins, appointments: CalendarCheck, quotes: FileText, sales: Car,
  meta_impressions: Eye, meta_spend: Wallet, cpl_meta_real: Coins, gads_impressions: Eye, gads_clicks: MousePointerClick,
  gads_conversions: Activity, gads_spend: Wallet, cpl_google: Coins,
}
/** Da dove arriva il numero: sotto il valore, in piccolo. */
const KPI_SOURCE: Record<string, string> = {
  sessions: 'Analytics', users: 'Analytics', ads_impressions: 'Meta + Google Ads', meta_reach: 'Meta Ads', gbp_calls: 'Google Maps', gbp_directions: 'Google Maps',
  leads_real: 'Sheet del cliente', cost_per_lead_total: 'Spesa ÷ lead Google + Meta', appointments: 'Sheet del cliente', quotes: 'Sheet del cliente', sales: 'Sheet del cliente',
  meta_impressions: 'Meta Ads', meta_spend: 'Meta Ads', cpl_meta_real: 'Meta Ads', gads_impressions: 'Google Ads', gads_clicks: 'Google Ads',
  gads_conversions: 'Google Ads', gads_spend: 'Google Ads', cpl_google: 'Google Ads',
}
/** La spiegazione dietro la (i) di ogni KPI: cos'è, da dove viene, come leggerlo. */
const KPI_HELP: Record<string, string> = {
  sessions: 'Le visite al sito nel mese (Google Analytics, «sessioni»). Una persona che torna due volte conta due sessioni.',
  users: 'Le persone diverse che hanno visitato il sito nel mese (Google Analytics, «utenti attivi»). Con più siti non si sommano.',
  ads_impressions: 'Quante volte gli annunci sono stati mostrati, sommando Meta Ads (Facebook e Instagram) e Google Ads. Non sono persone: la stessa persona può vederli più volte.',
  meta_reach: 'Le persone diverse raggiunte dagli annunci Meta (Facebook e Instagram). Solo Meta: Google Ads non dice quante persone ha raggiunto.',
  gbp_calls: 'Le telefonate fatte dal pulsante «Chiama» della scheda Google (Maps e ricerca). Somma di tutte le sedi collegate.',
  gbp_directions: 'Quante volte è stato chiesto il percorso verso la sede dalla scheda Google (Maps e ricerca). Somma di tutte le sedi collegate.',
  leads_real: 'I lead che il cliente ha dichiarato nello Sheet per il mese (righe di tipo «Lead»). Marca e provenienza sono più sotto.',
  cost_per_lead_total: 'Quanto è costato ogni lead delle campagne: spesa Meta Ads + Google Ads del mese, divisa per i lead con provenienza «Meta» e «Google» dello Sheet.',
  appointments: 'Gli appuntamenti dichiarati nello Sheet per il mese (righe di tipo «Appuntamento»).',
  quotes: 'I preventivi dichiarati nello Sheet per il mese (righe di tipo «Preventivo»).',
  sales: 'Le vendite dichiarate nello Sheet per il mese (righe di tipo «Vendita»).',
  meta_impressions: 'Quante volte gli annunci Meta (Facebook e Instagram) sono stati mostrati nel mese.',
  meta_spend: 'La spesa delle campagne Meta Ads nel mese, IVA esclusa.',
  cpl_meta_real: 'Spesa Meta Ads del mese divisa per i lead con provenienza «Meta» dello Sheet.',
  gads_impressions: 'Quante volte gli annunci Google Ads sono stati mostrati nel mese (ricerca, display, YouTube).',
  gads_clicks: 'I click sugli annunci Google Ads nel mese.',
  gads_conversions: 'Le conversioni registrate da Google Ads nel mese (telefonate, moduli, azioni impostate come conversione).',
  gads_spend: 'La spesa delle campagne Google Ads nel mese, IVA esclusa.',
  cpl_google: 'Spesa Google Ads del mese divisa per i lead con provenienza «Google» dello Sheet.',
}

function HelpTip({ text, label }: { text: string; label: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Cos'è «${label}»`} className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#B8B5AC] transition-colors hover:bg-[#ECE9E1] hover:text-[#0F0F0D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD21F]">
          <Info className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-72 p-3 text-xs leading-relaxed">
        <p className="mb-1 font-semibold text-[#0F0F0D]">{label}</p>
        <p className="text-[#5A5850]">{text}</p>
      </PopoverContent>
    </Popover>
  )
}

/** «sul passaggio prima»: la resa si legge rispetto a cosa. */
const OF_PREV: Record<EntryType, string> = { lead: 'sui lead', appuntamento: 'sugli appuntamenti', preventivo: 'sui preventivi', vendita: 'sulle vendite' }

/** Colori del funnel: lead → appuntamento → preventivo → vendita. */
const TYPE_TONE: Record<EntryType, { bar: string; dot: string; icon: LucideIcon }> = {
  lead: { bar: 'bg-sky-500', dot: 'bg-sky-500', icon: Inbox },
  appuntamento: { bar: 'bg-violet-500', dot: 'bg-violet-500', icon: CalendarCheck },
  preventivo: { bar: 'bg-amber-500', dot: 'bg-amber-500', icon: FileText },
  vendita: { bar: 'bg-emerald-500', dot: 'bg-emerald-500', icon: Car },
}

function DeltaBadge({ k, prevLabel }: { k: KpiResult; prevLabel: string }) {
  if (k.value === null) return <span className="text-[11px] text-[#5A5850]">{k.missing ?? 'Nessun dato'}</span>
  if (!k.vsPrev) return <span className="text-[11px] text-[#5A5850]">nessun confronto</span>
  const d = k.vsPrev
  const cls = d.tone === 'good' ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400' : d.tone === 'bad' ? 'bg-red-500/12 text-red-700 dark:text-red-400' : 'bg-[#ECE9E1] text-[#5A5850]'
  const Icon = d.value > 0 ? TrendingUp : d.value < 0 ? TrendingDown : null
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`} title={`Rispetto al ${prevLabel}`}>
        {Icon && <Icon className="h-3 w-3" />}{formatDelta(d, k.unit)}
      </span>
      <span className="text-[11px] text-[#5A5850]">vs {prevLabel}{d.small ? ' · pochi dati' : ''}</span>
    </span>
  )
}

function KpiCard({ k, featured, prevLabel }: { k: KpiResult; featured?: boolean; prevLabel: string }) {
  const Icon = KPI_ICON[k.id] ?? Activity
  return (
    <div className={`group relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-[#DEDAD0] bg-white p-4  ${featured ? 'ring-2 ring-[#FFD21F]' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-start gap-1 text-xs font-medium leading-tight text-[#5A5850]"><span>{k.label}</span>{KPI_HELP[k.id] && <HelpTip text={KPI_HELP[k.id]} label={k.label} />}</p>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3F1EA] text-[#5A5850]"><Icon className="h-3.5 w-3.5" /></span>
      </div>
      <p className={`font-bold tabular-nums tracking-tight text-[#0F0F0D] ${featured ? 'text-3xl' : 'text-2xl'}`}>{k.value === null ? '—' : formatValue(k.value, k.unit)}</p>
      <DeltaBadge k={k} prevLabel={prevLabel} />
      <p className="text-[11px] text-[#77746B]">
        {KPI_SOURCE[k.id] ?? ''}{k.kind === 'proxy' ? ` · stima (${k.proxyOf})` : ''}
      </p>
    </div>
  )
}

/**
 * Il percorso del mese: lead → appuntamenti → preventivi → vendite, con la resa di ogni passaggio.
 * Un passaggio intermedio a zero (appuntamenti o preventivi) di solito non è compilato (il CSV del gestionale non ha gli
 * appuntamenti): non si mostra e il passaggio dopo si confronta con quello prima.
 */
function FunnelStrip({ totals }: { totals: MonthTotals }) {
  const shown = ENTRY_TYPES.filter((t) => t === 'lead' || t === 'vendita' || totals.byType[t] > 0)
  const steps = shown.map((t, i) => ({
    type: t, value: totals.byType[t], prev: i === 0 ? null : shown[i - 1],
    rate: i === 0 ? null : funnelRate(totals.byType[t], totals.byType[shown[i - 1]]),
  }))
  const fromLead = funnelRate(totals.byType.vendita, totals.byType.lead)
  const cols = { 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' }[steps.length] ?? 'md:grid-cols-4'
  return (
    <div className="overflow-hidden rounded-2xl border border-[#DEDAD0] bg-white">
      <div className={`grid grid-cols-2 divide-y divide-[#ECE9E1] md:divide-x md:divide-y-0 ${cols}`}>
        {steps.map((s) => {
          const { icon: Icon, dot } = TYPE_TONE[s.type]
          return (
            <div key={s.type} className="relative flex flex-col gap-1 px-5 py-4">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-[#5A5850]">
                <span className={`h-2 w-2 rounded-full ${dot}`} /> {TYPE_LABEL[s.type]}
              </p>
              <div className="flex items-baseline gap-2">
                <span className="text-[32px] font-semibold tabular-nums tracking-[-0.8px] text-[#0F0F0D]">{int(s.value)}</span>
                {s.rate !== null && <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-[#5A5850]"><ArrowRight className="h-3 w-3" />{pct(s.rate)}</span>}
              </div>
              <p className="text-[12px] text-[#77746B]">{s.prev === null ? 'nel mese' : OF_PREV[s.prev]}</p>
              <Icon className="absolute right-4 top-4 h-4 w-4 text-[#B8B5AC]" />
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECE9E1] bg-[#FAF9F5] px-5 py-2.5 text-[13px] text-[#5A5850]">
        <span>Vendite su lead: <b className="text-[#0F0F0D]">{pct(fromLead)}</b></span>
        {totals.byType.appuntamento > 0
          ? <span>Appuntamenti su lead: <b className="text-[#0F0F0D]">{pct(funnelRate(totals.byType.appuntamento, totals.byType.lead))}</b></span>
          : totals.byType.preventivo > 0 ? <span>Preventivi su lead: <b className="text-[#0F0F0D]">{pct(funnelRate(totals.byType.preventivo, totals.byType.lead))}</b> · appuntamenti non indicati</span> : null}
      </div>
    </div>
  )
}

/** Marca o provenienza: una riga per voce, barra proporzionale ai lead e i quattro numeri a destra. */
function BreakdownCard({ title, icon: Icon, rows, totals }: { title: string; icon: LucideIcon; rows: { key: string; byType: Record<EntryType, number> }[]; totals: MonthTotals }) {
  const max = Math.max(1, ...rows.map((r) => r.byType.lead))
  return (
    <div className="rounded-2xl border border-[#DEDAD0] bg-white">
      <div className="flex items-center gap-3 border-b border-[#DEDAD0] p-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3F1EA] text-[#5A5850]"><Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{title}</p>
          <p className="text-xs text-[#5A5850]">{rows.length} {rows.length === 1 ? 'voce' : 'voci'} · barra = quota di lead</p>
        </div>
        <div className="hidden gap-3 text-[11px] text-[#5A5850] sm:flex">
          {ENTRY_TYPES.map((t) => <span key={t} className="flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${TYPE_TONE[t].dot}`} />{TYPE_LABEL[t]}</span>)}
        </div>
      </div>
      <ul className="divide-y divide-[#ECE9E1]">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_repeat(4,3.25rem)]">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{r.key}</p>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#ECE9E1]">
                <div className={`h-full rounded-full ${TYPE_TONE.lead.bar}`} style={{ width: `${Math.round((r.byType.lead / max) * 100)}%` }} />
              </div>
            </div>
            <div className="col-span-1 flex gap-3 text-right text-sm tabular-nums sm:contents">
              {ENTRY_TYPES.map((t) => (
                <span key={t} className={`sm:text-right ${r.byType[t] ? 'font-semibold text-[#0F0F0D]' : 'text-[#B8B5AC]'}`} title={TYPE_LABEL[t]}>
                  {r.byType[t] ? int(r.byType[t]) : '—'}
                </span>
              ))}
            </div>
          </li>
        ))}
        <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 rounded-b-2xl bg-[#F3F1EA] px-4 py-2.5 text-xs font-semibold sm:grid-cols-[minmax(0,1fr)_repeat(4,3.25rem)]">
          <span>Totale</span>
          <div className="flex gap-3 text-right tabular-nums sm:contents">
            {ENTRY_TYPES.map((t) => <span key={t} className="sm:text-right">{int(totals.byType[t])}</span>)}
          </div>
        </li>
      </ul>
    </div>
  )
}

export default function DealerKpiPage() {
  const { id } = useParams() as { id: string }
  const { currentUser } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const isAdmin = currentUser?.role === 'Amministratore'
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [url, setUrl] = useState('')
  const [tab, setTab] = useState('Dati')
  const [busy, setBusy] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>(() => ({ kind: 'month', month: defaultMonthKey() }))
  const [draft, setDraft] = useState<{ from: string; to: string }>(() => { const d = new Date(); d.setDate(d.getDate() - 7); return { from: isoDay(d), to: yesterdayKey() } })
  const setKpiMonth = (m: string) => setPeriod({ kind: 'month', month: m })
  const [kpiData, setKpiData] = useState<KpiPayload | null>(null)
  const [kpiLoading, setKpiLoading] = useState(false)
  const [kpiError, setKpiError] = useState<string | null>(null)
  const [noProfile, setNoProfile] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/clients/${id}/dealer-kpi`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setData(json)
      if (json.config) setTab(json.config.tab)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore di caricamento')
    } finally { setLoading(false) }
  }, [authFetch, id])
  useEffect(() => { load() }, [load])

  // I KPI si leggono subito, in parallelo con lo Sheet: il mese di partenza è quello in corso e non dipende dai dati.
  // Se il server restituisce una copia scaduta (stale) la si mostra subito e si rilegge in sottofondo, senza nascondere i numeri.
  const [kpiRefreshing, setKpiRefreshing] = useState(false)
  const kpiReq = useRef(0)
  const loadKpis = useCallback(async (p: Period, fresh = false, background = false) => {
    if (p.kind === 'month' && !isMonthKey(p.month)) return
    const req = ++kpiReq.current
    if (background) setKpiRefreshing(true)
    else { setKpiLoading(true); setKpiError(null); setNoProfile(false) }
    try {
      const res = await authFetch(`/api/clients/${id}/dealer-kpi/kpis?${periodQuery(p)}${fresh ? '&fresh=1' : ''}`)
      const json = await res.json()
      if (req !== kpiReq.current) return
      if (!res.ok) { if (background) return; setNoProfile(!!json?.noProfile); throw new Error(json?.error || `Il server ha risposto ${res.status}.`) }
      setKpiData(json)
      if (json?.stale && !fresh) setTimeout(() => { if (req === kpiReq.current) loadKpis(p, true, true) }, 0)
    } catch (e) {
      if (req !== kpiReq.current || background) return
      setKpiData(null); setKpiError(e instanceof Error ? e.message : 'Errore')
    } finally {
      if (req === kpiReq.current) { if (background) setKpiRefreshing(false); else setKpiLoading(false) }
    }
  }, [authFetch, id])
  useEffect(() => { loadKpis(period) }, [period, loadKpis])

  const save = async () => {
    setBusy('save')
    try {
      const res = await authFetch(`/api/clients/${id}/dealer-kpi`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sheetUrl: url, tab }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      toast.success(json.removed ? 'Sheet scollegato.' : 'Sheet collegato. Ora premi «Sincronizza ora».')
      setUrl('')
      await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }
  const sync = async () => {
    setBusy('sync')
    try {
      const res = await authFetch(`/api/clients/${id}/dealer-kpi/sync`, { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const s = json.status as SyncStatus
      if (s.lastStatus === 'errore') toast.error(s.lastMessage); else toast.success(s.lastMessage)
      await load()
      loadKpis(period, true)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }

  // CSV «provenienza lead» del gestionale: i mesi del file diventano i dati del concessionario (lib/dealer-kpi/import-csv.ts)
  const importCsv = async (file: File) => {
    setBusy('import')
    try {
      const csv = await file.text()
      const res = await authFetch(`/api/clients/${id}/dealer-kpi/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv, fileName: file.name }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const ms = json.months as { month: string; lead: number; preventivo: number; vendita: number }[]
      toast.success(`Importato ${ms.map((m) => `${monthLabel(m.month)}: ${m.lead} lead, ${m.preventivo} preventivi, ${m.vendita} contratti`).join(' · ')}`)
      for (const w of (json.warnings as string[] ?? []).slice(0, 3)) toast.warning(w)
      await load()
      if (ms[0]) setKpiMonth(ms[ms.length - 1].month)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }

  // Un file con le colonne dello Sheet (Excel o CSV): letto qui, controllato e salvato come i mesi dello Sheet
  const importFile = async (file: File) => {
    setBusy('file')
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
      const wanted = (data?.config?.tab ?? tab ?? 'Dati').trim().toLowerCase()
      const name = wb.SheetNames.find((n) => n.trim().toLowerCase() === wanted) ?? wb.SheetNames[0]
      if (!name) throw new Error('Il file non ha fogli.')
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], { header: 1, raw: false, defval: '', blankrows: false })
        .map((r) => r.slice(0, 10).map((c) => String(c ?? '')))
      const res = await authFetch(`/api/clients/${id}/dealer-kpi/import-file`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows, fileName: file.name }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const ms = json.months as { month: string; lead: number; appuntamento: number; preventivo: number; vendita: number }[]
      toast.success(`Caricato ${ms.map((m) => `${monthLabel(m.month)}: ${m.lead} lead, ${m.appuntamento} appuntamenti, ${m.preventivo} preventivi, ${m.vendita} vendite`).join(' · ')}`)
      for (const w of (json.warnings as string[] ?? []).slice(0, 3)) toast.warning(w)
      await load()
      if (ms[0]) setKpiMonth(ms[ms.length - 1].month)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }

  if (loading) return <div className="flex items-center gap-2 p-6 text-sm text-[#5A5850]"><Loader2 className="h-4 w-4 animate-spin" /> Carico il report…</div>
  if (!data) return <p className="p-6 text-sm text-[#5A5850]">Non riesco a caricare i dati del cliente.</p>
  const st = data.config?.status ?? null
  // Lo Sheet dei lead, marca e provenienza è dei concessionari (e di chi ne ha già collegato uno): gli altri vedono solo i KPI
  const isDealer = data.kpiProfile === 'auto' || !!data.config || data.months.length > 0
  const months = [...data.months].reverse()
  // Marca e provenienza del mese scelto: righe = marche (o provenienze) presenti, colonne = lead, appuntamenti, preventivi, vendite
  const rangeMonths = period.kind === 'range' ? wholeMonthsOf(period.from, period.to) : null
  const selected: MonthTotals | null = period.kind === 'month'
    ? data.months.find((m) => m.month === period.month) ?? null
    : rangeMonths ? sumMonths(data.months.filter((m) => rangeMonths.includes(m.month)), rangeLabel(period.from, period.to)) : null
  const label = periodLabel(period)
  const prevLabel = period.kind === 'month' ? 'mese prima' : `periodo prima (${kpiData?.range ? rangeLabel(kpiData.range.previousFrom, kpiData.range.previousTo) : 'stessa durata'})`
  const sheetNote = period.kind === 'range' && !rangeMonths
    ? 'Lo Sheet del cliente è per mese: scegli mesi interi (dal giorno 1 all\'ultimo) per vedere lead, appuntamenti, preventivi e vendite.'
    : 'Nessuna riga nello Sheet per questo periodo: quando il cliente lo compila (e dopo la sincronizzazione notturna o «Sincronizza ora») qui compaiono lead, appuntamenti, preventivi e vendite.'
  const applyRange = () => {
    if (!draft.from || !draft.to) return
    const to = draft.to > yesterdayKey() ? yesterdayKey() : draft.to
    const from = draft.from > to ? to : draft.from
    setDraft({ from, to })
    setPeriod({ kind: 'range', from, to })
  }
  const breakdownRows = (maps: Record<EntryType, Record<string, number>> | undefined) => {
    const keys = new Set<string>()
    for (const t of ENTRY_TYPES) for (const k of Object.keys(maps?.[t] ?? {})) keys.add(k)
    return Array.from(keys)
      .map((key) => ({ key, byType: Object.fromEntries(ENTRY_TYPES.map((t) => [t, maps?.[t]?.[key] ?? 0])) as Record<EntryType, number> }))
      .sort((a, b) => b.byType.lead - a.byType.lead || a.key.localeCompare(b.key, 'it'))
  }

  const downloadCsv = () => {
    const kpis: ClientCsvKpi[] = []
    if (kpiData && (period.kind === 'month' ? kpiData.month === period.month : kpiData.range?.from === period.from && kpiData.range?.to === period.to)) {
      for (const g of kpiData.groups) {
        for (const kid of g.ids) {
          const k = kpiData.kpis.find((x) => x.id === kid)
          if (!k) continue
          kpis.push({
            group: g.label, label: k.label, value: k.value, unit: k.unit,
            delta: k.value !== null && k.vsPrev ? formatDelta(k.vsPrev, k.unit) : null,
            note: k.value === null ? (k.missing ?? 'Nessun dato') : k.kind === 'proxy' ? `stima (${k.proxyOf})` : null,
          })
        }
      }
    }
    const months = period.kind === 'range' && selected ? [...data.months, selected] : data.months
    const csv = clientToCsv({ name: data.clientName, months, month: period.kind === 'month' ? period.month : selected?.month ?? null, kpis })
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    const slug = data.clientName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente'
    a.href = url; a.download = `kpi-${slug}-${periodSlug(period)}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const sheetSummary = data.config
    ? <span className={`text-xs font-medium ${st ? STATUS_CLS[st.lastStatus] : 'text-[#5A5850]'}`}>{st ? (st.lastStatus === 'ok' ? 'Sincronizzato' : st.lastStatus === 'avvisi' ? 'Con avvisi' : 'Errore') : 'Da sincronizzare'}</span>
    : <span className="text-xs font-medium text-[#5A5850]">Non collegato</span>

  return (
    <div className="flex flex-col gap-6">
      {/* Testata: titolo, mese e azioni */}
      <header className="overflow-hidden rounded-2xl border border-[#DEDAD0] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[13px] text-[#77746B]"><BarChart3 className="h-3.5 w-3.5" /> {isDealer ? 'KPI del concessionario' : 'KPI del cliente'}</p>
            <h1 className="mt-1 truncate text-[30px] font-semibold leading-[1.15] tracking-[-0.8px] text-[#0F0F0D]">{data.clientName}</h1>
            <p className="mt-1.5 max-w-3xl text-sm text-[#5A5850]">
              {isDealer
                ? 'Sito, campagne, Google Maps, lead e vendite per marca e provenienza, costo per lead: tutto in una pagina, per mese o per un intervallo di giorni, confrontato con il periodo prima. Il CSV scarica lo stesso report.'
                : `I KPI di un cliente «${kpiData?.profileLabel ?? 'del suo profilo'}»: sito, campagne e canali collegati, con il confronto sul mese prima e sull'anno scorso.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-8 items-center rounded-full border border-[#DEDAD0] bg-white p-0.5 text-xs font-medium" role="tablist" aria-label="Tipo di periodo">
              <button type="button" role="tab" aria-selected={period.kind === 'month'} onClick={() => period.kind !== 'month' && setPeriod({ kind: 'month', month: defaultMonthKey() })} className={`h-full rounded-full px-3 transition-colors ${period.kind === 'month' ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]'}`}>Mese</button>
              <button type="button" role="tab" aria-selected={period.kind === 'range'} onClick={() => period.kind !== 'range' && applyRange()} className={`h-full rounded-full px-3 transition-colors ${period.kind === 'range' ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]'}`}>Giorni</button>
            </div>
            {period.kind === 'month' ? (
              <label className="inline-flex h-8 items-center gap-2 rounded-full border border-[#DEDAD0] bg-white px-3 text-sm">
                <CalendarDays className="h-4 w-4 text-[#5A5850]" />
                <input type="month" value={period.month} onChange={(e) => e.target.value && setKpiMonth(e.target.value)} className="bg-transparent text-sm font-medium text-[#0F0F0D] outline-none" aria-label="Mese del report" />
              </label>
            ) : (
              <form className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-2 text-sm" onSubmit={(e) => { e.preventDefault(); applyRange() }}>
                <CalendarDays className="h-4 w-4 text-[#5A5850]" />
                <input type="date" value={draft.from} max={yesterdayKey()} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className="bg-transparent text-sm font-medium text-[#0F0F0D] outline-none" aria-label="Dal giorno" />
                <span className="text-[#5A5850]">→</span>
                <input type="date" value={draft.to} max={yesterdayKey()} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className="bg-transparent text-sm font-medium text-[#0F0F0D] outline-none" aria-label="Al giorno" />
                <button type="submit" className="ml-1 h-7 rounded-md bg-[#0F0F0D] px-2 text-xs font-semibold text-white hover:bg-[#2A2A26]" disabled={!draft.from || !draft.to || (draft.from === (period as { from?: string }).from && draft.to === (period as { to?: string }).to)}>Applica</button>
              </form>
            )}
            <button type="button" onClick={() => loadKpis(period, true)} disabled={kpiLoading} className={btn} title={kpiData?.computedAt ? `Dati letti alle ${timeLabel(kpiData.computedAt)}: rileggi le piattaforme adesso` : 'Rileggi le piattaforme adesso'}>
              <RefreshCw className={`h-4 w-4 ${kpiLoading || kpiRefreshing ? 'animate-spin' : ''}`} /> {kpiRefreshing ? 'Aggiorno…' : 'Aggiorna'}
            </button>
            {isDealer && (
              <label className={`${btn} cursor-pointer`} title="Carica il CSV «provenienza lead» del gestionale del concessionario: lead, preventivi e contratti per fonte e campagna">
                {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Importa CSV
                <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy !== null}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importCsv(f) }} />
              </label>
            )}
            {isDealer && (
              <button onClick={downloadCsv} disabled={data.months.length === 0 && !kpiData}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FFD21F] px-3.5 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F2C500] disabled:cursor-not-allowed disabled:opacity-50"
                title="Report KPI del mese scelto, marca e provenienza del mese e totali di tutti i mesi dello Sheet">
                <Download className="h-4 w-4" /> Scarica CSV
              </button>
            )}
          </div>
        </div>
        {kpiData?.partial && !kpiLoading && (
          <div className="flex items-center gap-2 border-t border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-700 dark:text-amber-400 sm:px-6">
            <AlertTriangle className="h-3.5 w-3.5" /> Mese in corso: i numeri sono dei primi {kpiData.partial.days} giorni.
          </div>
        )}
      </header>

      {/* Sheet da correggere: sempre in vista */}
      {isDealer && st && st.issuesTotal > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Da correggere nello Sheet ({st.issuesTotal})</h2>
          <ul className="mt-1.5 space-y-0.5 text-sm">
            {st.issues.map((i, k) => <li key={k}><span className={i.level === 'errore' ? 'font-medium text-red-600 dark:text-red-400' : 'font-medium text-amber-600 dark:text-amber-400'}>Riga {i.row}</span> · {i.message}</li>)}
          </ul>
          {st.issuesTotal > st.issues.length && <p className="mt-1 text-xs text-[#5A5850]">… e altri {st.issuesTotal - st.issues.length}.</p>}
        </section>
      )}

      {/* Il percorso del mese */}
      {isDealer && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold">Il percorso di <span className="capitalize">{label}</span></h2>
            <p className="text-xs text-[#5A5850]">{period.kind === 'month' && data.campaigns?.[period.month] ? 'dal CSV del gestionale' : 'dallo Sheet del cliente'}</p>
          </div>
          {selected ? <FunnelStrip totals={selected} /> : (
            <p className="rounded-2xl border border-dashed border-[#DEDAD0] p-4 text-sm text-[#5A5850]">
              {sheetNote}
            </p>
          )}
        </section>
      )}

      {/* KPI dalle piattaforme */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">KPI di <span className="capitalize">{label}</span>{kpiData?.range && !kpiLoading ? <span className="ml-2 text-xs font-normal text-[#5A5850]">{kpiData.range.days} {kpiData.range.days === 1 ? 'giorno' : 'giorni'}</span> : null}</h2>
          <p className="text-xs text-[#5A5850]">dalle piattaforme collegate in Setup API{kpiData?.computedAt && !kpiLoading ? ` · letti alle ${timeLabel(kpiData.computedAt)}${kpiRefreshing ? ' · sto rileggendo le piattaforme' : ''}` : ''}</p>
        </div>
        {kpiLoading && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-[118px] animate-pulse rounded-2xl border border-[#DEDAD0] bg-[#F3F1EA]" />)}
            <p className="col-span-full flex items-center gap-2 text-xs text-[#5A5850]"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Leggo le piattaforme collegate: può richiedere qualche secondo…</p>
          </div>
        )}
        {kpiError && noProfile && (
          <p className="rounded-2xl border border-dashed border-[#DEDAD0] p-4 text-sm text-[#5A5850]">
            {kpiError} <Link href="/admin/report-mensile" className="underline">Apri Mail mensile KPI</Link>.
          </p>
        )}
        {kpiError && !noProfile && <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-400">{kpiError}</p>}
        {kpiData && !kpiLoading && (
          <div className="space-y-5">
            {kpiData.groups.map((g, gi) => {
              const items = g.ids.map((kid) => kpiData.kpis.find((x) => x.id === kid)).filter((k): k is KpiResult => !!k)
              if (items.length === 0) return null
              const primary = gi === 0
              return (
                <div key={g.label} className="space-y-2">
                  {!primary && <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#5A5850]"><span className="h-px w-4 bg-[#DEDAD0]" />{g.label}</h3>}
                  <div className={`grid grid-cols-2 gap-3 ${primary ? 'md:grid-cols-3 xl:grid-cols-4' : 'md:grid-cols-4 xl:grid-cols-5'}`}>
                    {items.map((k) => <KpiCard key={k.id} k={k} prevLabel={prevLabel} featured={primary && (k.id === 'leads_real' || k.id === 'cost_per_lead_total' || k.id === 'sales')} />)}
                  </div>
                </div>
              )
            })}
            <p className="text-[11px] leading-relaxed text-[#5A5850]">
              {isDealer ? 'Il costo per lead (Google + Meta) è la spesa dei due canali divisa per i lead di quei due canali dichiarati nello Sheet. Le impression del report sommano Meta Ads e Google Ads; la copertura è solo Meta (Google Ads non dà le persone raggiunte). ' : 'Impression e copertura sono di Meta Ads. '}
              Sessioni e utenti sono quelli di Analytics («utenti attivi»). Con più siti gli utenti non si sommano: la stessa persona conterebbe due volte.
            </p>
          </div>
        )}
      </section>

      {isDealer && (
        <>
          {/* Marca e provenienza */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Marca e provenienza</h2>
              <p className="text-xs text-[#5A5850]">chi compra cosa, e da dove arriva</p>
            </div>
            {!selected ? (
              <p className="rounded-2xl border border-dashed border-[#DEDAD0] p-4 text-sm text-[#5A5850]">{sheetNote}</p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                <BreakdownCard title="Per marca" icon={Car} rows={breakdownRows(selected.byBrand)} totals={selected} />
                <BreakdownCard title="Per provenienza" icon={Megaphone} rows={breakdownRows(selected.bySource)} totals={selected} />
              </div>
            )}
          </section>

          {/* Per campagna: solo per i mesi importati dal CSV del gestionale */}
          {period.kind === 'month' && (data.campaigns?.[period.month]?.length ?? 0) > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold">Per campagna</h2>
                <p className="text-xs text-[#5A5850]">dal CSV del gestionale</p>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[#DEDAD0] bg-white">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#DEDAD0] bg-[#FAF9F5] text-left text-[12px] text-[#5A5850]">
                      <th className="px-4 py-2.5 font-semibold">Campagna</th>
                      <th className="px-3 py-2.5 font-semibold">Fonte</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Lead</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Preventivi</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Contratti</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Contratti / lead</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns![period.month].map((c, k) => (
                      <tr key={k} className="border-b border-[#ECE9E1] last:border-0">
                        <td className="px-4 py-2 font-medium">{c.campaign || 'Senza campagna'}</td>
                        <td className="px-3 py-2 text-[#5A5850]">{c.sourceLabel}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{int(c.lead)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{int(c.preventivo)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{int(c.vendita)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-[#5A5850]">{pct(funnelRate(c.vendita, c.lead))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Storico */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Mese per mese</h2>
              <p className="text-xs text-[#5A5850]">tutti i mesi compilati nello Sheet</p>
            </div>
            {months.length === 0 ? <p className="rounded-2xl border border-dashed border-[#DEDAD0] p-4 text-sm text-[#5A5850]">Nessun dato: collega lo Sheet e sincronizza. Un mese non compilato non compare (non è zero).</p> : (
              <div className="overflow-x-auto rounded-2xl border border-[#DEDAD0] bg-white">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#DEDAD0] bg-[#FAF9F5] text-left text-[12px] text-[#5A5850]">
                      <th className="px-4 py-2.5 font-semibold">Mese</th>
                      {ENTRY_TYPES.map((t) => <th key={t} className="px-3 py-2.5 text-right font-semibold"><span className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${TYPE_TONE[t].dot}`} />{TYPE_LABEL[t]}</span></th>)}
                      <th className="px-3 py-2.5 text-right font-semibold">App. / lead</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Vendite / lead</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m) => {
                      const active = period.kind === 'month' ? m.month === period.month : !!rangeMonths?.includes(m.month)
                      return (
                        <tr key={m.month} onClick={() => setKpiMonth(m.month)} className={`cursor-pointer border-b border-[#ECE9E1] transition-colors last:border-0 hover:bg-[#FAF9F5] ${active ? 'bg-[#FFF6D1]' : ''}`} title="Mostra questo mese">
                          <td className="px-4 py-2.5 font-medium capitalize">{active && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[#FFD21F] align-middle" />}{monthLabel(m.month)}</td>
                          {ENTRY_TYPES.map((t) => <td key={t} className="px-3 py-2.5 text-right tabular-nums">{int(m.byType[t])}</td>)}
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#5A5850]">{m.byType.appuntamento > 0 ? pct(funnelRate(m.byType.appuntamento, m.byType.lead)) : '—'}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums"><span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{pct(funnelRate(m.byType.vendita, m.byType.lead))}</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Collegamento e istruzioni: in fondo, chiusi */}
          <CollapsibleCard
            icon={SheetIcon}
            title="Sheet del cliente"
            description={data.config ? `Scheda «${data.config.tab}»${st ? ` · ultima lettura ${fmt(st.lastSyncAt)}` : ''}` : 'Il foglio Google con lead, appuntamenti, preventivi e vendite'}
            summary={sheetSummary}
            actions={data.config && isAdmin ? (
              <button className={btn} disabled={busy !== null} onClick={sync}>{busy === 'sync' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sincronizza ora</button>
            ) : undefined}
          >
            <div className="space-y-4 text-sm">
              {data.config ? (
                <div className="space-y-1">
                  <p><a className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline" href={`https://docs.google.com/spreadsheets/d/${data.config.spreadsheetId}`} target="_blank" rel="noopener noreferrer">Apri lo Sheet <ExternalLink className="h-3.5 w-3.5" /></a></p>
                  {st ? <p className="text-[#5A5850]">Ultima sincronizzazione ({fmt(st.lastSyncAt)}): <span className={STATUS_CLS[st.lastStatus]}>{st.lastMessage}</span></p> : <p className="text-[#5A5850]">Non ancora sincronizzato.</p>}
                </div>
              ) : <p className="text-[#5A5850]">Nessuno Sheet collegato.</p>}
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[#DEDAD0] p-3">
                  <label className={`${btn} cursor-pointer`}>
                    {busy === 'file' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Carica un file
                    <input type="file" accept=".xlsx,.xls,.ods,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" className="sr-only" disabled={busy !== null}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f) }} />
                  </label>
                  <p className="min-w-[240px] flex-1 text-xs text-[#5A5850]">Excel o CSV con le stesse colonne dello Sheet (sotto). Si legge il foglio «{data.config?.tab ?? tab}», altrimenti il primo. I mesi del file sostituiscono quelli già caricati e lo Sheet non li sovrascrive.</p>
                </div>
              )}

              {isAdmin && (
                <div className="space-y-2 rounded-xl border border-[#DEDAD0] bg-[#FAF9F5] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input className="h-8 min-w-[260px] flex-1 rounded-lg border border-[#DEDAD0] bg-white px-2 text-sm" placeholder="Incolla il collegamento dello Sheet (https://docs.google.com/spreadsheets/d/…)" value={url} onChange={(e) => setUrl(e.target.value)} />
                    <input className="h-8 w-32 rounded-lg border border-[#DEDAD0] bg-white px-2 text-sm" value={tab} onChange={(e) => setTab(e.target.value)} aria-label="Nome della scheda" />
                    <button className={btn} disabled={busy !== null} onClick={save}>{busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />} {url.trim() ? 'Collega' : data.config ? 'Scollega' : 'Collega'}</button>
                  </div>
                  <p className="text-xs text-[#5A5850]">
                    Condividi lo Sheet, <b>in sola lettura</b>, con <code className="rounded bg-[#ECE9E1] px-1">{data.serviceAccountEmail ?? 'l\'account di servizio Google (non configurato)'}</code>. Per scollegare lascia vuoto il campo e premi «Scollega». Lo Sheet si rilegge da solo ogni notte.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[#5A5850]"><Table2 className="h-3.5 w-3.5" /> Come preparare lo Sheet</h3>
                <p className="text-[#5A5850]">Scheda «{data.config?.tab ?? 'Dati'}», prima riga con queste colonne, una riga per ogni combinazione mese · tipo · marca · provenienza:</p>
                <ul className="grid gap-1 text-[#5A5850] sm:grid-cols-2">
                  <li><b className="text-[#0F0F0D]">Mese</b>: per esempio 2026-11 oppure 11/2026</li>
                  <li><b className="text-[#0F0F0D]">Tipo</b>: {ENTRY_TYPES.map((t) => TYPE_LABEL[t]).join(', ')} (tendina)</li>
                  <li><b className="text-[#0F0F0D]">Marca</b>: la marca del veicolo</li>
                  <li><b className="text-[#0F0F0D]">Provenienza</b>: {SOURCES.join(', ')} (tendina)</li>
                  <li><b className="text-[#0F0F0D]">Quantità</b>: numero intero</li>
                </ul>
              </div>
            </div>
          </CollapsibleCard>
        </>
      )}
    </div>
  )
}
