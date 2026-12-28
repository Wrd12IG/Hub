'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useLayoutData } from '@/app/(app)/layout-context'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { PaperEmpty, PaperHeader, PaperPage, PaperSection } from '@/components/paper'
import { SitiNav } from '@/components/siti-nav'
import { ClientMark } from '@/components/client-mark'
import { Segmented } from '@/components/filter-bar'
import { canSeeSiti, daysSince, GESTIONE_LABEL, GESTIONI, sitoNostro, SITO_STALE_DAYS, type SitoGestione } from '@/lib/siti'
import { updateClient } from '@/lib/actions'
import { cn } from '@/lib/utils'

type Row = { id: string; name: string; websiteUrl: string; managed: SitoGestione | null; enabled: boolean; lastScanAt: string | null; openFindings: number | null }
type Filtro = 'tutti' | 'controllare' | 'problemi'
type Ambito = 'nostri' | 'decidere' | 'no' | 'tutti'
const inAmbito = (r: { managed: SitoGestione | null }, a: Ambito) => a === 'tutti' || (a === 'nostri' ? sitoNostro(r.managed) : a === 'no' ? r.managed === 'no' : r.managed === null)

const host = (url: string) => { try { return new URL(url).host.replace(/^www\./, '') } catch { return url } }
const link = 'inline-flex h-8 items-center rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA]'

/**
 * «Siti»: i siti di tutti i clienti in un posto solo. Per ogni sito: da quanto non si controlla, i problemi aperti del
 * controllo automatico e i collegamenti a Controllo, Search Console e Analytics del cliente. Solo per chi la vede (lib/siti.ts).
 */
