'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, FileText, Loader2, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { cn } from '@/lib/utils';
import type { ConsegnaItem } from '@/lib/consegne';

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : '');

/**
 * Area cliente › Consegne: il lavoro pronto dei brief (task non post approvati dal team). Il cliente approva o chiede
 * modifiche con una nota, che arriva a chi ci lavora. Per ora la vede solo lo staff in anteprima (lib/brief-flow.ts).
 */
export function ConsegneCliente({ clientId, prova }: { clientId: string; prova?: boolean }) {
    const { authFetch } = useAuthFetch();
    const [items, setItems] = useState<ConsegnaItem[] | null>(null);
    const [error, setError] = useState('');
    const [open, setOpen] = useState<string | null>(null);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const res = await authFetch(`/api/clients/${clientId}/consegne`);
            if (!res.ok) throw new Error();
            setItems((await res.json()).items ?? []);
        } catch {
            setError('Non riesco a caricare le consegne. Riprova tra poco.');
        }
    }, [authFetch, clientId]);
    useEffect(() => { load(); }, [load]);

    const send = async (taskId: string, action: 'approva' | 'modifiche') => {
        setBusy(taskId);
        try {
            const res = await authFetch(`/api/clients/${clientId}/consegne`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId, action, note }) });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Errore');
            toast.success(action === 'approva' ? 'Approvato. Grazie!' : 'Richiesta mandata al team');
            setOpen(null); setNote('');
            await load();
        } catch (e: any) {
            toast.error(e?.message || 'Non sono riuscito a salvare');
        } finally {
            setBusy(null);
        }
    };

    const daApprovare = (items ?? []).filter((i) => i.status === 'da-approvare');
    const approvate = (items ?? []).filter((i) => i.status === 'approvata');

    return (
        <div className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 xl:px-8">
            <header className="flex flex-col gap-1.5">
                <span className="text-[13px] text-[#77746B]">Consegne{prova ? ' · in prova, il cliente non la vede ancora' : ''}</span>
                <h1 className="text-[30px] font-semibold leading-[1.15] tracking-[-0.8px]">
                    {items === null ? 'Sto cercando le consegne…' : daApprovare.length ? `${daApprovare.length} ${daApprovare.length === 1 ? 'lavoro da guardare' : 'lavori da guardare'}` : 'Niente da approvare'}
                </h1>
                <p className="max-w-2xl text-sm text-[#5A5850]">Qui trovi il lavoro pronto per le tue richieste. Approvalo, o scrivici cosa cambiare: arriva subito a chi ci lavora.</p>
            </header>

            {error && <p className="rounded-2xl border border-[#F0C9BE] bg-[#FBEFEB] px-5 py-3 text-sm text-[#8A2E1A]">{error}</p>}
            {items === null && !error && <div className="flex h-32 items-center justify-center text-[#77746B]"><Loader2 className="h-5 w-5 animate-spin" /></div>}

            {daApprovare.map((c) => (
                <article key={c.taskId} className={cn(card, 'p-5')}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="text-lg font-semibold">{c.title}</h2>
                            <p className="text-[13px] text-[#77746B]">{c.briefTitle ? `Per «${c.briefTitle}» · ` : ''}pronto dal {quando(c.sentAt)}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy === c.taskId} onClick={() => send(c.taskId, 'approva')}
                                className="inline-flex h-9 items-center gap-2 rounded-full bg-[#FFD21F] px-4 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#F5C400] disabled:opacity-50">
                                {busy === c.taskId && open !== c.taskId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approva
                            </button>
                            <button type="button" onClick={() => { setOpen(open === c.taskId ? null : c.taskId); setNote(''); }} aria-expanded={open === c.taskId}
                                className="inline-flex h-9 items-center gap-2 rounded-full border border-[#DEDAD0] bg-white px-4 text-[13px] font-semibold hover:border-[#B8B5AC]">
                                <PenLine className="h-4 w-4" /> Chiedi modifiche
                            </button>
                        </div>
                    </div>
                    {c.files.length > 0 && (
                        <ul className="mt-4 flex flex-wrap gap-2">
                            {c.files.map((f) => (
                                <li key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#F3F1EA] px-3 text-[13px] font-semibold text-[#0F0F0D] hover:bg-[#ECE9E1]"><FileText className="h-3.5 w-3.5" />{f.name}</a></li>
                            ))}
                        </ul>
                    )}
                    {open === c.taskId && (
                        <div className="mt-4 flex flex-col gap-2">
                            <label htmlFor={`nota-${c.taskId}`} className="text-[13px] font-semibold">Cosa cambiamo?</label>
                            <textarea id={`nota-${c.taskId}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Es. il logo più grande, il prezzo è 19,90 €"
                                className="rounded-xl border border-[#DEDAD0] bg-white p-3 text-sm outline-none focus:border-[#0F0F0D]" />
                            <div className="flex justify-end">
                                <button type="button" disabled={!note.trim() || busy === c.taskId} onClick={() => send(c.taskId, 'modifiche')}
                                    className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0F0F0D] px-4 text-[13px] font-semibold text-white hover:bg-[#2A2A26] disabled:opacity-50">
                                    {busy === c.taskId && <Loader2 className="h-4 w-4 animate-spin" />} Manda la richiesta
                                </button>
                            </div>
                        </div>
                    )}
                </article>
            ))}

            {items !== null && !daApprovare.length && !error && (
                <p className={cn(card, 'px-5 py-8 text-center text-sm text-[#5A5850]')}>Quando un lavoro delle tue richieste è pronto lo trovi qui, e ti scriviamo una mail.</p>
            )}

            {approvate.length > 0 && (
                <section className="flex flex-col gap-2">
                    <h2 className="text-[13px] text-[#77746B]">Approvati negli ultimi due mesi</h2>
                    <ul className={cn(card, 'divide-y divide-[#ECE9E1]')}>
                        {approvate.map((c) => (
                            <li key={c.taskId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                                <span className="min-w-0"><span className="font-semibold">{c.title}</span>{c.briefTitle ? <span className="text-[#77746B]"> · {c.briefTitle}</span> : null}</span>
                                <span className="flex flex-wrap gap-2">
                                    {c.files.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-[#8A6A00] hover:underline">{f.name}</a>)}
                                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#1F8A5B]"><Check className="h-3.5 w-3.5" />Approvato</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
