'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useLayoutData } from '@/app/(app)/layout-context';
import { cn } from '@/lib/utils';

/*
 * La chat del cliente con il team (API /api/clients/[id]/chat). Il team risponde dalla sua pagina Chat, dove la
 * conversazione compare come «Cliente · nome». Si aggiorna da sola ogni 10 secondi.
 */

interface Membro { id: string; name: string; avatar: string | null; staff: boolean; mansione: string | null }
interface Messaggio { id: string; text: string; senderId: string; timestamp: string }

const iniziali = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

export function Avatar({ m, size = 'h-9 w-9' }: { m: { name: string; avatar: string | null }; size?: string }) {
    // eslint-disable-next-line @next/next/no-img-element
    return m.avatar ? <img src={m.avatar} alt="" className={cn(size, 'shrink-0 rounded-full object-cover ring-2 ring-white')} />
        : <span className={cn(size, 'flex shrink-0 items-center justify-center rounded-full bg-[#FFD21F] text-xs font-bold text-[#0F0F0D] ring-2 ring-white')}>{iniziali(m.name)}</span>;
}

const giorno = (iso: string) => {
    const d = new Date(iso);
    const oggi = new Date();
    const ieri = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 1);
    if (d.toDateString() === oggi.toDateString()) return 'Oggi';
    if (d.toDateString() === ieri.toDateString()) return 'Ieri';
    return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
};

export function AreaClienteChat({ clientId }: { clientId: string }) {
    const { authFetch } = useAuthFetch();
    const { currentUser } = useLayoutData();
    const [data, setData] = useState<{ canWrite: boolean; members: Membro[]; messages: Messaggio[] } | null>(null);
    const [error, setError] = useState('');
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const fine = useRef<HTMLDivElement>(null);
    const ultimo = useRef<string | null>(null);

    const load = useCallback(async () => {
        try {
            const r = await authFetch(`/api/clients/${clientId}/chat`);
            const d = await r.json();
            if (!r.ok) throw new Error(d?.error || 'Chat non disponibile');
            setData(d);
            setError('');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Chat non disponibile');
        }
    }, [clientId, authFetch]);

    useEffect(() => {
        load();
        const t = setInterval(load, 10_000);
        return () => clearInterval(t);
    }, [load]);

    // Scende in fondo solo quando arriva un messaggio nuovo, non a ogni aggiornamento.
    useEffect(() => {
        const last = data?.messages.at(-1)?.id ?? null;
        if (last && last !== ultimo.current) { ultimo.current = last; fine.current?.scrollIntoView({ block: 'end' }); }
    }, [data]);

    const invia = async () => {
        if (!text.trim() || sending) return;
        setSending(true);
        try {
            const r = await authFetch(`/api/clients/${clientId}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d?.error || 'Messaggio non inviato, riprova.');
            setText('');
            await load();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Messaggio non inviato, riprova.');
        } finally {
            setSending(false);
        }
    };

    const team = data?.members.filter((m) => m.staff) ?? [];
    const byId = new Map((data?.members ?? []).map((m) => [m.id, m]));
    const io = currentUser?.id;

    return (
        <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-4 px-4 py-6 sm:px-8 sm:py-8 xl:px-12">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#0F0F0D]">Chat con il team</h1>
                    <p className="mt-1 text-sm text-[#5A5850]">Scrivici qui per domande, idee o cose urgenti: ti risponde chi segue il tuo account.</p>
                </div>
                {team.length > 0 && (
                    <div className="flex items-center gap-2">
                        <div className="flex -space-x-2">{team.slice(0, 4).map((m) => <Avatar key={m.id} m={m} />)}</div>
                        <span className="text-xs text-[#5A5850]">{team.map((m) => m.name.split(' ')[0]).join(', ')}</span>
                    </div>
                )}
            </header>

            <section className="flex h-[calc(100vh-15rem)] min-h-[420px] md:h-[calc(100vh-11rem)] flex-col rounded-2xl border border-[#DEDAD0] bg-white">
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-6" aria-live="polite">
                    {!data && !error && <div className="flex flex-1 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#8A6A00]" /></div>}
                    {data && data.messages.length === 0 && (
                        <div className="m-auto max-w-sm py-10 text-center">
                            <p className="font-semibold text-[#0F0F0D]">Ancora nessun messaggio</p>
                            <p className="mt-1 text-sm text-[#5A5850]">Scrivi il primo: il team riceve un avviso e ti risponde qui.</p>
                        </div>
                    )}
                    {data?.messages.map((m, i) => {
                        const mio = m.senderId === io;
                        const chi = byId.get(m.senderId);
                        const nuovoGiorno = i === 0 || giorno(data.messages[i - 1].timestamp) !== giorno(m.timestamp);
                        const stessoAutore = i > 0 && data.messages[i - 1].senderId === m.senderId && !nuovoGiorno;
                        return (
                            <React.Fragment key={m.id}>
                                {nuovoGiorno && <p className="my-1 text-center text-[11px] font-semibold capitalize text-[#77746B]">{giorno(m.timestamp)}</p>}
                                <div className={cn('flex items-end gap-2', mio && 'flex-row-reverse')}>
                                    {!mio && (stessoAutore ? <span className="w-8 shrink-0" /> : <Avatar m={chi ?? { name: '?', avatar: null }} size="h-8 w-8" />)}
                                    <div className={cn('max-w-[min(80%,720px)] rounded-2xl px-3.5 py-2', mio ? 'rounded-br-md bg-[#0F0F0D] text-white' : 'rounded-bl-md bg-[#F3F1EA] text-[#0F0F0D]')}>
                                        {!mio && !stessoAutore && <p className="mb-0.5 text-[11px] font-semibold text-[#8A6A00]">{chi?.name ?? 'Team'}</p>}
                                        <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.text}</p>
                                        <p className={cn('mt-0.5 text-right text-[10px]', mio ? 'text-white/60' : 'text-[#77746B]')}>{new Date(m.timestamp).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</p>
                                    </div>
                                </div>
                            </React.Fragment>
                        );
                    })}
                    <div ref={fine} />
                </div>
                {error && <p className="border-t border-[#ECE9E1] px-4 py-2 text-sm text-[#C4442A]">{error}</p>}
                <form onSubmit={(e) => { e.preventDefault(); invia(); }} className="flex items-end gap-2 border-t border-[#ECE9E1] p-3">
                    <textarea
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); invia(); } }}
                        disabled={!data?.canWrite || sending}
                        rows={1}
                        placeholder={data && !data.canWrite ? 'In anteprima non si può scrivere' : 'Scrivi un messaggio…'}
                        aria-label="Messaggio"
                        className="max-h-40 min-h-[42px] flex-1 resize-none rounded-2xl border border-[#DEDAD0] bg-[#FAF9F5] px-3.5 py-2.5 text-sm text-[#0F0F0D] outline-none placeholder:text-[#77746B] focus:border-[#0F0F0D] disabled:opacity-60"
                    />
                    <button type="submit" disabled={!data?.canWrite || sending || !text.trim()} aria-label="Invia"
                        className="inline-flex h-[42px] items-center gap-1.5 rounded-full bg-[#FFD21F] px-4 text-sm font-semibold text-[#0F0F0D] hover:bg-[#FFD84D] disabled:opacity-50">
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" aria-hidden />}Invia
                    </button>
                </form>
            </section>
            <p className="text-center text-xs text-[#77746B]">Invio con Invio, a capo con Maiusc + Invio.</p>
        </div>
    );
}
