'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BarChart3, CalendarDays, FilePlus2, ImageIcon, Mail, MessageCircle, MoveDown, MoveUp } from 'lucide-react';
import { useMarketingReport } from '@/hooks/use-marketing-report';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useClientTodo } from '@/hooks/use-client-todo';
import { Spiega } from '@/components/spiega';
import { Commento, DaFare } from '@/components/area-cliente/risultati';
import { Avatar } from '@/components/area-cliente/chat';
import { canaliCliente, formatNumero, fraseRiepilogo, numeriChiave, prossimiContenuti, saluto, serieCanale, variazione, type Numero } from '@/lib/area-cliente';
import type { ClientPedItem } from '@/lib/client-ped';
import { cn } from '@/lib/utils';

/*
 * La home dell'area cliente: la prima pagina dopo l'accesso. In alto il saluto con il riepilogo del mese e chi segue
 * il cliente; poi le scorciatoie, le cose da fare, il commento del team, un numero per canale con il suo andamento e i
 * contenuti in uscita. I dettagli stanno in Risultati, Contenuti, Richieste e Chat.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
interface Referente { name: string; email: string | null; avatar: string | null; mansione: string | null }

function useReferente(clientId: string) {
    const { authFetch } = useAuthFetch();
    const [r, setR] = useState<Referente | null>(null);
    useEffect(() => {
        let cancelled = false;
        authFetch(`/api/clients/${clientId}/referente`).then((x) => (x.ok ? x.json() : null)).then((d) => { if (!cancelled) setR(d?.referente ?? null); }).catch(() => {});
        return () => { cancelled = true; };
    }, [clientId, authFetch]);
    return r;
}

/** Linea dell'andamento giorno per giorno, disegnata a mano: niente libreria per 30 punti. */
function Andamento({ values }: { values: number[] }) {
    if (values.length < 5 || values.every((v) => v === 0)) return null;
    const w = 220, h = 44, max = Math.max(...values, 1);
    const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - (v / max) * (h - 6)] as const);
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    return (
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-11 w-full" aria-hidden>
            <path d={`${line} L${w},${h} L0,${h} Z`} fill="#F5C518" fillOpacity="0.18" />
            <path d={line} fill="none" stroke="#C9A100" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}

function Confronto({ n }: { n: Numero }) {
    const v = variazione(n);
    if (v === null) return <span className="text-xs text-[#7E818A]">nessun confronto</span>;
    const Icon = v > 0 ? MoveUp : MoveDown;
    return (
        <span className="text-xs text-[#5F626B]">
            {Math.abs(v) < 2 ? 'come il mese prima' : <><Icon className="mr-0.5 inline h-3 w-3 align-[-1px]" aria-hidden />{Math.abs(v).toLocaleString('it-IT', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 })}% sul mese prima</>}
            <span className="text-[#7E818A]"> · prima {formatNumero(n.previous, n.unit)}</span>
        </span>
    );
}

