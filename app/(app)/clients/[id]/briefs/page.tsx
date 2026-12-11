"use client"

import React, { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ClientBriefsView } from '@/components/client-briefs-view'
import { BriefsPageContent } from '@/components/briefs-page-content'
import { useLayoutData } from '@/app/(app)/layout-context'
import { useInScheda } from '@/components/scheda-embed'

/**
 * Il cliente chiede una lavorazione e vede le sue richieste. Lo staff vede i brief di quel cliente dentro la scheda nuova:
 * se arriva qui da un vecchio link (o uscendo dall'anteprima cliente) lo si porta lì.
 */
export default function ClientBriefsPage({ params }: { params: { id: string } }) {
  const { currentUser, isLoadingLayout } = useLayoutData()
  const inScheda = useInScheda()
  const router = useRouter()
  const isClient = currentUser?.role === 'Cliente'

  useEffect(() => {
    if (!isLoadingLayout && currentUser && !isClient && !inScheda) router.replace(`/clienti/${params.id}?sezione=contenuti&vista=brief`)
  }, [isLoadingLayout, currentUser, isClient, inScheda, router, params.id])

  if (isLoadingLayout || !currentUser) return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Caricamento…</div>
  if (isClient) return <ClientBriefsView clientId={params.id} />
  if (!inScheda) return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Apro la scheda del cliente…</div>
  return <BriefsPageContent clienteFisso={params.id} />
}
