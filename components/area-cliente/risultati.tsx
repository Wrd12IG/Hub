'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarCheck, FileDown, MessageSquareText, MoveDown, MoveUp } from 'lucide-react';
import { useMarketingReport } from '@/hooks/use-marketing-report';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useClientTodo } from '@/hooks/use-client-todo';
import { PlatformPanels } from '@/components/platform-panels';
import { Spiega } from '@/components/spiega';
import { canaliCliente, formatNumero, mesiCommento, variazione, type Canale, type Numero } from '@/lib/area-cliente';
import { monthLabel } from '@/lib/monthly-comment';
import { useLayoutData } from '@/app/(app)/layout-context';
import { CaricaLead } from '@/components/area-cliente/carica-lead';
import type { PlatformKey } from '@/lib/report-metrics';
import { cn } from '@/lib/utils';

/*
 * «I tuoi risultati»: la pagina principale dell'accesso Cliente, nello stile nuovo. In alto il commento dell'agenzia,
 * poi i numeri principali per canale (ognuno con la sua spesa), poi piattaforma per piattaforma. Niente indicatori
 * interni (salute del cliente, avvisi), niente tabelle tecniche.
 */

const PERIODI = [7, 30, 90] as const;
const PIATTAFORME: PlatformKey[] = ['facebook', 'google_ads', 'ga4', 'searchconsole', 'gbp', 'instagram', 'facebook_page', 'linkedin_organic', 'tiktok', 'youtube', 'klaviyo', 'awin'];
const card = 'rounded-2xl border border-[#DEDAD0] bg-white';

function Variazione({ n, days }: { n: Numero; days: number }) {
    const v = variazione(n);
    if (v === null) return <span className="text-xs text-[#77746B]">nessun confronto</span>;
    const piatta = Math.abs(v) < 2;
    const Icon = v > 0 ? MoveUp : MoveDown;
    return (
        <span className="text-xs text-[#5A5850]" title={`Nei ${days} giorni prima: ${formatNumero(n.previous, n.unit)}`}>
            {!piatta && <Icon className="mr-0.5 inline h-3 w-3 align-[-1px]" aria-hidden />}
            {piatta ? 'come prima' : `${Math.abs(v).toLocaleString('it-IT', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 })}%`}
            <span className="text-[#77746B]"> · prima {formatNumero(n.previous, n.unit)}</span>
        </span>
    );
}

function CanaleCard({ c, days }: { c: Canale; days: number }) {
    return (
        <section aria-label={c.titolo} className={cn(card, 'flex flex-col gap-4 p-5')}>
            <div>
                <h3 className="text-[15px] font-semibold text-[#0F0F0D]">{c.titolo}</h3>
                <p className="text-xs text-[#77746B]">{c.descrizione}</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
                {c.numeri.map((n) => (
                    <div key={n.label} className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex min-w-0 items-center gap-1 text-xs text-[#5A5850]"><span className="truncate">{n.label}</span><Spiega label={n.label} /></span>
                        <span className="text-[22px] font-semibold leading-tight tracking-tight text-[#0F0F0D] tabular-nums">{formatNumero(n.value, n.unit)}</span>
                        <Variazione n={n} days={days} />
                    </div>
                ))}
            </div>
        </section>
    );
}

export function Commento({ clientId }: { clientId: string }) {
    const { authFetch } = useAuthFetch();
    const [c, setC] = useState<{ month: string; text: string } | null>(null);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            for (const month of mesiCommento()) {
                try {
                    const r = await authFetch(`/api/clients/${clientId}/comments?month=${month}`);
                    const d = r.ok ? await r.json() : null;
                    if (d?.text?.trim()) { if (!cancelled) setC({ month, text: d.text.trim() }); return; }
                } catch { /* si prova il mese dopo */ }
            }
        })();
        return () => { cancelled = true; };
    }, [clientId, authFetch]);
    if (!c) return null;
    return (
        <section className={cn(card, 'p-5 sm:p-6')}>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#8A6A00]"><MessageSquareText className="h-4 w-4" aria-hidden />Il commento del team · {monthLabel(c.month)}</h2>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[#0F0F0D]">{c.text}</p>
        </section>
    );
}

