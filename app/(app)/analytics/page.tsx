"use client"

import React, { useState, useMemo, useEffect } from 'react'
import { SortButton, ariaSort, useTableSort } from '@/components/table-sort'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { RefreshCw } from 'lucide-react'
import { PaperPage, PaperHeader, PaperSection, StatTile, StatRow, PaperEmpty, paperBtn, paperTable } from '@/components/paper'
import { Segmented } from '@/components/filter-bar'
import { cn } from '@/lib/utils'
import {
  computeHourlyProductivity,
  findPeakHours,
  buildHeatmapData,
  calculateClientProfit,
  calculateProjectROI,
  forecastMonthlyBudget,
  type TimeEntry,
  type DayActivity,
  type ClientRevenueInput,
  type ProjectROIInput,
} from '@/lib/analytics-engine'
import { getTasks, getClients, getProjects } from '@/lib/actions'
import type { Task, User, Client, Project } from '@/lib/data'
import { rateOf } from '@/lib/cost-model'
import { useLayoutData } from '@/app/(app)/layout-context'
import { ReportSectionNav } from '@/components/report-section-nav'

// ─── Period options ────────────────────────────────────────────────────────────
type Period = '7d' | '30d' | '90d'
const PERIOD_OPTIONS: { value: Period; label: string; days: number }[] = [
  { value: '7d', label: 'Ultima settimana', days: 7 },
  { value: '30d', label: 'Ultimo mese', days: 30 },
  { value: '90d', label: 'Ultimo trimestre', days: 90 },
]

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Skeleton({ height = 120 }: { height?: number }) {
  return <div className="animate-pulse rounded-[10px] bg-[#ECE9E1]" style={{ height }} />
}

// ─── Heatmap ─────────────────────────────────────────────────────────────────
const HEATMAP_COLORS = ['#ECE9E1', '#FFF0B3', '#FFE066', '#FFD21F', '#8A6A00']

