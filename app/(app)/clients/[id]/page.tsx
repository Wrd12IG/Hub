"use client";

import { useParams } from "next/navigation";
import { useLayoutData } from "@/app/(app)/layout-context";
import { AreaClienteHome } from "@/components/area-cliente/home";
import { ClientDetailView } from "./client-detail-view";

/**
 * La scheda classica del cliente. Il contenuto sta in client-detail-view.tsx, che la nuova scheda (/clienti/[id]) riusa a pezzi.
 * L'accesso «Cliente» (e l'anteprima «Vedi come il cliente») vede invece la home della sua area; i risultati sono in /risultati.
 */
export default function ClientDetailPage() {
  const { currentUser, clientsById } = useLayoutData();
  const { id } = useParams<{ id: string }>();
  if (currentUser?.role === "Cliente") return <AreaClienteHome clientId={id} clientName={clientsById[id]?.name} />;
  return <ClientDetailView />;
}
