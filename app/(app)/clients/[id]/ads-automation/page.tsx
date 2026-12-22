"use client"

import React from 'react'
import { PaperSection } from '@/components/paper'

/**
 * Automazioni Ads del cliente.
 *
 * Questa pagina mostrava interruttori, «stato del motore» e un registro di interventi INVENTATI (nessuno script girava davvero:
 * erano valori scritti nel codice, compresi budget abbassati e ad set messi in pausa). Ora dice com'è: nessuna automazione attiva,
 * e l'elenco di quelle previste. Quando una partirà davvero, avrà qui il suo stato letto dal server.
 */
const PREVISTE: Array<{ piattaforma: string; nome: string; cosa: string }> = [
  { piattaforma: 'Google Ads', nome: 'Ottimizzazione offerte Shopping', cosa: 'Adeguare le offerte CPC in base al ROAS obiettivo.' },
  { piattaforma: 'Google Ads', nome: 'Controllo Performance Max', cosa: 'Segnalare la spesa su reti che non rendono.' },
  { piattaforma: 'Google Ads', nome: 'Parole chiave negative', cosa: 'Proporre i termini di ricerca da escludere.' },
  { piattaforma: 'Meta Ads', nome: 'Controllo del ritmo di spesa', cosa: 'Avvisare se la spesa va oltre il previsto per il mese.' },
  { piattaforma: 'Meta Ads', nome: 'Soglia sul costo per risultato', cosa: 'Avvisare quando un gruppo di inserzioni supera il costo massimo.' },
]

export default function AdsAutomationPage() {
  return (
    <div className="flex flex-col gap-6">
      <PaperSection
        title="Automazioni delle campagne"
        description="Nessuna automazione è attiva su questo cliente: le campagne si gestiscono a mano. Qui sotto quelle previste."
      >
        <ul>
          {PREVISTE.map((a) => (
            <li key={a.nome} className="flex items-start justify-between gap-4 border-t border-[#ECE9E1] py-3 first:border-t-0">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#0F0F0D]">{a.nome}</span>
                <span className="block text-[13px] text-[#5A5850]">{a.cosa}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-[12px] text-[#77746B]">{a.piattaforma}</span>
                <span className="rounded-full bg-[#F3F1EA] px-2 py-0.5 text-[12px] font-semibold text-[#5A5850]">Non attiva</span>
              </span>
            </li>
          ))}
        </ul>
      </PaperSection>
      <p className="text-[13px] text-[#77746B]">Le automazioni, quando partiranno, segnaleranno e proporranno: i budget delle campagne non vengono cambiati in automatico.</p>
    </div>
  )
}
