"use client"

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Pause, Play, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { useLayoutData } from '@/app/(app)/layout-context'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { btn, type Overview } from './shared'
import { PaperPage, PaperHeader } from '@/components/paper'
import { MAX_BATCH } from '@/lib/outreach-exclusions'
import { OutboxTab } from './outbox-tab'
import { RepliesTab } from './replies-tab'
import { PipelineTab } from './pipeline-tab'
import { ContactsTab } from './contacts-tab'
import { CampaignsTab } from './campaigns-tab'
import { SignalsTab } from './signals-tab'
import { ActionsTab } from './actions-tab'

/** Il ponte sincronizza ogni pochi minuti: oltre questa soglia vuol dire che Sellbird o il ponte sono fermi. */
const STALE_MINUTES = 30

export default function OutreachPage() {
  const { currentUser } = useLayoutData()
  const { authFetch } = useAuthFetch()
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [tab, setTab] = useState('email')
  const [openId, setOpenId] = useState<string | null>(null)
  const [staged, setStaged] = useState<Record<string, 'add' | 'remove'>>({})
  const isAdmin = currentUser?.role === 'Amministratore'

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await authFetch('/api/outreach/overview')
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Errore ${res.status}`)
      setData(await res.json())
    } catch (e: any) {
      toast.error(e.message || 'Impossibile caricare Outreach')
    } finally {
      setLoading(false)
    }
  }, [authFetch])

  useEffect(() => { if (isAdmin) load() }, [isAdmin, load])

  // Finché c'è qualcosa in attesa di Sellbird (un'approvazione, una stima, una ricerca) la pagina si aggiorna da sola.
  const hasPending = (data?.pending.length ?? 0) > 0
  useEffect(() => {
    if (!isAdmin || !hasPending) return
    const t = setInterval(() => load(true), 10_000)
    return () => clearInterval(t)
  }, [isAdmin, hasPending, load])

  const send = async (url: string, body: object, busyKey: string, ok: string): Promise<boolean> => {
    setBusy(busyKey)
    try {
      const res = await authFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Errore ${res.status}`)
      toast.success(ok)
      await load()
      return true
    } catch (e: any) {
      toast.error(e.message)
      return false
    } finally {
      setBusy(null)
    }
  }

  const decide = (id: string, action: 'approve' | 'reject') =>
    send(`/api/outreach/outbox/${id}`, { action }, id,
      action === 'approve' ? 'Approvazione registrata: Sellbird la applica entro pochi minuti.' : 'Rifiuto registrato: Sellbird lo applica entro pochi minuti.')

  const act = (body: object, busyKey: string, ok: string) => send('/api/outreach/actions', body, busyKey, ok)
  const estimate = (provider: string, cities: string[], industries: string[]) =>
    act({ action: 'discover_estimate', provider, cities, industries }, 'estimate', 'Stima richiesta: Sellbird la calcola entro un paio di minuti.')
  const runDiscover = (estimateId: string) =>
    act({ action: 'discover_run', estimateId }, 'run', 'Ricerca registrata: Sellbird la avvia entro un paio di minuti e può durare diversi minuti.')
  const setSignal = (code: string, status: 'confirmed' | 'rejected') =>
    act({ action: 'signals_set', codes: [code], status }, 'signals', status === 'confirmed' ? 'Segnale da attivare: Sellbird lo applica entro un paio di minuti.' : 'Segnale da escludere: Sellbird lo applica entro un paio di minuti.')

  // Le esclusioni si segnano qui, nella pagina, e si mandano tutte insieme: una richiesta sola, non una per azienda.
  const stage = (domain: string, add: boolean) =>
    setStaged((cur) => {
      const want = add ? 'add' : 'remove'
      const next = { ...cur }
      if (next[domain] === want) delete next[domain]
      else if (Object.keys(next).length >= MAX_BATCH) { toast.error(`Al massimo ${MAX_BATCH} modifiche per volta: applica queste e poi segna le altre.`); return cur }
      else next[domain] = want
      return next
    })
  const stageMany = (domains: string[], add: boolean) =>
    setStaged((cur) => {
      const next = { ...cur }
      let skipped = 0
      for (const d of domains) {
        if (Object.keys(next).length >= MAX_BATCH) { skipped++; continue }
        next[d] = add ? 'add' : 'remove'
      }
      if (skipped) toast.error(`Segnate le prime ${MAX_BATCH}: le altre ${skipped} dopo aver applicato.`)
      return next
    })
  const applyStaged = async () => {
    const changes = Object.entries(staged).map(([domain, action]) => ({ action, domain }))
    const adds = changes.filter((c) => c.action === 'add').length
    if (changes.length === 0) return
    const msg = `Applicare ${changes.length} ${changes.length === 1 ? 'modifica' : 'modifiche'} (${adds} da escludere, ${changes.length - adds} da riammettere)?\n\n` +
      'Le aziende escluse non riceveranno più nulla da Sellbird, nemmeno le email già approvate, e le loro bozze in coda verranno rifiutate. ' +
      'Si può annullare con «Riammetti», ma le bozze rifiutate non tornano.'
    if (!window.confirm(msg)) return
    const ok = await send('/api/outreach/exclusions', { changes }, 'exclusion', `${changes.length} modifiche mandate insieme: Sellbird le applica a momenti.`)
    if (ok) setStaged({})
  }
  // I domini di un gruppo già mandato e non ancora applicato da Sellbird.
  const waiting = useMemo(() => {
    const m: Record<string, 'add' | 'remove'> = {}
    for (const p of data?.pending ?? []) if (p.action === 'dnc_batch') for (const c of p.changes ?? []) m[c.domain] = c.action
    return m
  }, [data])

  const paused = data?.meta?.sendingPaused ?? null
  const sendingCommand = useMemo(() => data?.pending.find((p) => p.action === 'pause_sending' || p.action === 'resume_sending'), [data])

  const toggleSending = () => {
    const stop = paused === null
    const msg = stop
      ? 'Fermare tutti gli invii di Sellbird? Le email approvate restano in coda e non partono finché non riprendi.'
      : 'Riprendere gli invii? Sellbird invierà le email già approvate, nei suoi orari e nei suoi limiti giornalieri.'
    if (!window.confirm(msg)) return
    send('/api/outreach/sending', { action: stop ? 'pause' : 'resume' }, 'sending',
      stop ? 'Pausa registrata: Sellbird la applica entro pochi minuti.' : 'Ripresa registrata: Sellbird la applica entro pochi minuti.')
  }

  if (!currentUser) return null
  if (!isAdmin) return <p className="p-6 text-sm text-muted-foreground">Pagina riservata agli amministratori.</p>

  const minutes = data?.meta ? Math.round((Date.now() - new Date(data.meta.syncedAt).getTime()) / 60000) : null
  const stale = minutes === null || minutes > STALE_MINUTES
  const counts = data?.meta?.outboxCounts ?? {}
  const toReview = counts['pending_review'] ?? 0
  const goToDraft = (id: string) => { setTab('email'); setOpenId(id); setTimeout(() => document.getElementById(`email-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }

  return (
    <PaperPage wide={false}>
      <PaperHeader
        eyebrow="Ricerca clienti · prospezione con Sellbird"
        title={toReview > 0 ? `${toReview} ${toReview === 1 ? 'email da approvare' : 'email da approvare'}` : 'Nessuna email da approvare'}
        description="Prospezione via email con Sellbird. Nulla parte senza la tua approvazione."
        actions={<>
          {data?.meta && (
            <button className={btn} onClick={toggleSending} disabled={busy === 'sending' || !!sendingCommand}>
              {paused === null ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {sendingCommand ? 'In attesa di Sellbird' : paused === null ? 'Ferma gli invii' : 'Riprendi gli invii'}
            </button>
          )}
          <button className={btn} onClick={() => load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Aggiorna
          </button>
        </>}
      />

      {stale && (
        <div className="rounded-[14px] border border-[#F2DFA0] bg-[#FFF6D6] px-5 py-3 text-sm text-[#5C4700]">
          {minutes === null
            ? 'Sellbird non ha mai sincronizzato. Controlla che il ponte sia acceso sul server di Sellbird.'
            : `Ultima sincronizzazione ${minutes} minuti fa: Sellbird o il ponte potrebbero essere fermi. Le decisioni restano in coda finché non riparte.`}
        </div>
      )}
      {paused !== null && (
        <div className="rounded-[14px] border border-[#F0C9BE] bg-[#FBEFEB] px-5 py-3 text-sm text-[#8A2E1A]">
          Gli invii sono <strong>in pausa</strong> ({paused}). Le email approvate non partono finché non riprendi.
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="email">Email{toReview > 0 ? ` (${toReview})` : ''}</TabsTrigger>
          <TabsTrigger value="risposte">Risposte{data?.replies.length ? ` (${data.replies.length})` : ''}</TabsTrigger>
          <TabsTrigger value="contatti">Contatti{data?.contacts.length ? ` (${data.contacts.length})` : ''}</TabsTrigger>
          <TabsTrigger value="campagne">Campagne</TabsTrigger>
          <TabsTrigger value="segnali">Segnali</TabsTrigger>
          <TabsTrigger value="trova">Trova aziende</TabsTrigger>
          <TabsTrigger value="pipeline">Pipeline e uso</TabsTrigger>
        </TabsList>
        <TabsContent value="email" className="mt-4">
          <OutboxTab outbox={data?.outbox ?? []} companies={data?.companies ?? []} pending={data?.pending ?? []} busy={busy} decide={decide} openId={openId} setOpenId={setOpenId}
            staged={staged} waiting={waiting} stage={stage} stageMany={stageMany} clearStaged={() => setStaged({})}
            applyStaged={applyStaged} applying={busy === 'exclusion'} />
        </TabsContent>
        <TabsContent value="risposte" className="mt-4">
          <RepliesTab replies={data?.replies ?? []} outbox={data?.outbox ?? []} goToDraft={goToDraft} />
        </TabsContent>
        <TabsContent value="contatti" className="mt-4">
          <ContactsTab contacts={data?.contacts ?? []} />
        </TabsContent>
        <TabsContent value="campagne" className="mt-4">
          <CampaignsTab campaigns={data?.meta?.campaigns ?? []} />
        </TabsContent>
        <TabsContent value="segnali" className="mt-4">
          <SignalsTab signals={data?.meta?.signals ?? []} busy={busy === 'signals' || (data?.pending.some((p) => p.action === 'signals_set') ?? false)} setSignal={setSignal} />
        </TabsContent>
        <TabsContent value="trova" className="mt-4">
          <ActionsTab meta={data?.meta ?? null} actions={data?.actions ?? []} busy={busy} estimate={estimate} run={runDiscover} />
        </TabsContent>
        <TabsContent value="pipeline" className="mt-4">
          <PipelineTab stats={data?.meta?.stats ?? null} />
        </TabsContent>
      </Tabs>
    </PaperPage>
  )
}
