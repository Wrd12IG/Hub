"use client"

import React, { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { Check, Copy, Loader2, RefreshCw, X } from 'lucide-react'
import { PaperSection } from '@/components/paper'
import { Switch } from '@/components/ui/switch'
import { useAuthFetch } from '@/hooks/useAuthFetch'
import { AUTOMATIONS, type AlertItem, type AutomationKey, type AutomationParams } from '@/lib/ads-automation/rules'

/**
 * Automazioni delle campagne del cliente (lib/ads-automation): si accendono qui, girano ogni mattina e lasciano avvisi
 * e proposte. Nessuna modifica agli account pubblicitari: budget e offerte restano a mano.
 */
interface Config { enabled: boolean; params: AutomationParams; updatedByName?: string; lastRun?: { at: string; status: string; message: string } | null }
interface Alert { id: string; key: AutomationKey; at: string; title: string; detail: string; items: AlertItem[]; status: 'nuovo' | 'visto' }

const pill = 'inline-flex items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA] disabled:opacity-50'
const field = 'h-8 w-28 rounded-lg border border-[#DEDAD0] bg-white px-2 text-sm tabular-nums'
const when = (iso?: string) => iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const STATUS_CLS: Record<string, string> = { ok: 'text-[#1F8A5B]', avviso: 'text-[#8A6A00]', errore: 'text-[#C4442A]', saltata: 'text-[#77746B]' }

export default function AdsAutomationPage() {
  const { id } = useParams() as { id: string }
  const { authFetch } = useAuthFetch()
  const [configs, setConfigs] = useState<Record<string, Config>>({})
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [drafts, setDrafts] = useState<Record<string, AutomationParams>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/clients/${id}/ads-automation`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setConfigs(json.configs ?? {})
      setAlerts(json.alerts ?? [])
      setDrafts(Object.fromEntries(Object.entries(json.configs ?? {}).map(([k, c]) => [k, { ...(c as Config).params }])))
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setLoading(false) }
  }, [authFetch, id])
  useEffect(() => { load() }, [load])

  const save = async (key: AutomationKey, enabled: boolean) => {
    setBusy(`save-${key}`)
    try {
      const res = await authFetch(`/api/clients/${id}/ads-automation`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, enabled, params: drafts[key] ?? {} }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      setConfigs(json.configs ?? {})
      toast.success(enabled ? 'Automazione accesa: gira ogni mattina.' : 'Automazione spenta.')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }
  const runNow = async (key: AutomationKey) => {
    setBusy(`run-${key}`)
    try {
      const res = await authFetch(`/api/clients/${id}/ads-automation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `Il server ha risposto ${res.status}.`)
      const r = json.results?.[0]
      if (r) (r.status === 'errore' ? toast.error : r.status === 'avviso' ? toast.warning : toast.success)(r.message)
      await load()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') } finally { setBusy(null) }
  }
  const decide = async (alert: Alert, item: number, status: 'approvata' | 'scartata' | 'proposta') => {
    setAlerts((as) => as.map((a) => a.id === alert.id ? { ...a, status: 'visto', items: a.items.map((it, i) => i === item ? { ...it, status } : it) } : a))
    const res = await authFetch(`/api/clients/${id}/ads-automation`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alertId: alert.id, item, status }) })
    if (!res.ok) { toast.error('Non sono riuscito a salvare la scelta.'); load() }
  }
  const markSeen = async (alert: Alert) => {
    setAlerts((as) => as.map((a) => a.id === alert.id ? { ...a, status: 'visto' } : a))
    await authFetch(`/api/clients/${id}/ads-automation`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alertId: alert.id, status: 'visto' }) })
  }
  const copyApproved = async (alert: Alert) => {
    const terms = alert.items.filter((i) => i.status === 'approvata').map((i) => `[${i.label}]`)
    if (!terms.length) { toast.info('Nessun termine approvato.'); return }
    await navigator.clipboard.writeText(terms.join('\n'))
    toast.success(`${terms.length} ${terms.length === 1 ? 'parola copiata' : 'parole copiate'} (corrispondenza esatta): incollale tra le parole chiave negative in Google Ads.`)
  }
  const setParam = (key: string, p: keyof AutomationParams, v: string) => setDrafts((d) => ({ ...d, [key]: { ...(d[key] ?? {}), [p]: v === '' ? null : Number(v.replace(',', '.')) } }))

  if (loading) return <div className="flex items-center gap-2 p-6 text-sm text-[#5A5850]"><Loader2 className="h-4 w-4 animate-spin" /> Carico le automazioni…</div>
  const on = AUTOMATIONS.filter((a) => configs[a.key]?.enabled).length

  return (
    <div className="flex flex-col gap-6">
      <PaperSection
        title="Automazioni delle campagne"
        description={on ? `${on} ${on === 1 ? 'automazione accesa' : 'automazioni accese'}: girano ogni mattina e lasciano qui sotto avvisi e proposte. Chi le accende riceve una notifica.` : 'Accendi quelle che servono: girano ogni mattina e lasciano qui sotto avvisi e proposte. Chi le accende riceve una notifica.'}
      >
        <ul>
          {AUTOMATIONS.map((a) => {
            const c = configs[a.key]
            const d = drafts[a.key] ?? {}
            const val = (p: keyof AutomationParams) => d[p] === null || d[p] === undefined ? '' : String(d[p])
            const norm = (x: AutomationParams = {}) => JSON.stringify([x.maxCpa ?? null, x.monthlyGoogle ?? null, x.monthlyMeta ?? null, x.tolerance ?? null])
            const dirty = norm(c?.params) !== norm(d)
            return (
              <li key={a.key} className="flex flex-col gap-2 border-t border-[#ECE9E1] py-3.5 first:border-t-0">
                <div className="flex items-start justify-between gap-4">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#0F0F0D]">{a.name} <span className="ml-1 text-[12px] font-normal text-[#77746B]">{a.key === 'pacing' ? 'Google Ads e Meta Ads' : a.platform}</span></span>
                    <span className="block text-[13px] text-[#5A5850]">{a.what}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {busy === `save-${a.key}` && <Loader2 className="h-4 w-4 animate-spin text-[#77746B]" />}
                    <span className="text-[12px] font-semibold text-[#5A5850]">{c?.enabled ? 'Attiva' : 'Non attiva'}</span>
                    <Switch checked={!!c?.enabled} disabled={busy !== null} onCheckedChange={(v) => save(a.key, v)} aria-label={`Accendi ${a.name}`} />
                  </span>
                </div>
                {(a.key === 'meta-cpa' || a.key === 'pacing') && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-[#5A5850]">
                    {a.key === 'meta-cpa' && <label className="flex items-center gap-2">Costo massimo per risultato <input className={field} inputMode="decimal" placeholder="es. 25" value={val('maxCpa')} onChange={(e) => setParam(a.key, 'maxCpa', e.target.value)} /> €</label>}
                    {a.key === 'pacing' && <>
                      <label className="flex items-center gap-2">Google Ads nel mese <input className={field} inputMode="decimal" placeholder="es. 1500" value={val('monthlyGoogle')} onChange={(e) => setParam(a.key, 'monthlyGoogle', e.target.value)} /> €</label>
                      <label className="flex items-center gap-2">Meta Ads nel mese <input className={field} inputMode="decimal" placeholder="es. 1000" value={val('monthlyMeta')} onChange={(e) => setParam(a.key, 'monthlyMeta', e.target.value)} /> €</label>
                      <label className="flex items-center gap-2">Margine <input className={`${field} w-16`} inputMode="decimal" placeholder="10" value={val('tolerance')} onChange={(e) => setParam(a.key, 'tolerance', e.target.value)} /> %</label>
                    </>}
                    {dirty && <button className={pill} disabled={busy !== null} onClick={() => save(a.key, !!c?.enabled)}>Salva</button>}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#77746B]">
                  {c?.lastRun ? <span>Ultimo controllo {when(c.lastRun.at)}: <span className={STATUS_CLS[c.lastRun.status] ?? ''}>{c.lastRun.message}</span></span> : <span>Mai controllato.</span>}
                  <button className={pill} disabled={busy !== null} onClick={() => runNow(a.key)}>{busy === `run-${a.key}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Controlla ora</button>
                </div>
              </li>
            )
          })}
          <li className="flex items-start justify-between gap-4 border-t border-[#ECE9E1] py-3.5">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[#0F0F0D]">Ottimizzazione offerte Shopping <span className="ml-1 text-[12px] font-normal text-[#77746B]">Google Ads</span></span>
              <span className="block text-[13px] text-[#5A5850]">Proposte sulle offerte CPC in base al ROAS obiettivo, solo per i clienti con campagne Shopping.</span>
            </span>
            <span className="shrink-0 rounded-full bg-[#F3F1EA] px-2 py-0.5 text-[12px] font-semibold text-[#5A5850]">Non ancora disponibile</span>
          </li>
        </ul>
      </PaperSection>

      <PaperSection title="Avvisi e proposte" description="Gli ultimi 30. Una proposta approvata va poi aggiunta a mano in Google Ads: qui non si modifica niente." flush>
        {alerts.length === 0 ? <p className="px-5 py-4 text-sm text-[#5A5850]">Ancora nessun avviso.</p> : (
          <ul className="divide-y divide-[#ECE9E1]">
            {alerts.map((al) => {
              const def = AUTOMATIONS.find((a) => a.key === al.key)
              const proposals = al.items.some((i) => i.status)
              return (
                <li key={al.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[12px] text-[#77746B]">{def?.name} · {when(al.at)}{al.status === 'nuovo' && <span className="ml-2 rounded-full bg-[#FFD21F] px-1.5 py-0.5 text-[11px] font-semibold text-[#0F0F0D]">Nuovo</span>}</p>
                      <p className="text-sm font-semibold text-[#0F0F0D]">{al.title}</p>
                      <p className="max-w-3xl text-[13px] text-[#5A5850]">{al.detail}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {proposals && <button className={pill} onClick={() => copyApproved(al)}><Copy className="h-3.5 w-3.5" /> Copia le approvate</button>}
                      {al.status === 'nuovo' && !proposals && <button className={pill} onClick={() => markSeen(al)}><Check className="h-3.5 w-3.5" /> Visto</button>}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {al.items.map((it, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-[#FAF9F5] px-3 py-1.5 text-[13px]">
                        <span className="min-w-0">
                          <span className={`font-semibold ${it.status === 'scartata' ? 'text-[#77746B] line-through' : 'text-[#0F0F0D]'}`}>{it.label}</span>
                          <span className="text-[#5A5850]"> · {it.detail}</span>
                          {it.campaign && it.campaign !== it.label && !it.label.startsWith(it.campaign) && <span className="text-[#77746B]"> · {it.campaign}</span>}
                        </span>
                        {it.status && (
                          <span className="flex shrink-0 items-center gap-1.5">
                            {it.status === 'proposta' ? <>
                              <button className={pill} onClick={() => decide(al, i, 'approvata')}><Check className="h-3.5 w-3.5" /> Approva</button>
                              <button className={pill} onClick={() => decide(al, i, 'scartata')}><X className="h-3.5 w-3.5" /> Scarta</button>
                            </> : <>
                              <span className={`text-[12px] font-semibold ${it.status === 'approvata' ? 'text-[#1F8A5B]' : 'text-[#77746B]'}`}>{it.status === 'approvata' ? 'Approvata' : 'Scartata'}</span>
                              <button className="text-[12px] text-[#77746B] underline-offset-2 hover:underline" onClick={() => decide(al, i, 'proposta')}>Annulla</button>
                            </>}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ul>
        )}
      </PaperSection>
      <p className="text-[13px] text-[#77746B]">Le automazioni segnalano e propongono: budget, offerte e stato delle campagne non vengono mai cambiati in automatico.</p>
    </div>
  )
}
