"use client"

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import Link from 'next/link'
import { PaperEmpty, PaperHeader, PaperPage, PaperSection, paperBtn } from '@/components/paper'
import { Segmented } from '@/components/filter-bar'
import { cn } from '@/lib/utils'
import { TYPE_LABEL } from '@/lib/site-monitor/group'
import type { FindingRecord, MonitorState, ScanRecord } from '@/lib/site-monitor/store'
import { suggestPattern } from '@/lib/site-monitor/reconcile'

type Payload = { state: MonitorState | null; findings: FindingRecord[]; scans: ScanRecord[]; globalExclusions?: string[] }

const SEV: Record<string, { label: string; cls: string; order: number }> = {
  alta: { label: 'Alta', cls: 'bg-[#FBEFEC] text-[#C4442A]', order: 3 },
  media: { label: 'Media', cls: 'bg-[#FFF6D1] text-[#8A6A00]', order: 2 },
  bassa: { label: 'Bassa', cls: 'bg-[#F3F1EA] text-[#5A5850]', order: 1 },
}
const STATUS_LABEL: Record<string, string> = { nuovo: 'Nuovo', task_creato: 'Task creato', ignorato: 'Ignorato', risolto: 'Risolto' }
const SCAN_NOTE: Record<string, string> = {
  tetto_mensile: 'Tetto mensile di crediti raggiunto.',
  riserva: 'I crediti rimasti sono sotto la riserva: scansione non fatta.',
  crediti_non_leggibili: 'Non riesco a leggere i crediti Firecrawl: scansione non fatta.',
}
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '')
/** Lo stato con il perché: chi l'ha chiuso e quando, o perché è ignorato. */
function statusText(f: FindingRecord, nameOf: (uid?: string | null) => string | null): string {
  if (f.status === 'risolto' && f.resolvedVia === 'task') {
    const who = nameOf(f.resolvedBy)
    return `Risolto: task chiuso${f.resolvedAt ? ` il ${day(f.resolvedAt)}` : ''}${who ? ` da ${who}` : ''}`
  }
  if (f.status === 'risolto' && f.resolvedVia === 'scansione') return `Risolto: non più trovato${f.resolvedAt ? ` il ${day(f.resolvedAt)}` : ''}`
  if (f.status === 'ignorato' && f.ignoredVia === 'esclusione') return 'Ignorato: risorsa esclusa'
  return STATUS_LABEL[f.status] ?? f.status
}
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '—')