export function DaFare({ clientId }: { clientId: string }) {
    const { toApprove } = useClientTodo(clientId);
    if (!toApprove) return null;
    return (
        <Link href={`/clients/${clientId}/editorial-plan`} className="flex items-center gap-4 rounded-2xl border border-[#FFD21F] bg-[#FFF8DC] p-4 hover:bg-[#FFF3C4]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD21F] text-[#0F0F0D]"><CalendarCheck className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-xs text-[#5A5850]">Cosa devi fare tu</span>
                <span className="block font-semibold text-[#0F0F0D]">{toApprove === 1 ? 'Hai 1 contenuto da approvare' : `Hai ${toApprove} contenuti da approvare`}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#0F0F0D]">Guarda <ArrowRight className="h-4 w-4" aria-hidden /></span>
        </Link>
    );
}

export function AreaClienteRisultati({ clientId, clientName }: { clientId: string; clientName?: string }) {
    const [days, setDays] = useState<number>(30);
    const report = useMarketingReport(clientId, days, 'prev_period', true);
    const canali = canaliCliente(report.platforms);
    // Concessionari: il CSV dei lead del gestionale lo può caricare il cliente stesso
    const { clientsById } = useLayoutData();
    const isDealer = (clientsById[clientId] as { kpiProfile?: string } | undefined)?.kpiProfile === 'auto';

    return (
        <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8 xl:px-12">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#0F0F0D]">I tuoi risultati</h1>
                    <p className="mt-1 text-sm text-[#5A5850]">{clientName ? `${clientName} · ` : ''}ultimi {days} giorni, confrontati con i {days} giorni prima</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]" role="group" aria-label="Periodo">
                        {PERIODI.map((d) => (
                            <button key={d} type="button" onClick={() => setDays(d)} aria-pressed={days === d}
                                className={cn('rounded-full px-3 py-1 text-[13px] font-semibold', days === d ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>{d} giorni</button>
                        ))}
                    </div>
                    <Link href={`/report-pdf/${clientId}`} className="inline-flex items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA]">
                        <FileDown className="h-4 w-4" aria-hidden />Scarica il PDF
                    </Link>
                </div>
            </header>

            {isDealer && <CaricaLead clientId={clientId} />}

            <section className="flex flex-col gap-3">
                <h2 className="text-base font-semibold text-[#0F0F0D]">In sintesi</h2>
                {report.loading && !report.platforms ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{[0, 1].map((i) => <div key={i} className={cn(card, 'h-40 animate-pulse bg-[#FAF9F5]')} />)}</div>
                ) : canali.length === 0 ? (
                    <p className={cn(card, 'p-5 text-sm text-[#5A5850]')}>Per questo periodo non ci sono ancora numeri da mostrare.</p>
                ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{canali.map((c) => <CanaleCard key={c.id} c={c} days={days} />)}</div>
                )}
            </section>

            <section className="flex flex-col gap-3">
                <div>
                    <h2 className="text-base font-semibold text-[#0F0F0D]">Piattaforma per piattaforma</h2>
                    <p className="text-xs text-[#77746B]">Tocca la «i» accanto a una voce per sapere cosa misura.</p>
                </div>
                <PlatformPanels clientId={clientId} platforms={PIATTAFORME} report={report} days={days} forClient />
            </section>

            <footer className={cn(card, 'flex flex-wrap items-center justify-between gap-3 p-5')}>
                <p className="text-sm text-[#5A5850]">Ti serve qualcosa di nuovo? Un video, una promo, una pagina del sito…</p>
                <Link href={`/clients/${clientId}/briefs`} className="inline-flex items-center gap-1.5 rounded-full bg-[#0F0F0D] px-4 py-2 text-sm font-semibold text-white hover:bg-black">
                    Chiedi una lavorazione <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
            </footer>
        </div>
    );
}
