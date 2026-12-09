'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Mail, MoveDown, MoveUp } from 'lucide-react';
import { useMarketingReport } from '@/hooks/use-marketing-report';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { Spiega } from '@/components/spiega';
import { Commento, DaFare } from '@/components/area-cliente/risultati';
import { canaliCliente, formatNumero, numeriChiave, prossimiContenuti, saluto, variazione, type Numero } from '@/lib/area-cliente';
import type { ClientPedItem } from '@/lib/client-ped';
import { cn } from '@/lib/utils';

/*
 * La home dell'area cliente: la prima pagina dopo l'accesso. Cosa deve fare il cliente, il commento del team, un
 * numero per canale, i contenuti in uscita e chi lo segue in agenzia. I dettagli stanno in Risultati e Contenuti.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';

function Confronto({ n }: { n: Numero }) {
    const v = variazione(n);
    if (v === null) return null;
    const Icon = v > 0 ? MoveUp : MoveDown;
    return (
        <span className="text-xs text-[#5F626B]">
            {Math.abs(v) < 2 ? 'come il mese prima' : <><Icon className="mr-0.5 inline h-3 w-3 align-[-1px]" aria-hidden />{Math.abs(v).toLocaleString('it-IT', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 })}% sul mese prima</>}
            <span className="text-[#7E818A]"> · prima {formatNumero(n.previous, n.unit)}</span>
        </span>
    );
}

function NumeriChiave({ clientId }: { clientId: string }) {
    const report = useMarketingReport(clientId, 30, 'prev_period', true);
    const numeri = numeriChiave(canaliCliente(report.platforms));
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold text-[#141518]">Gli ultimi 30 giorni</h2>
                <Link href={`/clients/${clientId}/risultati`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#8A6A00] hover:underline">Tutti i risultati <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
            </div>
            {report.loading && !report.platforms ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className={cn(card, 'h-32 animate-pulse bg-[#FAF9F5]')} />)}</div>
            ) : numeri.length === 0 ? (
                <p className={cn(card, 'p-5 text-sm text-[#5F626B]')}>I numeri del mese arrivano appena le piattaforme sono collegate.</p>
            ) : (
                <div className={cn('grid grid-cols-1 gap-3', numeri.length > 1 && 'sm:grid-cols-2', numeri.length > 2 && 'lg:grid-cols-3')}>
                    {numeri.map((k) => (
                        <div key={k.canale} className={cn(card, 'flex flex-col gap-1 p-5')}>
                            <span className="flex items-center gap-1 text-sm text-[#5F626B]">{k.titolo}<Spiega label={k.numero.label} /></span>
                            <span className="text-[34px] font-semibold leading-none tracking-tight text-[#141518] tabular-nums">{formatNumero(k.numero.value, k.numero.unit)}</span>
                            <Confronto n={k.numero} />
                            {k.costo && k.costo.value !== null && (
                                <span className="mt-2 flex items-center gap-1 border-t border-[#ECE9E1] pt-2 text-xs text-[#5F626B]">
                                    {k.costo.label}: <strong className="font-semibold text-[#141518]">{formatNumero(k.costo.value, k.costo.unit)}</strong><Spiega label={k.costo.label} />
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </section>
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
    const prossimi = items ? prossimiContenuti(items) : [];
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold text-[#141518]">In uscita nei prossimi giorni</h2>
                <Link href={`/clients/${clientId}/editorial-plan`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#8A6A00] hover:underline">Tutti i contenuti <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
            </div>
            <div className={card}>
                {items === null ? <div className="h-24 animate-pulse rounded-2xl bg-[#FAF9F5]" />
                    : prossimi.length === 0 ? <p className="p-5 text-sm text-[#5F626B]">Nessun contenuto in programma nelle prossime due settimane.</p>
                    : (
                        <ul className="divide-y divide-[#ECE9E1]">
                            {prossimi.map((c) => (
                                <li key={c.id}>
                                    <Link href={`/clients/${clientId}/editorial-plan`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-[#FAF9F5]">
                                        <span className="w-20 shrink-0 text-sm font-semibold text-[#141518]">{quando(c.publicationDate as string)}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm text-[#141518]">{c.topic || 'Contenuto senza titolo'}</span>
                                            <span className="block truncate text-xs text-[#7E818A]">{[c.format, c.channels.join(', ')].filter(Boolean).join(' · ')}</span>
                                        </span>
                                        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', c.awaitingClient ? 'bg-[#F5C518] text-[#141518]' : c.status === 'Programmato' ? 'bg-[#E3F3EA] text-[#1F8A5B]' : 'bg-[#F3F1EB] text-[#5F626B]')}>
                                            {c.awaitingClient ? 'Da approvare' : c.status === 'Programmato' ? 'Programmato' : 'In preparazione'}
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
            </div>
        </section>
    );
}

interface Referente { name: string; email: string | null; avatar: string | null; mansione: string | null }

function ReferenteCard({ clientId }: { clientId: string }) {
    const { authFetch } = useAuthFetch();
    const [r, setR] = useState<Referente | null | undefined>(undefined);
    useEffect(() => {
        let cancelled = false;
        authFetch(`/api/clients/${clientId}/referente`).then((x) => (x.ok ? x.json() : null)).then((d) => { if (!cancelled) setR(d?.referente ?? null); }).catch(() => { if (!cancelled) setR(null); });
        return () => { cancelled = true; };
    }, [clientId, authFetch]);
    if (!r) return null;
    const iniziali = r.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    return (
        <section className={cn(card, 'flex flex-col gap-4 p-5')}>
            <h2 className="text-sm font-semibold text-[#5F626B]">Chi ti segue</h2>
            <div className="flex items-center gap-3">
                {r.avatar
                    ? <img src={r.avatar} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                    : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F5C518] text-sm font-bold text-[#141518]">{iniziali}</span>}
                <div className="min-w-0">
                    <p className="truncate font-semibold text-[#141518]">{r.name}</p>
                    <p className="text-xs text-[#5F626B]">{r.mansione ?? 'Il tuo referente'} in W[r]Digital</p>
                </div>
            </div>
            {r.email && (
                <a href={`mailto:${r.email}`} className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DCD8CE] bg-white px-3 py-2 text-sm font-semibold text-[#141518] hover:bg-[#F3F1EB]">
                    <Mail className="h-4 w-4" aria-hidden />Scrivi a {r.name.split(' ')[0]}
                </a>
            )}
        </section>
    );
}

export function AreaClienteHome({ clientId, clientName }: { clientId: string; clientName?: string }) {
    const oggi = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
    return (
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
            <header>
                <p className="text-sm capitalize text-[#7E818A]">{oggi}</p>
                <h1 className="mt-1 text-[32px] font-semibold leading-tight tracking-tight text-[#141518]">{saluto()}{clientName ? `, ${clientName}` : ''}</h1>
            </header>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="flex min-w-0 flex-col gap-6">
                    <DaFare clientId={clientId} />
                    <Commento clientId={clientId} />
                    <NumeriChiave clientId={clientId} />
                    <ProssimiContenuti clientId={clientId} />
                </div>
                <aside className="flex flex-col gap-4">
                    <ReferenteCard clientId={clientId} />
                    <section className={cn(card, 'flex flex-col gap-3 p-5')}>
                        <h2 className="text-sm font-semibold text-[#5F626B]">Ti serve qualcosa di nuovo?</h2>
                        <p className="text-sm text-[#141518]">Un video, una promo, una pagina del sito: raccontaci cosa ti serve e lo prendiamo in carico.</p>
                        <Link href={`/clients/${clientId}/briefs`} className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#141518] px-4 py-2 text-sm font-semibold text-white hover:bg-black">Chiedi una lavorazione <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                    </section>
                </aside>
            </div>
        </div>
    );
}
