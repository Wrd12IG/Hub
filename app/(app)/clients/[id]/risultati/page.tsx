"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLayoutData } from "@/app/(app)/layout-context";
import { AreaClienteRisultati } from "@/components/area-cliente/risultati";

/** «I tuoi risultati» dell'area cliente. Lo staff ha la scheda: chi non è Cliente torna lì. */
export default function RisultatiClientePage() {
  const { currentUser, clientsById } = useLayoutData();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const isClient = currentUser?.role === "Cliente";
  useEffect(() => { if (currentUser && !isClient) router.replace(`/clients/${id}`); }, [currentUser, isClient, id, router]);
  if (!isClient) return null;
  return <AreaClienteRisultati clientId={id} clientName={clientsById[id]?.name} />;
}