function Hero({ clientId, clientName, frase }: { clientId: string; clientName?: string; frase: string | null }) {
    const r = useReferente(clientId);
    const oggi = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
    return (
        <section className="relative overflow-hidden rounded-3xl bg-[#141518] p-6 text-white sm:p-8">
            <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#F5C518] opacity-20 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-[#F5C518] opacity-10 blur-3xl" aria-hidden />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl">
                    <p className="text-sm capitalize text-white/60">{oggi}</p>
                    <h1 className="mt-2 text-[32px] font-semibold leading-[1.1] tracking-tight sm:text-[40px]">
                        {saluto()}{clientName ? ',' : ''}<br className="hidden sm:block" />{clientName ? ` ${clientName}` : ''}
                    </h1>
                    <p className="mt-3 text-[15px] leading-relaxed text-white/75">{frase ?? 'Qui trovi come vanno le tue campagne, i contenuti in arrivo e il team che ti segue.'}</p>
                </div>
                {r && (
                    <div className="flex shrink-0 flex-col gap-3 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 lg:w-[300px]">
                        <div className="flex items-center gap-3">
                            <Avatar m={r} size="h-12 w-12" />
                            <div className="min-w-0">
                                <p className="text-xs text-white/60">Ti segue</p>
                                <p className="truncate font-semibold">{r.name}</p>
                                {r.mansione && <p className="text-xs text-white/60">{r.mansione}</p>}
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Link href={`/clients/${clientId}/chat`} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#F5C518] px-3 py-2 text-sm font-semibold text-[#141518] hover:bg-[#FFD84D]">
                                <MessageCircle className="h-4 w-4" aria-hidden />Scrivici
                            </Link>
                            {r.email && (
                                <a href={`mailto:${r.email}`} aria-label={`Email a ${r.name}`} className="inline-flex items-center justify-center rounded-full px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/25 hover:bg-white/10">
                                    <Mail className="h-4 w-4" aria-hidden />
                                </a>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

function Scorciatoie({ clientId }: { clientId: string }) {
    const { toApprove } = useClientTodo(clientId);
    const voci = [
        { href: `/clients/${clientId}/risultati`, icon: BarChart3, titolo: 'Risultati', testo: 'Tutti i numeri, piattaforma per piattaforma' },
        { href: `/clients/${clientId}/editorial-plan`, icon: CalendarDays, titolo: 'Contenuti', testo: toApprove ? `${toApprove} da approvare` : 'Post e video del mese', badge: toApprove },
        { href: `/clients/${clientId}/briefs`, icon: FilePlus2, titolo: 'Richieste', testo: 'Chiedi un video, una promo, una pagina' },
        { href: `/clients/${clientId}/chat`, icon: MessageCircle, titolo: 'Chat', testo: 'Scrivi al team' },
    ];
    return (
        <nav aria-label="Vai a" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {voci.map((v) => (
                <Link key={v.href} href={v.href} className={cn(card, 'group flex flex-col gap-3 p-4 transition-colors hover:border-[#141518]')}>
                    <span className="flex items-center justify-between">
                        <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F1EB] text-[#141518] transition-colors group-hover:bg-[#F5C518]">
                            <v.icon className="h-5 w-5" aria-hidden />
                            {!!v.badge && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-[#C4442A] px-1.5 text-[11px] font-bold text-white">{v.badge}</span>}
                        </span>
                        <ArrowUpRight className="h-4 w-4 text-[#7E818A] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#141518]" aria-hidden />
                    </span>
                    <span>
                        <span className="block font-semibold text-[#141518]">{v.titolo}</span>
                        <span className="block text-xs text-[#5F626B]">{v.testo}</span>
                    </span>
                </Link>
            ))}
        </nav>
    );
}

const quando = (v: string) => {
    const d = new Date(v.length <= 10 ? `${v}T12:00:00` : v);
    const oggi = new Date();
    const domani = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + 1);
    if (d.toDateString() === oggi.toDateString()) return 'Oggi';
    if (d.toDateString() === domani.toDateString()) return 'Domani';
    return d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
};

function ProssimiContenuti({ clientId }: { clientId: string }) {
    const { authFetch } = useAuthFetch();
    const [items, setItems] = useState<ClientPedItem[] | null>(null);
    useEffect(() => {
        let cancelled = false;
        authFetch(`/api/clients/${clientId}/ped`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!cancelled) setItems(d?.items ?? []); }).catch(() => { if (!cancelled) setItems([]); });
        return () => { cancelled = true; };
    }, [clientId, authFetch]);
    const prossimi = items ? prossimiContenuti(items, new Date(), 14, 4) : [];
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#141518]">In uscita nei prossimi giorni</h2>
                <Link href={`/clients/${clientId}/editorial-plan`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#8A6A00] hover:underline">Tutti i contenuti <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
            </div>
            {items === null ? <div className={cn(card, 'h-40 animate-pulse bg-[#FAF9F5]')} />
                : prossimi.length === 0 ? (
                    <div className={cn(card, 'flex items-center gap-4 p-5')}>
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F3F1EB] text-[#7E818A]"><CalendarDays className="h-6 w-6" aria-hidden /></span>
                        <p className="text-sm text-[#5F626B]">Nessun contenuto in programma nelle prossime due settimane. Quando il team prepara nuovi post li vedi qui.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {prossimi.map((c) => {
                            const img = c.coverUrl || c.imageUrls[0] || c.storyMedia.find((m) => m.kind === 'image')?.url;
                            return (
                                <Link key={c.id} href={`/clients/${clientId}/editorial-plan`} className={cn(card, 'group flex flex-col overflow-hidden hover:border-[#141518]')}>
                                    <span className="relative block aspect-[4/5] bg-[#F3F1EB]">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        {img ? <img src={img} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-[#B8B3A7]"><ImageIcon className="h-8 w-8" aria-hidden /></span>}
                                        <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#141518]">{quando(c.publicationDate as string)}</span>
                                        {c.awaitingClient && <span className="absolute right-2 top-2 rounded-full bg-[#F5C518] px-2 py-0.5 text-[11px] font-semibold text-[#141518]">Da approvare</span>}
                                    </span>
                                    <span className="flex flex-col gap-0.5 p-3">
                                        <span className="line-clamp-2 text-sm font-medium text-[#141518]">{c.topic || 'Contenuto senza titolo'}</span>
                                        <span className="truncate text-xs text-[#7E818A]">{[c.format, c.channels.join(', ')].filter(Boolean).join(' · ')}</span>
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                )}
        </section>
    );
}

export function AreaClienteHome({ clientId, clientName }: { clientId: string; clientName?: string }) {
    const report = useMarketingReport(clientId, 30, 'prev_period', true);
    const numeri = numeriChiave(canaliCliente(report.platforms));
    return (
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
            <Hero clientId={clientId} clientName={clientName} frase={fraseRiepilogo(numeri)} />
            <Scorciatoie clientId={clientId} />
            <DaFare clientId={clientId} />
            <Commento clientId={clientId} />

            <section className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-lg font-semibold text-[#141518]">Gli ultimi 30 giorni</h2>
                    <Link href={`/clients/${clientId}/risultati`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#8A6A00] hover:underline">Tutti i risultati <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
                </div>
                {report.loading && !report.platforms ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className={cn(card, 'h-44 animate-pulse bg-[#FAF9F5]')} />)}</div>
                ) : numeri.length === 0 ? (
                    <p className={cn(card, 'p-5 text-sm text-[#5F626B]')}>I numeri del mese arrivano appena le piattaforme sono collegate.</p>
                ) : (
                    <div className={cn('grid grid-cols-1 gap-3', numeri.length > 1 && 'md:grid-cols-2', numeri.length > 2 && 'lg:grid-cols-3')}>
                        {numeri.map((k) => (
                            <div key={k.canale} className={cn(card, 'flex flex-col gap-1 p-5')}>
                                <span className="flex items-center gap-1 text-sm text-[#5F626B]">{k.titolo}<Spiega label={k.numero.label} /></span>
                                <span className="text-[38px] font-semibold leading-none tracking-tight text-[#141518] tabular-nums">{formatNumero(k.numero.value, k.numero.unit)}</span>
                                <Confronto n={k.numero} />
                                <div className="mt-2"><Andamento values={serieCanale(report.platforms, k.canale)} /></div>
                                {k.costo && k.costo.value !== null && (
                                    <span className="mt-1 flex items-center gap-1 border-t border-[#ECE9E1] pt-2.5 text-xs text-[#5F626B]">
                                        {k.costo.label}: <strong className="font-semibold text-[#141518]">{formatNumero(k.costo.value, k.costo.unit)}</strong><Spiega label={k.costo.label} />
                                    </span>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <ProssimiContenuti clientId={clientId} />
        </div>
    );
}
