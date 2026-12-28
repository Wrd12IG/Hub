'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Loader2, RotateCw } from 'lucide-react';
import { loadingMessage, SKELETON_SELECTOR } from '@/lib/scheda-caricamento';
import { SchedaEmbedProvider } from '@/components/scheda-embed';

/*
 * Le pagine di dettaglio del cliente (Meta Ads, Google Ads, social, GA4, …) mostrate dentro la scheda cliente come
 * sotto-schede, invece di mandare alle pagine vecchie. Si caricano solo quando le apri. Ricevono l'id del cliente come
 * le loro pagine (useParams vale anche qui: la scheda è /clienti/[id]).
 */

// Mentre arriva il codice della pagina: un blocco grigio, così la nota «Sto caricando…» sopra si vede già.
const loading = () => <div className="animate-pulse h-48 rounded-xl bg-[#ECE9E1]" />;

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
    'audit-seo': dynamic(() => import('@/app/(app)/clients/[id]/audit-seo/page'), { ssr: false, loading }),
    'audit-ads': dynamic(() => import('@/app/(app)/clients/[id]/audit-ads/page'), { ssr: false, loading }),
    'dealer-kpi': dynamic(() => import('@/app/(app)/clients/[id]/dealer-kpi/page'), { ssr: false, loading }),
    scheda: dynamic(() => import('@/app/(app)/clients/[id]/scheda/page'), { ssr: false, loading }),
} as const;

export type SchedaPagina = keyof typeof PAGES;

function LoadingNote({ label, seconds, onRetry }: { label: string; seconds: number; onRetry?: () => void }) {
    const m = loadingMessage(label, seconds);
    return (
        <div role="status" aria-live="polite"
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${m.slow ? 'border-[#FFD21F] bg-[#FFF8DC]' : 'border-[#DEDAD0] bg-white'}`}>
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#8A6A00]" aria-hidden />
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#0F0F0D]">{m.title}</p>
                <p className="text-xs text-[#5A5850]">{m.detail}</p>
            </div>
            {m.slow && onRetry && (
                <button type="button" onClick={onRetry}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA]">
                    <RotateCw className="h-3.5 w-3.5" aria-hidden />Riprova
                </button>
            )}
        </div>
    );
}

export function SchedaPaginaView({ page, clientId, label }: { page: SchedaPagina; clientId: string; label?: string }) {
    const Page = PAGES[page] as React.ComponentType<{ params: { id: string } }>;
    const box = React.useRef<HTMLDivElement>(null);
    const [attempt, setAttempt] = React.useState(0);
    const [waiting, setWaiting] = React.useState(true);
    const [seconds, setSeconds] = React.useState(0);

    // La pagina dentro mostra solo scheletri grigi mentre carica: li guardiamo e, finché ci sono, diciamo che sta caricando.
    React.useEffect(() => {
        const el = box.current;
        if (!el) return;
        // Contano solo i blocchi grandi: i pallini che lampeggiano («live») non sono un caricamento.
        const check = () => setWaiting(
            Array.from(el.querySelectorAll<HTMLElement>(SKELETON_SELECTOR)).some((n) => n.offsetWidth >= 40 && n.offsetHeight >= 8)
            || el.textContent?.trim() === '',
        );
        check();
        const obs = new MutationObserver(check);
        obs.observe(el, { childList: true, subtree: true, characterData: true });
        return () => obs.disconnect();
    }, [page, clientId, attempt]);

    React.useEffect(() => {
        setSeconds(0);
        if (!waiting) return;
        const t = setInterval(() => setSeconds((s) => s + 1), 1000);
        return () => clearInterval(t);
    }, [waiting, page, attempt]);

    return (
        <div className="flex min-w-0 flex-col gap-4">
            {waiting && <LoadingNote label={label ?? 'questa pagina'} seconds={seconds} onRetry={() => setAttempt((a) => a + 1)} />}
            <div ref={box} className={waiting ? 'min-w-0 opacity-60' : 'min-w-0'}>
                <SchedaEmbedProvider><Page key={attempt} params={{ id: clientId }} /></SchedaEmbedProvider>
            </div>
        </div>
    );
}