function ActivityHeatmap({ data }: { data: ReturnType<typeof buildHeatmapData> }) {
  return (
    <div>
      <div className="flex flex-wrap gap-[3px]">
        {data.map((d) => (
          <div key={d.date} title={`${d.date}: ${Math.round(d.minutes / 60 * 10) / 10}h`} className="h-3 w-3 rounded-[2px]" style={{ background: HEATMAP_COLORS[d.level] }} />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[12px] text-[#77746B]">
        <span>Meno</span>
        {HEATMAP_COLORS.map((c) => <div key={c} className="h-3 w-3 rounded-[2px]" style={{ background: c }} />)}
        <span>Più</span>
      </div>
    </div>
  )
}

// ─── Data aggregation helpers ─────────────────────────────────────────────────

/**
 * Convert tasks to TimeEntry array for the hourly productivity chart.
 * Tasks store `timeSpent` in SECONDS (come il timer e lib/cost-model), without a per-hour breakdown.
 * We approximate: distribute timeSpent minutes at the hour of `updatedAt`.
 */
function tasksToTimeEntries(tasks: Task[], cutoffDate: Date): TimeEntry[] {
  const entries: TimeEntry[] = []
  for (const task of tasks) {
    if (!task.timeSpent || task.timeSpent <= 0) continue
    // Use updatedAt if available; fallback to createdAt
    const rawDate = task.updatedAt ?? task.createdAt
    if (!rawDate) continue
    const d = new Date(rawDate)
    if (d < cutoffDate) continue
    entries.push({
      userId: task.assignedUserId ?? 'unknown',
      date: d.toISOString().slice(0, 10),
      hour: d.getHours(),
      minutes: Math.min(task.timeSpent / 60, 480), // secondi → minuti, massimo 8h per non falsare
    })
  }
  return entries
}

/**
 * Build DayActivity from tasks (summing timeSpent per day).
 */
function tasksToDayActivities(tasks: Task[], days: number): DayActivity[] {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)

  const map = new Map<string, { totalMinutes: number; taskCount: number }>()

  for (const task of tasks) {
    const rawDate = task.updatedAt ?? task.createdAt
    if (!rawDate) continue
    const d = new Date(rawDate)
    if (d < cutoff) continue
    const dateStr = d.toISOString().slice(0, 10)
    const prev = map.get(dateStr) ?? { totalMinutes: 0, taskCount: 0 }
    map.set(dateStr, {
      totalMinutes: prev.totalMinutes + (task.timeSpent ?? 0) / 60, // secondi → minuti
      taskCount: prev.taskCount + 1,
    })
  }

  return Array.from(map.entries()).map(([date, val]) => ({ date, ...val }))
}

/**
 * Build ClientRevenueInput from tasks + users + clients.
 * Revenue = client budget (proxy), labor cost = hours × avg hourly rate.
 */
function buildClientInputs(
  tasks: Task[],
  users: User[],
  clients: Client[],
  cutoffDate: Date,
): ClientRevenueInput[] {
  const avgRate = users.reduce((s, u) => s + rateOf(u), 0) / Math.max(users.length, 1)

  // Group hours by clientId
  const hoursMap = new Map<string, number>()
  for (const task of tasks) {
    if (!task.timeSpent || task.timeSpent <= 0) continue
    const rawDate = task.updatedAt ?? task.createdAt
    if (rawDate && new Date(rawDate) < cutoffDate) continue
    const prev = hoursMap.get(task.clientId) ?? 0
    hoursMap.set(task.clientId, prev + task.timeSpent / 3600) // secondi → ore
  }

  const result: ClientRevenueInput[] = []
  for (const client of clients) {
    const hours = hoursMap.get(client.id)
    if (!hours || hours <= 0) continue
    result.push({
      clientId: client.id,
      clientName: client.name,
      revenue: client.budget ?? hours * avgRate * 1.3, // budget or estimated
      hoursWorked: Math.round(hours * 10) / 10,
      averageHourlyRate: avgRate,
    })
  }
  return result
}

/**
 * Build ProjectROIInput from projects + tasks.
 */
function buildProjectInputs(
  projects: Project[],
  tasks: Task[],
  users: User[],
  cutoffDate: Date,
): ProjectROIInput[] {
  const avgRate = users.reduce((s, u) => s + rateOf(u), 0) / Math.max(users.length, 1)

  // Group hours by projectId
  const hoursMap = new Map<string, number>()
  for (const task of tasks) {
    if (!task.projectId || !task.timeSpent || task.timeSpent <= 0) continue
    const rawDate = task.updatedAt ?? task.createdAt
    if (rawDate && new Date(rawDate) < cutoffDate) continue
    const prev = hoursMap.get(task.projectId) ?? 0
    hoursMap.set(task.projectId, prev + task.timeSpent / 3600) // secondi → ore
  }

  const result: ProjectROIInput[] = []
  for (const project of projects) {
    const hours = hoursMap.get(project.id) ?? 0
    if (hours <= 0 && !project.budget) continue
    result.push({
      projectId: project.id,
      projectName: project.name,
      contractValue: project.budget ?? hours * avgRate * 1.3,
      laborCost: hours * avgRate,
    })
  }
  return result
}

/**
 * Build monthly labor cost series (last 6 months) from tasks.
 * Used for the budget forecast.
 */
function buildMonthlyLaborCosts(tasks: Task[], users: User[]): number[] {
  const avgRate = users.reduce((s, u) => s + rateOf(u), 0) / Math.max(users.length, 1)
  const monthMap = new Map<string, number>()

  for (const task of tasks) {
    if (!task.timeSpent || task.timeSpent <= 0) continue
    const rawDate = task.updatedAt ?? task.createdAt
    if (!rawDate) continue
    const d = new Date(rawDate)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const prev = monthMap.get(key) ?? 0
    monthMap.set(key, prev + task.timeSpent / 3600) // secondi → ore
  }

  // Build last 6 months (sorted ascending)
  const months: string[] = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  return months.map((m) => Math.round((monthMap.get(m) ?? 0) * avgRate))
}

/**
 * Month label: "Gen", "Feb", etc.
 */
function monthLabel(offset: number): string {
  const names = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic']
  const d = new Date()
  d.setMonth(d.getMonth() - offset)
  return names[d.getMonth()]
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function AnalyticsPage() {
  // Gli utenti arrivano dal contesto: lì il costo orario è già quello dell'area riservata (e manca a chi non ha il permesso).
  const { canViewFinancials, users } = useLayoutData()
  const [tab, setTab] = useState<'produttivita' | 'finanza' | 'previsioni'>('produttivita')
  const [period, setPeriod] = useState<Period>('30d')
  const [loading, setLoading] = useState(true)
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null)

  const [tasks, setTasks] = useState<Task[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [projects, setProjects] = useState<Project[]>([])

  const loadData = async () => {
    setLoading(true)
    try {
      const [t, c, p] = await Promise.all([getTasks(), getClients(), getProjects()])
      setTasks(t)
      setClients(c)
      setProjects(p)
      setLastRefresh(new Date())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // ─── Derived data ─────────────────────────────────────────────────────────
  const periodDays = PERIOD_OPTIONS.find((o) => o.value === period)?.days ?? 30
  const cutoffDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - periodDays)
    return d
  }, [periodDays])

  const timeEntries = useMemo(() => tasksToTimeEntries(tasks, cutoffDate), [tasks, cutoffDate])
  const dayActivities = useMemo(() => tasksToDayActivities(tasks, periodDays), [tasks, periodDays])
  const clientInputs = useMemo(() => buildClientInputs(tasks, users, clients, cutoffDate), [tasks, users, clients, cutoffDate])
  const projectInputs = useMemo(() => buildProjectInputs(projects, tasks, users, cutoffDate), [projects, tasks, users, cutoffDate])
  const monthlyLaborCosts = useMemo(() => buildMonthlyLaborCosts(tasks, users), [tasks, users])

  const hourlyData = useMemo(() => computeHourlyProductivity(timeEntries), [timeEntries])
  const peak = useMemo(() => findPeakHours(hourlyData), [hourlyData])
  const heatmapData = useMemo(() => buildHeatmapData(dayActivities, periodDays), [dayActivities, periodDays])

  const clientProfits = useMemo(() => clientInputs.map(calculateClientProfit), [clientInputs])
  const projectROIs = useMemo(() => projectInputs.map(calculateProjectROI), [projectInputs])
  const budgetForecast = useMemo(() => forecastMonthlyBudget(monthlyLaborCosts, 3), [monthlyLaborCosts])

  // KPIs
  const totalRevenue = clientProfits.reduce((s, c) => s + c.revenue, 0)
  const totalProfit = clientProfits.reduce((s, c) => s + c.profit, 0)
  const avgMargin = clientProfits.length > 0
    ? clientProfits.reduce((s, c) => s + c.profitMargin, 0) / clientProfits.length
    : 0

  const totalMinutes = dayActivities.reduce((s, d) => s + d.totalMinutes, 0)
  const avgMinPerDay = dayActivities.length > 0 ? totalMinutes / dayActivities.length : 0
  const activeDays = dayActivities.filter((d) => d.totalMinutes > 0).length
  const completedTasks = tasks.filter((t) => {
    if (t.status !== 'Approvato') return false
    const rawDate = t.updatedAt ?? t.createdAt
    return rawDate ? new Date(rawDate) >= cutoffDate : false
  }).length

  // La scheda Finanza (budget dei clienti, margini) è riservata a chi ha il permesso finanziario.
  // Finanza (budget, margini) e Previsioni (costo del lavoro, da stipendi e costi orari) sono riservate al permesso finanziario.
  const TABS = ([
    { id: 'produttivita', label: 'Produttività' },
    { id: 'finanza', label: 'Finanza' },
    { id: 'previsioni', label: 'Previsioni' },
  ] as const).filter((t) => t.id === 'produttivita' || canViewFinancials)

  const lastMonth = monthlyLaborCosts[monthlyLaborCosts.length - 1] ?? 0
  const forecastEnd = budgetForecast[2] ?? 0
  const trendPct = lastMonth > 0 ? Math.round((forecastEnd - lastMonth) / lastMonth * 100) : 0

  const pending = (v: string) => (loading ? '—' : v)
  return (
    <PaperPage>
      <ReportSectionNav />
      <PaperHeader
        eyebrow={<>Analisi · {PERIOD_OPTIONS.find((o) => o.value === period)?.label.toLowerCase()}{lastRefresh ? ` · aggiornata alle ${lastRefresh.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}</>}
        title="Produttività, margini e previsioni"
        description="Quando lavora la squadra, quanto rendono clienti e progetti e come andrà il costo del lavoro nei prossimi mesi."
        actions={<>
          <Segmented value={period} onChange={(v) => setPeriod(v as Period)} options={PERIOD_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
          <button onClick={loadData} disabled={loading} title="Ricarica i dati" aria-label="Ricarica i dati" className={paperBtn.icon}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </button>
        </>}
      />

      <Segmented value={tab} onChange={(v) => setTab(v as typeof tab)} options={TABS.map((t) => ({ value: t.id, label: t.label }))} />

      {tab === 'produttivita' && (
        <div className="flex flex-col gap-4">
          <StatRow>
            <StatTile label="Fascia più attiva" value={pending(timeEntries.length > 0 ? peak.label : 'N/D')} sub="quando si lavora di più" />
            <StatTile label="Ore medie al giorno" value={pending(`${Math.round(avgMinPerDay / 60 * 10) / 10}h`)} sub={`tutta la squadra, ultimi ${periodDays} giorni`} />
            <StatTile label="Giorni attivi" value={pending(`${activeDays}`)} sub={`su ${periodDays} giorni`} />
            <StatTile label="Task completati" value={pending(`${completedTasks}`)} sub="nel periodo" />
          </StatRow>

          <PaperSection title="Minuti medi per ora del giorno" description="In giallo la fascia più attiva.">
            {loading ? <Skeleton height={200} /> : timeEntries.length === 0 ? (
              <PaperEmpty>Nessun tempo registrato nel periodo. Avvia il timer sui task per vedere quando si lavora.</PaperEmpty>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={hourlyData.filter(h => h.hour >= 7 && h.hour <= 20)} margin={{ top: 4, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#77746B' }} axisLine={{ stroke: '#DEDAD0' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#77746B' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => [`${v} min`, 'Media']} cursor={{ fill: '#F3F1EA' }} />
                  <Bar dataKey="averageMinutes" radius={[4, 4, 0, 0]}>
                    {hourlyData.filter(h => h.hour >= 7 && h.hour <= 20).map((entry) => (
                      <Cell key={entry.hour} fill={entry.hour >= peak.start && entry.hour <= peak.end ? '#FFD21F' : '#DEDAD0'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </PaperSection>

          <PaperSection title={`Attività degli ultimi ${periodDays} giorni`}>
            {loading ? <Skeleton height={100} /> : <ActivityHeatmap data={heatmapData} />}
          </PaperSection>
        </div>
      )}

      {tab === 'finanza' && canViewFinancials && (
        <div className="flex flex-col gap-4">
          <StatRow>
            <StatTile label="Fatturato stimato" value={pending(`€${totalRevenue.toLocaleString('it-IT')}`)} sub="dal budget dei clienti" />
            <StatTile label="Profitto netto" value={pending(`€${totalProfit.toLocaleString('it-IT')}`)} sub="al netto del costo orario" tone={!loading ? (totalProfit >= 0 ? 'good' : 'bad') : undefined} />
            <StatTile label="Margine medio" value={pending(`${Math.round(avgMargin)}%`)} sub="sui clienti attivi" />
            <StatTile label="Clienti con ore" value={pending(`${clientProfits.length}`)} sub="nel periodo" />
          </StatRow>

          <PaperSection title="Costo orario per cliente" flush>
            {loading ? <div className="flex flex-col gap-3 p-5">{[1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}</div>
              : clientProfits.length === 0 ? <PaperEmpty>Nessun cliente con ore registrate nel periodo.</PaperEmpty>
              : <ClientProfitTable rows={clientProfits} />}
          </PaperSection>

          <PaperSection title="ROI dei progetti" flush>
            {loading ? <div className="flex flex-col gap-3 p-5">{[1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}</div>
              : projectROIs.length === 0 ? <PaperEmpty>Nessun progetto con ore registrate nel periodo.</PaperEmpty>
              : <ProjectRoiTable rows={projectROIs} />}
          </PaperSection>
        </div>
      )}

      {tab === 'previsioni' && canViewFinancials && (
        <div className="flex flex-col gap-4">
          <PaperSection title="Costo del lavoro: storico e prossimi 3 mesi" description="Tratteggiati i mesi previsti.">
            {loading ? <Skeleton height={120} /> : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {monthlyLaborCosts.map((v, i) => (
                  <div key={i} className="rounded-[12px] bg-[#F3F1EA] p-4">
                    <p className="text-[13px] text-[#5A5850]">{monthLabel(monthlyLaborCosts.length - 1 - i)}</p>
                    <p className="mt-1 text-xl font-semibold tracking-tight">€{v.toLocaleString('it-IT')}</p>
                  </div>
                ))}
                {budgetForecast.map((v, i) => (
                  <div key={`f${i}`} className="rounded-[12px] border border-dashed border-[#B8B5AC] p-4">
                    <p className="text-[13px] text-[#8A6A00]">Previsto, +{i + 1} {i === 0 ? 'mese' : 'mesi'}</p>
                    <p className="mt-1 text-xl font-semibold tracking-tight">€{v.toLocaleString('it-IT')}</p>
                  </div>
                ))}
              </div>
            )}
          </PaperSection>

          {!loading && trendPct !== 0 && (
            <div className={cn('rounded-[14px] border px-5 py-4 text-sm', trendPct > 0 ? 'border-[#F0C9BE] bg-[#FBEFEB] text-[#8A2E1A]' : 'border-[#BFE3CF] bg-[#EEF8F2] text-[#17603F]')}>
              <p className="font-semibold">{trendPct > 0 ? 'Il costo del lavoro sta salendo' : 'Il costo del lavoro sta scendendo'}</p>
              <p className="mt-0.5">Nei prossimi 3 mesi è previsto un {trendPct > 0 ? 'aumento' : 'calo'} del {Math.abs(trendPct)}%.{trendPct > 0 && ' Conviene rivedere i budget dei clienti.'}</p>
            </div>
          )}

          {!loading && monthlyLaborCosts.every((v) => v === 0) && (
            <PaperSection><PaperEmpty>Nessun tempo registrato. Usa il timer sui task per vedere le previsioni.</PaperEmpty></PaperSection>
          )}
        </div>
      )}
    </PaperPage>
  )
}

/** Costo per cliente, ordinabile per colonna (di partenza: margine più alto in cima). */
function ClientProfitTable({ rows }: { rows: any[] }) {
  const { view, sort, toggle } = useTableSort(rows, {
    client: { value: (c) => c.clientName }, revenue: { value: (c) => c.revenue, numeric: true }, hours: { value: (c) => c.totalHoursWorked, numeric: true },
    profit: { value: (c) => c.profit, numeric: true }, margin: { value: (c) => c.profitMargin, numeric: true },
  }, { initial: { key: 'profit', dir: 'desc' } })
  return (
    <div className="overflow-x-auto">
      <table className={paperTable.table}>
        <thead>
          <tr>
            {([['client', 'Cliente'], ['revenue', 'Budget'], ['hours', 'Ore lavorate'], ['profit', 'Costo orario'], ['margin', 'Margine']] as const).map(([k, h]) => (
              <th key={k} aria-sort={ariaSort(sort, k)} className={paperTable.th}><SortButton label={h} sortKey={k} sort={sort} onSort={toggle} /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.map((c) => (
            <tr key={c.clientId} className={paperTable.tr}>
              <td className={cn(paperTable.td, 'font-semibold')}>{c.clientName}</td>
              <td className={paperTable.td}>€{c.revenue.toLocaleString('it-IT')}</td>
              <td className={paperTable.td}>{c.totalHoursWorked}h</td>
              <td className={cn(paperTable.td, 'font-semibold', c.profit >= 0 ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>€{c.profit.toLocaleString('it-IT')}</td>
              <td className={paperTable.td}>
                <div className="flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#ECE9E1]">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, c.profitMargin))}%`, background: c.profitMargin > 30 ? '#1F8A5B' : c.profitMargin > 0 ? '#FFD21F' : '#C4442A' }} />
                  </div>
                  <span className="min-w-[40px] text-[13px] font-semibold">{c.profitMargin}%</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** ROI dei progetti, ordinabile per colonna (di partenza: ROI più alto in cima). */
function ProjectRoiTable({ rows }: { rows: any[] }) {
  const { view, sort, toggle } = useTableSort(rows, {
    project: { value: (p) => p.projectName }, value: { value: (p) => p.profit + p.totalCosts, numeric: true }, costs: { value: (p) => p.totalCosts, numeric: true },
    profit: { value: (p) => p.profit, numeric: true }, roi: { value: (p) => p.roi, numeric: true },
  }, { initial: { key: 'roi', dir: 'desc' } })
  return (
    <div className="overflow-x-auto">
      <table className={paperTable.table}>
        <thead>
          <tr>
            {([['project', 'Progetto'], ['value', 'Valore contratto'], ['costs', 'Costi totali'], ['profit', 'Profitto'], ['roi', 'ROI']] as const).map(([k, h]) => (
              <th key={k} aria-sort={ariaSort(sort, k)} className={paperTable.th}><SortButton label={h} sortKey={k} sort={sort} onSort={toggle} /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.map((p) => (
            <tr key={p.projectId} className={paperTable.tr}>
              <td className={cn(paperTable.td, 'font-semibold')}>{p.projectName}</td>
              <td className={paperTable.td}>€{(p.profit + p.totalCosts).toLocaleString('it-IT')}</td>
              <td className={paperTable.td}>€{p.totalCosts.toLocaleString('it-IT')}</td>
              <td className={cn(paperTable.td, 'font-semibold', p.profit >= 0 ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>€{p.profit.toLocaleString('it-IT')}</td>
              <td className={paperTable.td}>
                <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', p.roi > 50 ? 'bg-[#EEF8F2] text-[#1F8A5B]' : p.roi > 0 ? 'bg-[#FFF6D6] text-[#8A6A00]' : 'bg-[#FBEFEB] text-[#C4442A]')}>
                  {p.roi > 0 ? '+' : ''}{p.roi}%
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
