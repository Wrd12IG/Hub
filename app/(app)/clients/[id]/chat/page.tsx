"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLayoutData } from "@/app/(app)/layout-context";
import { AreaClienteChat } from "@/components/area-cliente/chat";

/** La chat del cliente con il team. Lo staff risponde dalla pagina Chat: chi non è Cliente ci viene mandato. */
export default function ChatClientePage() {
  const { currentUser } = useLayoutData();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const isClient = currentUser?.role === "Cliente";
  useEffect(() => { if (currentUser && !isClient) router.replace(`/chat?conversationId=clientchat-${id}`); }, [currentUser, isClient, id, router]);
  if (!isClient) return null;
  return <AreaClienteChat clientId={id} />;
}
