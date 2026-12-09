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

const PAGES = {
    'meta-ads': dynamic(() => import('@/app/(app)/clients/[id]/meta-ads/page'), { ssr: false, loading }),
    'google-ads': dynamic(() => import('@/app/(app)/clients/[id]/google-ads/page'), { ssr: false, loading }),
    'ads-automation': dynamic(() => import('@/app/(app)/clients/[id]/ads-automation/page'), { ssr: false, loading }),
    instagram: dynamic(() => import('@/app/(app)/clients/[id]/instagram/page'), { ssr: false, loading }),
    facebook: dynamic(() => import('@/app/(app)/clients/[id]/facebook/page'), { ssr: false, loading }),
    linkedin: dynamic(() => import('@/app/(app)/clients/[id]/linkedin/page'), { ssr: false, loading }),
    tiktok: dynamic(() => import('@/app/(app)/clients/[id]/tiktok/page'), { ssr: false, loading }),
    youtube: dynamic(() => import('@/app/(app)/clients/[id]/youtube/page'), { ssr: false, loading }),
    gbp: dynamic(() => import('@/app/(app)/clients/[id]/gbp/page'), { ssr: false, loading }),
    ga4: dynamic(() => import('@/app/(app)/clients/[id]/ga4/page'), { ssr: false, loading }),
    'search-console': dynamic(() => import('@/app/(app)/clients/[id]/search-console/page'), { ssr: false, loading }),
    'site-monitor': dynamic(() => import('@/app/(app)/clients/[id]/site-monitor/page'), { ssr: false, loading }),
    klaviyo: dynamic(() => import('@/app/(app)/clients/[id]/klaviyo/page'), { ssr: false, loading }),
    awin: dynamic(() => import('@/app/(app)/clients/[id]/awin/page'), { ssr: false, loading }),
    'ped-plan': dynamic(() => import('@/app/(app)/clients/[id]/ped-plan/page'), { ssr: false, loading }),
    creative: dynamic(() => import('@/app/(app)/clients/[id]/creative/page'), { ssr: false, loading }),
    briefs: dynamic(() => import('@/app/(app)/clients/[id]/briefs/page'), { ssr: false, loading }),
    'dealer-kpi': dynamic(() => import('@/app/(app)/clients/[id]/dealer-kpi/page'), { ssr: false, loading }),
    scheda: dynamic(() => import('@/app/(app)/clients/[id]/scheda/page'), { ssr: false, loading }),
} as const;

export type SchedaPagina = keyof typeof PAGES;

export function SchedaPaginaView({ page, clientId }: { page: SchedaPagina; clientId: string }) {
    const Page = PAGES[page] as React.ComponentType<{ params: { id: string } }>;
    return <div className="min-w-0"><Page params={{ id: clientId }} /></div>;
}
