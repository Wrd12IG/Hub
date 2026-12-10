"use client"

import React from 'react'
import { ClientBriefsView } from '@/components/client-briefs-view'
import { BriefsPageContent } from '@/components/briefs-page-content'
import { useLayoutData } from '@/app/(app)/layout-context'

/** Il cliente richiede una lavorazione e vede lo stato delle sue richieste. Lo staff (anche dentro la scheda cliente) vede i brief di quel cliente. */
export default function ClientBriefsPage({ params }: { params: { id: string } }) {
  const { currentUser, isLoadingLayout } = useLayoutData()
  if (isLoadingLayout || !currentUser) return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Caricamento…</div>
  if (currentUser.role === 'Cliente') return <ClientBriefsView clientId={params.id} />
  return <BriefsPageContent clienteFisso={params.id} />
}
