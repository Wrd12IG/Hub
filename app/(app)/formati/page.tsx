'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { Check, Copy, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { db } from '@/lib/firebase';
import { PaperEmpty, PaperHeader, PaperPage, PaperSection, paperBtn } from '@/components/paper';
import { ClientMark } from '@/components/client-mark';
import { Segmented } from '@/components/filter-bar';
import { SOCIAL, SOCIAL_VERIFICATO, SITO_VOCI, VUOTO, contaFormati, leggiFormati, perSalvare, type FormatiCliente } from '@/lib/formati';
import { cn } from '@/lib/utils';

/**
 * «Formati»: le misure da avere a portata di mano, per tutto lo staff. «Social» = misure standard per piattaforma;
 * «Clienti» = per ogni cliente le misure del suo sito e le note (font, colori, cosa evitare), modificabili da tutti.
 */

type Vista = 'social' | 'clienti';
const field = 'h-9 w-full rounded-[10px] border border-[#DEDAD0] bg-white px-2.5 text-[13px] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40';
const quando = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function CopiaMisura({ misura }: { misura: string }) {
    const [ok, setOk] = useState(false);
    const copia = async () => {
        try { await navigator.clipboard.writeText(misura.replace(/\s/g, '')); setOk(true); setTimeout(() => setOk(false), 1200); } catch { /* niente appunti: pazienza */ }
    };
    return (
        <button type="button" onClick={copia} title="Copia la misura" aria-label={`Copia ${misura}`}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-mono text-[13px] font-semibold tabular-nums text-[#0F0F0D] hover:bg-[#F3F1EA]">
            {misura}{ok ? <Check className="h-3.5 w-3.5 text-[#1F8A5B]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 text-[#B8B5AC]" aria-hidden="true" />}
        </button>
    );
}

function Social() {
    return (
        <>
            <p className="-mt-2 text-[13px] text-[#77746B]">Misure in pixel, larghezza × altezza. Aggiornate a {SOCIAL_VERIFICATO}. Clicca una misura per copiarla.</p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {SOCIAL.map((p) => (
                    <PaperSection key={p.id} title={p.nome} flush>
                        <ul>
                            {p.formati.map((f, i) => (
                                <li key={f.nome} className={cn('flex items-start gap-3 px-5 py-2.5', i > 0 && 'border-t border-[#ECE9E1]')}>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold">{f.nome}{f.rapporto && <span className="ml-2 font-normal text-[#77746B]">{f.rapporto}</span>}</p>
                                        {f.nota && <p className="text-[13px] text-[#5A5850]">{f.nota}</p>}
                                    </div>
                                    <CopiaMisura misura={f.misura} />
                                </li>
                            ))}
                        </ul>
                    </PaperSection>
                ))}
            </div>
        </>
    );
}

function SchedaCliente({ clientId, name, dati, onSaved }: { clientId: string; name: string; dati: FormatiCliente; onSaved?: () => void }) {
    const { currentUser } = useLayoutData();
    const [bozza, setBozza] = useState<FormatiCliente>(dati);
    const [saving, setSaving] = useState(false);
    // Una nuova lettura dal database (anche di una collega) sostituisce la bozza solo se non ci sono modifiche in corso
    const [base, setBase] = useState(dati);
    const sporca = JSON.stringify(bozza) !== JSON.stringify(base);
    useEffect(() => { if (!sporca) { setBozza(dati); setBase(dati); } }, [dati]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setBozza(dati); setBase(dati); }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

    const aggiungi = (voce = '') => setBozza((b) => ({ ...b, voci: [...b.voci, { id: Math.random().toString(36).slice(2, 10), voce, misura: '' }] }));
    const cambia = (id: string, patch: Partial<FormatiCliente['voci'][number]>) => setBozza((b) => ({ ...b, voci: b.voci.map((v) => (v.id === id ? { ...v, ...patch } : v)) }));
    const togli = (id: string) => setBozza((b) => ({ ...b, voci: b.voci.filter((v) => v.id !== id) }));
    const presenti = new Set(bozza.voci.map((v) => v.voce.trim().toLowerCase()));

    const salva = async () => {
        if (!currentUser) return;
        setSaving(true);
        try {
            const pulito = perSalvare(bozza, { id: currentUser.id, name: currentUser.name || '' });
            await setDoc(doc(db, 'clientFormats', clientId), pulito);
            setBozza(pulito); setBase(pulito);
            toast.success(`Formati di ${name} salvati`);
            onSaved?.();
        } catch {
            toast.error('Non sono riuscito a salvare. Riprova.');
        } finally { setSaving(false); }
    };

    return (
        <PaperSection
            title={<span className="flex items-center gap-2">{name}<Link href={`/clienti/${clientId}`} className="text-[13px] font-normal text-[#77746B] underline-offset-2 hover:underline">scheda cliente</Link></span>}
            description={dati.updatedAt ? `Aggiornata il ${quando(dati.updatedAt)}${dati.updatedByName ? ` da ${dati.updatedByName.split(' ')[0]}` : ''}` : 'Ancora vuota: aggiungi le misure che usate per questo cliente.'}
            actions={<button type="button" className={paperBtn.primary} disabled={!sporca || saving} onClick={() => void salva()}>{saving ? 'Salvo…' : sporca ? 'Salva' : 'Salvato'}</button>}
        >
            <h3 className="mb-2 text-sm font-semibold">Sito</h3>
            {bozza.voci.length > 0 && (
                <div className="mb-2 hidden grid-cols-[1.2fr_0.8fr_1.4fr_36px] gap-2 px-0.5 text-[12px] text-[#77746B] md:grid">
                    <span>Cosa</span><span>Misura (px)</span><span>Nota</span><span />
                </div>
            )}
            <ul className="flex flex-col gap-2">
                {bozza.voci.map((v) => (
                    <li key={v.id} className="grid grid-cols-[1fr_36px] gap-2 rounded-[10px] border border-[#ECE9E1] p-2 md:grid-cols-[1.2fr_0.8fr_1.4fr_36px] md:border-0 md:p-0">
                        <input value={v.voce} onChange={(e) => cambia(v.id, { voce: e.target.value })} placeholder="Es. Slider home" aria-label="Cosa" className={field} />
                        <button type="button" onClick={() => togli(v.id)} className={cn(paperBtn.icon, 'md:order-last')} aria-label={`Togli ${v.voce || 'la riga'}`}><Trash2 className="h-4 w-4" /></button>
                        <input value={v.misura} onChange={(e) => cambia(v.id, { misura: e.target.value })} placeholder="1920 × 800" aria-label="Misura" className={cn(field, 'font-mono tabular-nums')} />
                        <input value={v.nota ?? ''} onChange={(e) => cambia(v.id, { nota: e.target.value })} placeholder="Es. testo a sinistra, max 300 KB" aria-label="Nota" className={cn(field, 'col-span-2 md:col-span-1')} />
                    </li>
                ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => aggiungi()} className={paperBtn.secondary}><Plus className="h-4 w-4" /> Aggiungi riga</button>
                {SITO_VOCI.filter((s) => !presenti.has(s.toLowerCase())).map((s) => (
                    <button key={s} type="button" onClick={() => aggiungi(s)} className="h-8 rounded-full border border-dashed border-[#DEDAD0] px-3 text-[13px] text-[#5A5850] hover:border-[#B8B5AC] hover:text-[#0F0F0D]">+ {s}</button>
                ))}
            </div>
            <label htmlFor={`note-${clientId}`} className="mb-2 mt-6 block text-sm font-semibold">Note</label>
            <textarea id={`note-${clientId}`} value={bozza.note} onChange={(e) => setBozza((b) => ({ ...b, note: e.target.value }))} rows={6}
                placeholder={'Font, colori, logo da usare, zone da lasciare libere, cosa evitare, dove caricare le immagini…'}
                className="w-full rounded-[10px] border border-[#DEDAD0] bg-white p-3 text-sm leading-relaxed outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
        </PaperSection>
    );
}

function Clienti() {
    const { activeClients, clientsById } = useLayoutData();
    const [tutti, setTutti] = useState<Record<string, FormatiCliente>>({});
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const [sel, setSel] = useState<string | null>(null);

    useEffect(() => onSnapshot(collection(db, 'clientFormats'), (snap) => {
        const m: Record<string, FormatiCliente> = {};
        snap.forEach((d) => { m[d.id] = leggiFormati(d.data()); });
        setTutti(m); setLoading(false);
    }, () => setLoading(false)), []);

    const lista = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return [...activeClients]
            .filter((c) => !needle || (c.name || '').toLowerCase().includes(needle))
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it'));
    }, [activeClients, q]);
    const fatte = activeClients.filter((c) => contaFormati(tutti[c.id]) > 0).length;
    const scelto = sel && clientsById[sel] ? clientsById[sel] : null;

    return (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[300px_1fr]">
            <PaperSection flush className={cn(scelto && 'hidden lg:block')}>
                <div className="border-b border-[#ECE9E1] p-3">
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un cliente" aria-label="Cerca un cliente"
                        className="h-9 w-full rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
                    <p className="mt-2 px-1 text-[12px] text-[#77746B]">{fatte} di {activeClients.length} hanno la scheda compilata</p>
                </div>
                <ul className="max-h-[70vh] overflow-y-auto">
                    {lista.map((c) => {
                        const n = contaFormati(tutti[c.id]);
                        return (
                            <li key={c.id}>
                                <button type="button" onClick={() => setSel(c.id)} aria-current={sel === c.id}
                                    className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-[#F3F1EA]', sel === c.id && 'bg-[#FFF6D1]')}>
                                    <ClientMark client={c} size={28} />
                                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name}</span>
                                    <span className={cn('text-[12px]', n ? 'text-[#5A5850]' : 'text-[#B8B5AC]')}>{loading ? '' : n ? `${n} ${n === 1 ? 'voce' : 'voci'}` : 'vuota'}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </PaperSection>
            <div className="min-w-0">
                {scelto ? (
                    <>
                        <button type="button" className="mb-2 text-[13px] font-semibold text-[#5A5850] lg:hidden" onClick={() => setSel(null)}>← Tutti i clienti</button>
                        <SchedaCliente clientId={scelto.id} name={scelto.name} dati={tutti[scelto.id] ?? VUOTO} />
                    </>
                ) : (
                    <PaperSection><PaperEmpty>{loading ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#77746B]" /> : 'Scegli un cliente per vedere o scrivere le misure del suo sito e le note.'}</PaperEmpty></PaperSection>
                )}
            </div>
        </div>
    );
}

export default function FormatiPage() {
    const { currentUser } = useLayoutData();
    const [vista, setVista] = useState<Vista>('social');
    if (!currentUser) return null;
    if (currentUser.role === 'Cliente') return <p className="p-6 text-sm text-[#5A5850]">Questa sezione è dello staff.</p>;
    return (
        <PaperPage wide>
            <PaperHeader
                title="Formati"
                description="Le misure da avere sotto mano: quelle standard dei social e, per ogni cliente, quelle del suo sito con le note."
                actions={<Segmented value={vista} onChange={(v) => setVista(v as Vista)} options={[{ value: 'social', label: 'Social' }, { value: 'clienti', label: 'Siti dei clienti' }]} />}
            />
            {vista === 'social' ? <Social /> : <Clienti />}
        </PaperPage>
    );
}
