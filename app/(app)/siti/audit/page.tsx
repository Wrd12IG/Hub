'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useLayoutData } from '@/app/(app)/layout-context'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { PaperEmpty, PaperHeader, PaperPage, PaperSection } from '@/components/paper'
import { SitiNav } from '@/components/siti-nav'
import { ClientMark } from '@/components/client-mark'
import { Segmented } from '@/components/filter-bar'
import { canSeeSiti, daysSince, sitoNostro, type SitoGestione } from '@/lib/siti'
import { cn } from '@/lib/utils'

type Audit = { ranAt: string | null; seo: number | null; geo: number | null; critical: number; failed: number; broken: number | null; expired: number | null }
type Row = { id: string; name: string; websiteUrl: string; managed: SitoGestione | null; audit: Audit | null }
type Ambito = 'nostri' | 'tutti'

const host = (url: string) => { try { return new URL(url).host.replace(/^www\./, '') } catch { return url } }
const link = 'inline-flex h-8 items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA] disabled:opacity-50'
const tone = (n: number | null) => (n === null ? 'text-[#77746B]' : n >= 80 ? 'text-[#1E6B3A]' : n >= 50 ? 'text-[#8A6A00]' : 'text-[#B3261E]')
/** Prima i siti con il punteggio peggiore, poi quelli mai controllati. */
const worst = (r: Row) => (r.audit ? Math.min(r.audit.seo ?? 100, r.audit.geo ?? 100) : 1000)

/**
 * «Siti › Audit SEO e AI»: l'ultimo audit di ogni sito in un posto solo, con il pulsante per rifarlo.
 * L'audit completo resta nella scheda del cliente (Sito › Audit SEO e AI).
 */
export default function SitiAuditPage() {
  const { currentUser, clientsById } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const allowed = canSeeSiti(currentUser)
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [ambito, setAmbito] = useState<Ambito>('nostri')
  const [now] = useState(() => new Date())

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/siti/audit')
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setRows(json.clients ?? [])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore di caricamento')
    } finally { setLoading(false) }
  }, [authFetch])
  useEffect(() => { if (allowed) load(); else setLoading(false) }, [allowed, load])

  const run = async (r: Row) => {
    setRunning(r.id)
    try {
      const res = await authFetch(`/api/clients/${r.id}/audit-seo-geo`, { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      toast.success(`Audit di ${r.name} fatto.`)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Audit non riuscito')
    } finally { setRunning(null) }
  }

  const scope = rows.filter((r) => ambito === 'tutti' || sitoNostro(r.managed))
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return scope
      .filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.websiteUrl.toLowerCase().includes(needle))
      .sort((a, b) => worst(a) - worst(b) || a.name.localeCompare(b.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, ambito])
  const fatti = scope.filter((r) => r.audit).length

  if (!currentUser) return null
  if (!allowed) return <p className="p-6 text-sm text-[#5A5850]">Questa sezione non è nel tuo spazio.</p>

  return (
    <PaperPage wide>
      <SitiNav />
      <PaperHeader title="Audit SEO e AI" description={`L'ultimo audit di ogni sito: punteggio per Google e per le AI, controlli da sistemare, link rotti e offerte scadute. ${fatti} siti su ${scope.length} hanno già un audit.`} />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={ambito} onChange={(v) => setAmbito(v as Ambito)} options={[
          { value: 'nostri', label: `Siti che seguiamo ${rows.filter((r) => sitoNostro(r.managed)).length}` },
          { value: 'tutti', label: `Tutti ${rows.length}` },
        ]} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un cliente o un sito…" aria-label="Cerca un cliente o un sito"
          className="h-9 w-64 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
      </div>
      <PaperSection flush>
        {loading ? <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-[#77746B]" /></div>
          : shown.length === 0 ? <PaperEmpty>{rows.length === 0 ? 'Nessun cliente ha un sito impostato.' : 'Nessun sito con questi filtri.'}</PaperEmpty>
          : (
            <ul>
              {shown.map((r, i) => {
                const a = r.audit
                const d = daysSince(a?.ranAt, now)
                return (
                  <li key={r.id} className={cn('flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3.5', i > 0 && 'border-t border-[#ECE9E1]')}>
                    <ClientMark client={clientsById[r.id]} name={r.name} size={36} />
                    <div className="min-w-[200px] flex-1">
                      <Link href={`/clienti/${r.id}?sezione=sito&vista=audit`} className="text-[15px] font-semibold underline-offset-2 hover:underline">{r.name}</Link>
                      <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#77746B]">
                        <a href={r.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#0F0F0D]">{host(r.websiteUrl)}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
                        <span>·</span>
                        <span>{!a ? 'audit mai fatto' : d === 0 ? 'audit di oggi' : d === 1 ? 'audit di ieri' : `audit di ${d} giorni fa`}</span>
                      </p>
                    </div>
                    {a ? (
                      <>
                        <div className="flex items-baseline gap-4 tabular-nums">
                          <span className="text-center"><span className={cn('block text-[22px] font-semibold leading-none', tone(a.seo))}>{a.seo ?? '—'}</span><span className="text-[11px] text-[#77746B]">Google</span></span>
                          <span className="text-center"><span className={cn('block text-[22px] font-semibold leading-none', tone(a.geo))}>{a.geo ?? '—'}</span><span className="text-[11px] text-[#77746B]">AI</span></span>
                        </div>
                        <div className="flex w-[300px] flex-wrap gap-1.5 text-[12px] font-semibold">
                          {a.critical > 0 && <span className="rounded-full bg-[#FBE3E1] px-2.5 py-1 text-[#B3261E]">{a.critical} {a.critical === 1 ? 'critico' : 'critici'}</span>}
                          <span className="rounded-full bg-[#F3F1EA] px-2.5 py-1 text-[#5A5850]">{a.failed} da sistemare</span>
                          {(a.broken ?? 0) > 0 && <span className="rounded-full bg-[#FBE3E1] px-2.5 py-1 text-[#B3261E]">{a.broken} link rotti</span>}
                          {(a.expired ?? 0) > 0 && <span className="rounded-full bg-[#FFF3C4] px-2.5 py-1 text-[#8A6A00]">{a.expired} offerte scadute</span>}
                        </div>
                      </>
                    ) : <span className="w-[396px] text-[13px] text-[#77746B]">Nessun audit ancora.</span>}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" className={link} disabled={running !== null} onClick={() => void run(r)}>
                        {running === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}{running === r.id ? 'Ci vogliono 1-3 minuti…' : a ? 'Rifai' : "Fai l'audit"}
                      </button>
                      {a && <Link href={`/clienti/${r.id}?sezione=sito&vista=audit`} className={link}>Apri</Link>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
      </PaperSection>
    </PaperPage>
  )
}