export default function SiteMonitorPage() {
  const { id } = useParams() as { id: string }
  const { currentUser, users } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const isAdmin = currentUser?.role === 'Amministratore'
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [show, setShow] = useState<'nuovo' | 'tutti'>('nuovo')
  const [excluding, setExcluding] = useState<{ fp: string; pattern: string } | null>(null)
  const [siteExcl, setSiteExcl] = useState('')
  const [globalExcl, setGlobalExcl] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/site-monitor/${id}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setData(json)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore di caricamento')
    } finally {
      setLoading(false)
    }
  }, [authFetch, id])
  useEffect(() => { if (isAdmin) load(); else setLoading(false) }, [isAdmin, load])
  useEffect(() => {
    setSiteExcl((data?.state?.exclusions ?? []).join('\n'))
    setGlobalExcl((data?.globalExclusions ?? []).join('\n'))
  }, [data])

  const post = async (body: Record<string, unknown>, label: string) => {
    setBusy(label)
    try {
      const res = await authFetch(`/api/site-monitor/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      await load()
      return json
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore')
      return null
    } finally {
      setBusy(null)
    }
  }

  const scan = async () => {
    const r = await post({ action: 'scan' }, 'scan')
    if (!r) return
    const s = r.scan as ScanRecord
    if (s.status === 'budget_esaurito') toast.warning(SCAN_NOTE[s.note ?? ''] ?? 'Crediti esauriti: scansione non fatta.')
    else toast.success(`Scansione fatta: ${s.pagesScanned} pagine, ${s.findingsNew} problemi nuovi, ${s.creditsUsed} crediti.`)
  }
  const createTasks = async () => {
    const r = await post({ action: 'create_tasks', fingerprints: Array.from(picked) }, 'tasks')
    if (!r) return
    setPicked(new Set())
    if (r.reason === 'nessun_utente_designato') toast.warning('Scegli prima almeno un utente designato.')
    else if (!r.created) toast.info('Questi problemi sono già in un task.')
    else toast.success(`Creato un task con ${r.updated?.length ?? picked.size} problemi${r.skipped ? ` (${r.skipped} erano già in un task)` : ''}.`)
  }
  const ignore = async () => {
    const r = await post({ action: 'ignore', fingerprints: Array.from(picked) }, 'ignore')
    if (r) { setPicked(new Set()); toast.success(`Ignorati: ${r.ignored}.`) }
  }
  const saveExclusions = async () => {
    const r = await post({ action: 'settings', exclusions: siteExcl, globalExclusions: globalExcl.split('\n') }, 'excl')
    if (r) toast.success(r.changed ? `Esclusioni salvate: ${r.changed} problemi passati a «Ignorato».` : 'Esclusioni salvate.')
  }
  const excludeAlways = async () => {
    if (!excluding) return
    const r = await post({ action: 'exclude', pattern: excluding.pattern }, 'exclude')
    if (r) { setExcluding(null); toast.success(`Escluso «${excluding.pattern}» su questo sito: ${r.changed} problemi ignorati.`) }
  }
  const toggleAssignee = (uid: string) => {
    const cur = new Set(data?.state?.assigneeIds ?? [])
    if (cur.has(uid)) cur.delete(uid); else cur.add(uid)
    post({ action: 'settings', assigneeIds: Array.from(cur) }, 'settings')
  }

  const rows = useMemo(
    () => (data?.findings ?? [])
      .filter((f) => (show === 'tutti' ? true : f.status === 'nuovo'))
      .sort((a, b) => (SEV[b.severity]?.order ?? 0) - (SEV[a.severity]?.order ?? 0) || a.url.localeCompare(b.url)),
    [data, show],
  )
  const nameOf = (uid?: string | null) => (uid ? users.find((u) => u.id === uid)?.name ?? null : null)
  const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo'), [users])
  const assignees = new Set(data?.state?.assigneeIds ?? [])
  const selectable = rows.filter((r) => r.status === 'nuovo')
  const toggle = (fp: string) => setPicked((p) => { const n = new Set(p); if (n.has(fp)) n.delete(fp); else n.add(fp); return n })

  if (!isAdmin) return <PaperPage><PaperEmpty>Solo gli amministratori possono usare il Monitor sito.</PaperEmpty></PaperPage>
  if (loading) return <PaperPage><div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-[#77746B]" /></div></PaperPage>
  const last = data?.scans?.[0]
  const allPicked = picked.size === selectable.length && selectable.length > 0

  return (
    <PaperPage>
      <PaperHeader
        eyebrow={<Link href="/siti" className="hover:text-[#0F0F0D]">Siti</Link>}
        title="Monitor sito"
        description={<>Contenuti scaduti, errori e immagini da sistemare. Scansione automatica ogni mese{data?.state?.lastScanAt ? ` · ultima: ${fmt(data.state.lastScanAt)}` : ' · mai fatta'}.</>}
        actions={
          <button className={paperBtn.primary} onClick={scan} disabled={busy !== null}>
            {busy === 'scan' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Scansiona ora
          </button>
        }
      />

      {last && last.status !== 'ok' && (
        <p className="rounded-[14px] border border-[#DEDAD0] bg-[#FFF6D1] px-4 py-3 text-sm text-[#0F0F0D]">
          Ultima scansione {last.status === 'parziale' ? 'parziale' : 'non completata'}: {SCAN_NOTE[last.note ?? ''] ?? last.note ?? ''}
        </p>
      )}

      <PaperSection title="Utenti designati per i task" description="I task nascono assegnati a queste persone (a turno quelli della scansione mensile; quello creato da qui alla prima). Senza nessuno scelto non nasce alcun task.">
        <div className="flex flex-wrap gap-2">
          {staff.map((u) => (
            <button key={u.id} className={cn(paperBtn.secondary, 'h-8 px-3', assignees.has(u.id) && 'border-[#0F0F0D] bg-[#0F0F0D] text-white hover:border-[#0F0F0D]')} aria-pressed={assignees.has(u.id)} disabled={busy !== null} onClick={() => toggleAssignee(u.id)}>
              {assignees.has(u.id) ? '✓ ' : ''}{u.name}
            </button>
          ))}
        </div>
      </PaperSection>

      <PaperSection
        flush
        title={`Problemi trovati (${rows.length})`}
        actions={
          <>
            <Segmented options={[{ value: 'nuovo', label: 'Da gestire' }, { value: 'tutti', label: 'Tutti' }]} value={show} onChange={(v) => setShow(v as 'nuovo' | 'tutti')} />
            <button className={paperBtn.secondary} disabled={selectable.length === 0} onClick={() => setPicked(allPicked ? new Set() : new Set(selectable.map((r) => r.fingerprint)))}>
              {allPicked ? 'Deseleziona' : 'Seleziona tutti'}
            </button>
            <button className={paperBtn.primary} disabled={picked.size === 0 || busy !== null} onClick={createTasks}>
              {busy === 'tasks' && <Loader2 className="h-4 w-4 animate-spin" />} Crea un task ({picked.size})
            </button>
            <button className={paperBtn.secondary} disabled={picked.size === 0 || busy !== null} onClick={ignore}>Ignora ({picked.size})</button>
          </>
        }
      >
        {rows.length === 0 && <PaperEmpty>{data?.scans?.length ? 'Nessun problema da gestire.' : 'Nessuna scansione ancora: premi «Scansiona ora».'}</PaperEmpty>}
        {rows.map((f) => {
          const sev = SEV[f.severity] ?? SEV.bassa
          return (
            <label key={f.fingerprint} className="flex items-start gap-3 border-t border-[#ECE9E1] px-5 py-3 text-sm first:border-t-0">
              <input type="checkbox" className="mt-1 accent-[#0F0F0D]" disabled={f.status !== 'nuovo'} checked={picked.has(f.fingerprint)} onChange={() => toggle(f.fingerprint)} />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${sev.cls}`}>{sev.label}</span>
                  <span className="font-semibold text-[#0F0F0D]">{TYPE_LABEL[f.type]}</span>
                  <span className="text-xs text-[#77746B]">{statusText(f, nameOf)}</span>
                  {(f.status === 'nuovo' || f.status === 'task_creato') && excluding?.fp !== f.fingerprint && (
                    <button type="button" className="ml-auto text-xs text-[#77746B] underline hover:text-[#0F0F0D]" onClick={(e) => { e.preventDefault(); setExcluding({ fp: f.fingerprint, pattern: suggestPattern(f) }) }}>Ignora sempre questo tipo</button>
                  )}
                </span>
                <a href={f.url} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-[#77746B] underline">{f.url}</a>
                <span className="block text-[#5A5850]">{f.evidence}</span>
                {excluding?.fp === f.fingerprint && (
                  <span className="flex flex-wrap items-center gap-2 pt-1" onClick={(e) => e.preventDefault()}>
                    <span className="text-xs text-[#5A5850]">Escludi su questo sito gli indirizzi che contengono</span>
                    <input aria-label="Pezzo di indirizzo da escludere" className="h-8 min-w-[14rem] flex-1 rounded-lg border border-[#DEDAD0] bg-white px-2 font-mono text-xs" value={excluding.pattern} onChange={(e) => setExcluding({ fp: f.fingerprint, pattern: e.target.value })} />
                    <button type="button" className={cn(paperBtn.primary, 'h-8')} disabled={busy !== null || excluding.pattern.trim().length < 3} onClick={excludeAlways}>Escludi</button>
                    <button type="button" className={cn(paperBtn.secondary, 'h-8')} onClick={() => setExcluding(null)}>Annulla</button>
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </PaperSection>

      <PaperSection
        title={`Esclusioni (${(data?.state?.exclusions?.length ?? 0) + (data?.globalExclusions?.length ?? 0)})`}
        description={<>Indirizzi di immagini, link o pagine da non controllare, uno per riga: basta un pezzo dell&apos;indirizzo (per esempio <code>{'//cars/seals/'}</code>), <code>*</code> vale «qualunque cosa». Le risorse escluse non creano problemi né task.</>}
        actions={<button className={paperBtn.secondary} disabled={busy !== null} onClick={saveExclusions}>{busy === 'excl' && <Loader2 className="h-4 w-4 animate-spin" />} Salva esclusioni</button>}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-[#5A5850]">Solo questo sito</span>
            <textarea className="h-28 w-full rounded-lg border border-[#DEDAD0] bg-white p-2 font-mono text-xs" value={siteExcl} onChange={(e) => setSiteExcl(e.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-[#5A5850]">Tutti i siti</span>
            <textarea className="h-28 w-full rounded-lg border border-[#DEDAD0] bg-white p-2 font-mono text-xs" value={globalExcl} onChange={(e) => setGlobalExcl(e.target.value)} />
          </label>
        </div>
      </PaperSection>

      {data && data.scans.length > 0 && (
        <PaperSection title="Ultime scansioni">
          <ul className="space-y-1">
            {data.scans.map((s) => (
              <li key={s.id} className="text-[13px] text-[#5A5850]">
                {fmt(s.startedAt)} · {s.pagesScanned} pagine · {s.creditsUsed} crediti · {s.findingsNew} nuovi · <span className={s.findingsResolved > 0 ? 'font-semibold text-[#1F8A5B]' : ''}>{s.findingsResolved} risolti</span>{s.status !== 'ok' ? ` · ${s.status}` : ''}
              </li>
            ))}
          </ul>
        </PaperSection>
      )}
    </PaperPage>
  )
}