export default function SitiPage() {
  const { currentUser, clientsById } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const allowed = canSeeSiti(currentUser)
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('tutti')
  const [ambito, setAmbito] = useState<Ambito>('nostri')
  const cambiaGestione = async (id: string, v: SitoGestione | null) => {
    const prima = rows
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, managed: v } : r)))
    try { await updateClient(id, { siteManaged: v ?? null }) }
    catch { setRows(prima); toast.error('Non sono riuscito a salvare. Riprova.') }
  }
  const [now] = useState(() => new Date())

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/site-monitor')
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setRows(json.clients ?? [])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Errore di caricamento')
    } finally { setLoading(false) }
  }, [authFetch])
  useEffect(() => { if (allowed) load(); else setLoading(false) }, [allowed, load])

  const stale = (r: Row) => { const d = daysSince(r.lastScanAt, now); return r.enabled && (d === null || d > SITO_STALE_DAYS) }
  const withIssues = (r: Row) => (r.openFindings ?? 0) > 0
  const scope = rows.filter((r) => inAmbito(r, ambito))
  const nStale = scope.filter(stale).length
  const nIssues = scope.filter(withIssues).length
  const conta = (a: Ambito) => rows.filter((r) => inAmbito(r, a)).length

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return scope
      .filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.websiteUrl.toLowerCase().includes(needle))
      .filter((r) => filtro === 'tutti' || (filtro === 'controllare' ? stale(r) : withIssues(r)))
      // Prima chi ha più problemi aperti, poi chi non si controlla da più tempo
      .sort((a, b) => (b.openFindings ?? 0) - (a.openFindings ?? 0) || (daysSince(b.lastScanAt, now) ?? 9999) - (daysSince(a.lastScanAt, now) ?? 9999))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filtro, now, ambito])

  if (!currentUser) return null
  if (!allowed) return <p className="p-6 text-sm text-[#5A5850]">Questa sezione non è nel tuo spazio.</p>

  return (
    <PaperPage wide>
      <SitiNav />
      <PaperHeader
        eyebrow={<>Siti · {conta('nostri')} nostri su {rows.length}</>}
        title={loading ? 'Sto leggendo i siti…' : `${nIssues} con problemi aperti, ${nStale} da ricontrollare`}
        description={`«Non nostro» = il sito non lo facciamo né lo gestiamo: il controllo automatico lo salta. Il controllo legge le pagine di ogni sito e segnala link rotti, immagini, testi e date vecchie. «Da ricontrollare» = mai controllato o fermo da più di ${SITO_STALE_DAYS} giorni.`}
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented value={ambito} onChange={(v) => setAmbito(v as Ambito)} options={[
          { value: 'nostri', label: `Nostri ${conta('nostri')}` },
          { value: 'decidere', label: `Da decidere ${conta('decidere')}` },
          { value: 'no', label: `Non nostri ${conta('no')}` },
          { value: 'tutti', label: `Tutti ${rows.length}` },
        ]} />
        <Segmented value={filtro} onChange={(v) => setFiltro(v as Filtro)} options={[
          { value: 'tutti', label: 'Tutti gli stati' },
          { value: 'problemi', label: `Con problemi ${nIssues}` },
          { value: 'controllare', label: `Da ricontrollare ${nStale}` },
        ]} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un cliente o un sito…" aria-label="Cerca un cliente o un sito"
          className="h-9 w-64 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
      </div>
      <PaperSection flush>
        {loading ? <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-[#77746B]" /></div>
          : shown.length === 0 ? <PaperEmpty>{rows.length === 0 ? 'Nessun cliente ha un sito impostato: aggiungilo nella scheda del cliente.' : 'Nessun sito con questi filtri.'}</PaperEmpty>
          : (
            <ul>
              {shown.map((r, i) => {
                const d = daysSince(r.lastScanAt, now)
                const open = r.openFindings ?? 0
                return (
                  <li key={r.id} className={cn('flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5', i > 0 && 'border-t border-[#ECE9E1]')}>
                    <ClientMark client={clientsById[r.id]} name={r.name} size={36} />
                    <div className="min-w-[220px] flex-1">
                      <Link href={`/clienti/${r.id}`} className="text-[15px] font-semibold underline-offset-2 hover:underline">{r.name}</Link>
                      <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-[#77746B]">
                        <a href={r.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[#0F0F0D]">{host(r.websiteUrl)}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
                        <span>·</span>
                        <span className={cn(stale(r) && 'font-semibold text-[#8A6A00]')}>{!r.enabled ? 'controllo spento' : d === null ? 'mai controllato' : d === 0 ? 'controllato oggi' : d === 1 ? 'controllato ieri' : `controllato ${d} giorni fa`}</span>
                      </p>
                    </div>
                    <span className={cn('rounded-full px-2.5 py-1 text-[12px] font-semibold', open > 0 ? 'bg-[#FBE3E1] text-[#B3261E]' : 'bg-[#E6F2EA] text-[#1E6B3A]')}>
                      {r.openFindings === null ? 'problemi: —' : open === 0 ? 'nessun problema aperto' : `${open} ${open === 1 ? 'problema aperto' : 'problemi aperti'}`}
                    </span>
                    <select value={r.managed ?? ''} onChange={(e) => void cambiaGestione(r.id, (e.target.value || null) as SitoGestione | null)} aria-label={`Il sito di ${r.name} è`}
                      className={cn('h-8 rounded-full border px-2.5 text-[13px] font-semibold outline-none focus:ring-[3px] focus:ring-[#FFD21F]/40', r.managed === null ? 'border-dashed border-[#B8B5AC] bg-white text-[#77746B]' : r.managed === 'no' ? 'border-[#DEDAD0] bg-[#F3F1EA] text-[#77746B]' : 'border-[#DEDAD0] bg-white text-[#0F0F0D]')}>
                      <option value="">Da decidere</option>
                      {GESTIONI.map((g) => <option key={g} value={g}>{GESTIONE_LABEL[g]}</option>)}
                    </select>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link href={`/clients/${r.id}/site-monitor`} className={link}>Controllo</Link>
                      <Link href={`/clienti/${r.id}?sezione=sito&vista=audit`} className={link}>Audit SEO</Link>
                      <Link href={`/clients/${r.id}/search-console`} className={link}>Search Console</Link>
                      <Link href={`/clients/${r.id}/ga4`} className={link}>Analytics</Link>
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
