"use client"

import React from 'react'
import { Segmented } from '@/components/filter-bar'
import { PianoMarketing, type PianoVista } from '@/components/marketing-plan/piano-marketing'

/** Area cliente › Piano marketing: il concessionario vede il piano dell'anno e compila i risultati (lead, appuntamenti, vendite). */
export default function ClientPianoMarketingPage({ params }: { params: { id: string } }) {
  const [vista, setVista] = React.useState<PianoVista>('piano')
  return (
    <div className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 xl:px-8">
      <header className="flex flex-col gap-1.5">
        <span className="text-[13px] text-[#77746B]">Piano marketing</span>
        <h1 className="text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">Cosa facciamo, quanto spendiamo, cosa rende</h1>
        <p className="max-w-3xl text-sm text-[#5A5850]">Per ogni attività del piano scrivi i lead ricevuti, gli appuntamenti e le vendite: si salvano da soli e li vediamo anche noi.</p>
      </header>
      <Segmented options={[{ value: 'piano', label: 'Attività e risultati' }, { value: 'riepilogo', label: 'Riepilogo' }, { value: 'eventi', label: 'Eventi' }]} value={vista} onChange={(v) => setVista(v as PianoVista)} />
      <PianoMarketing clientId={params.id} vista={vista} cliente />
    </div>
  )
}
