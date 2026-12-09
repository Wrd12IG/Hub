"use client";

import { ClientDetailView } from "./client-detail-view";

/** La scheda classica del cliente. Il contenuto sta in client-detail-view.tsx, che la nuova scheda (/clienti/[id]) riusa a pezzi. */
export default function ClientDetailPage() {
  return <ClientDetailView />;
}
