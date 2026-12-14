"use client"

import React from 'react'
import Link from 'next/link'
import { useLayoutData } from '@/app/(app)/layout-context'
import { ConsegneCliente } from '@/components/area-cliente/consegne'
import { CONSEGNE_VISIBILI_AI_CLIENTI } from '@/lib/brief-flow'

/** Area cliente › Consegne (lib/brief-flow.ts). Finché è in prova la apre solo lo staff, con «Vedi come il cliente». */
export default function ClientConsegnePage({ params }: { params: { id: string } }) {
  const { currentUser, isLoadingLayout, anteprimaCliente } = useLayoutData()
  if (isLoadingLayout || !currentUser) return <div className="flex h-64 items-center justify-center text-sm text-[#77746B]">Caricamento…</div>
  const isClient = currentUser.role === 'Cliente'
  if (isClient && !CONSEGNE_VISIBILI_AI_CLIENTI && !anteprimaCliente) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center text-sm text-[#5A5850]">
        Questa pagina non è ancora disponibile. <Link href={`/clients/${params.id}`} className="font-semibold text-[#8A6A00] hover:underline">Torna alla home</Link>
      </div>
    )
  }
  return <ConsegneCliente clientId={params.id} prova={!CONSEGNE_VISIBILI_AI_CLIENTI} />
}
