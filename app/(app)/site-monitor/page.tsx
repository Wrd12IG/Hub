"use client"

import { PaperPage, PaperHeader, PaperSection, PaperEmpty, paperBtn } from '@/components/paper'
import { SitiNav } from '@/components/siti-nav'
import { ReportSectionNav } from '@/components/report-section-nav'
import { canSeeSiti } from '@/lib/siti'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Loader2, Play, Square } from 'lucide-react'
import { toast } from 'sonner'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { btn } from '@/app/(app)/outreach/shared'
import type { ScanRecord } from '@/lib/site-monitor/store'

type Row = { id: string; name: string; websiteUrl: string; enabled: boolean; lastScanAt: string | null; assignees: number; creditsMonth: number }
type Result = { status: 'in corso' | 'ok' | 'parziale' | 'budget_esaurito' | 'errore'; text: string }

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { dateStyle: 'short' }) : 'mai')

export default function SiteMonitorOverviewPage() {
  const { currentUser } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const isAdmin = currentUser?.role === 'Amministratore'
  const [rows, setRows] = useState<Row[]>([])
  const [spent, setSpent] = useState(0)
  const [loading, setLoading] = useState(true)
  const [results, setResults] = useState<Record<string, Result>>({})
  const [running, setRunning] = useState(false)
  const stop = useRef(false)

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/site-monitor')
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setRows(json.clients)
      setSpent(json.spentThisMonth)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore di caricamento')
    } finally {
      setLoading(false)
    }
  }, [authFetch])
  useEffect(() => { if (isAdmin) load(); else setLoading(false) }, [isAdmin, load])

  const scanOne = async (r: Row): Promise<Result['status']> => {
    setResults((p) => ({ ...p, [r.id]: { status: 'in corso', text: 'Scansione in corso…' } }))
    try {
      const res = await authFetch(`/api/site-monitor/${r.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scan' }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const s = json.scan as ScanRecord
      const text = s.status === 'budget_esaurito'
        ? `Non fatta: ${s.note ?? 'crediti esauriti'}`
        : `${s.pagesScanned} pagine · ${s.creditsUsed} crediti · ${s.findingsNew} nuovi problemi`
      setResults((p) => ({ ...p, [r.id]: { status: s.status, text } }))
      return s.status
    } catch (e) {
      setResults((p) => ({ ...p, [r.id]: { status: 'errore', text: e instanceof Error ? e.message : 'Errore' } }))
      return 'errore'
    }
  }

  // Cliente dopo cliente, in sequenza: così i crediti si contano prima di ogni scansione e ci si ferma al primo «budget esaurito».
  const scanAll = async () => {
    stop.current = false
    setRunning(true)
    for (const r of rows.filter((x) => x.enabled)) {
      if (stop.current) break
      const st = await scanOne(r)
      if (st === 'budget_esaurito') { toast.warning('Crediti esauriti: mi fermo qui.'); break }
    }
    setRunning(false)
    await load()
  }

  if (!isAdmin) return <p className="p-6 text-sm text-[#5A5850]">Solo gli amministratori possono usare il Monitor siti.</p>
  if (loading) return <div className="p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>

  return (
    <PaperPage>
      {canSeeSiti(currentUser) ? <SitiNav /> : <ReportSectionNav />}
      <PaperHeader
        eyebrow={<>Report · Monitor siti · crediti spesi questo mese: {spent}</>}
        title={`${rows.length} ${rows.length === 1 ? 'sito da controllare' : 'siti da controllare'}`}
        description="Ogni scansione legge fino a 25 pagine del sito del cliente (1 credito a pagina), solo in lettura. Lascia aperta la pagina finché non finisce."
        actions={running
          ? <button className={paperBtn.secondary} onClick={() => { stop.current = true }}><Square className="h-4 w-4" /> Ferma dopo questo</button>
          : <button className={paperBtn.primary} onClick={scanAll}><Play className="h-4 w-4" /> Scansiona tutti</button>}
      />
      <PaperSection flush>
        {rows.length === 0 ? <PaperEmpty>Nessun cliente ha un sito impostato. Aggiungilo nella scheda del cliente.</PaperEmpty> : (
          <ul>
            {rows.map((r, i) => {
              const res = results[r.id]
              return (
                <li key={r.id} className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm ${i > 0 ? 'border-t border-[#ECE9E1]' : ''}`}>
                  <div className="min-w-0">
                    <Link href={`/clients/${r.id}/site-monitor`} className="font-semibold underline-offset-2 hover:underline">{r.name}</Link>
                    <p className="truncate text-[13px] text-[#77746B]">{r.websiteUrl} · ultima scansione: {fmt(r.lastScanAt)}{r.assignees === 0 ? ' · nessuno designato' : ''}</p>
                  </div>
                  <div className="flex items-center gap-3 text-[13px]">
                    {res?.status === 'in corso' && <Loader2 className="h-4 w-4 animate-spin text-[#77746B]" />}
                    {res && <span className={res.status === 'errore' || res.status === 'budget_esaurito' ? 'text-[#C4442A]' : 'text-[#5A5850]'}>{res.text}</span>}
                    <button className={paperBtn.secondary} disabled={running} onClick={() => scanOne(r).then(load)}>Scansiona</button>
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
