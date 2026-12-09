'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

/*
 * Le pagine di dettaglio del cliente (Meta Ads, Google Ads, social, GA4, …) mostrate dentro la scheda cliente come
 * sotto-schede, invece di mandare alle pagine vecchie. Si caricano solo quando le apri. Ricevono l'id del cliente come
 * le loro pagine (useParams vale anche qui: la scheda è /clienti/[id]).
 */

const loading = () => <p className="flex items-center gap-2 py-6 text-sm text-[#5F626B]"><Loader2 className="h-4 w-4 animate-spin" />Carico…</p>;
const opt = { ssr: false, loading };

const PAGES = {
    'meta-ads': dynamic(() => import('@/app/(app)/clients/[id]/meta-ads/page'), opt),
    'google-ads': dynamic(() => import('@/app/(app)/clients/[id]/google-ads/page'), opt),
    'ads-automation': dynamic(() => import('@/app/(app)/clients/[id]/ads-automation/page'), opt),
    instagram: dynamic(() => import('@/app/(app)/clients/[id]/instagram/page'), opt),
    facebook: dynamic(() => import('@/app/(app)/clients/[id]/facebook/page'), opt),
    linkedin: dynamic(() => import('@/app/(app)/clients/[id]/linkedin/page'), opt),
    tiktok: dynamic(() => import('@/app/(app)/clients/[id]/tiktok/page'), opt),
    youtube: dynamic(() => import('@/app/(app)/clients/[id]/youtube/page'), opt),
    gbp: dynamic(() => import('@/app/(app)/clients/[id]/gbp/page'), opt),
    ga4: dynamic(() => import('@/app/(app)/clients/[id]/ga4/page'), opt),
    'search-console': dynamic(() => import('@/app/(app)/clients/[id]/search-console/page'), opt),
    'site-monitor': dynamic(() => import('@/app/(app)/clients/[id]/site-monitor/page'), opt),
    klaviyo: dynamic(() => import('@/app/(app)/clients/[id]/klaviyo/page'), opt),
    awin: dynamic(() => import('@/app/(app)/clients/[id]/awin/page'), opt),
    'ped-plan': dynamic(() => import('@/app/(app)/clients/[id]/ped-plan/page'), opt),
    creative: dynamic(() => import('@/app/(app)/clients/[id]/creative/page'), opt),
    briefs: dynamic(() => import('@/app/(app)/clients/[id]/briefs/page'), opt),
    'dealer-kpi': dynamic(() => import('@/app/(app)/clients/[id]/dealer-kpi/page'), opt),
    scheda: dynamic(() => import('@/app/(app)/clients/[id]/scheda/page'), opt),
} as const;

export type SchedaPagina = keyof typeof PAGES;

export function SchedaPaginaView({ page, clientId }: { page: SchedaPagina; clientId: string }) {
    const Page = PAGES[page] as React.ComponentType<{ params: { id: string } }>;
    return <div className="min-w-0"><Page params={{ id: clientId }} /></div>;
}
