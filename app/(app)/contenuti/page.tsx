'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Copy, ExternalLink, MoreHorizontal, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import { addEditorialContent, deleteEditorialContent, updateEditorialContent } from '@/lib/actions';
import type { Client, EditorialContent, User } from '@/lib/data';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useLayoutData } from '@/app/(app)/layout-context';
import { ContenutiNav } from '@/components/contenuti-nav';
import { FilterBar, PillSelect, ResetLink, Segmented } from '@/components/filter-bar';
import { ClientMark } from '@/components/client-mark';
import { Portal } from '@/components/ui/portal';
import { clientColor } from '@/lib/client-color';
import { combineDateAndTime } from '@/lib/publication-time';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import {
    CANALI, FORMATI, STATI, accountDi, perAccount, aggiungiGiorni, chiuso, dayKeyOf, etichettaSettimana, giornoDi, giorniDelMese, grigliaMese, inRitardo, intervallo,
    lunediDi, meseDi, nomeMese, nuovoContenuto, oraDi, perGiorno, riepilogo, sigla, spostaMese, statoTone, titoloDi, weekend, type CanaleKey, type Vista,
} from '@/lib/contenuti';

/*
 * Contenuti: il piano editoriale nella nuova interfaccia. Si legge da Firestore solo il periodo mostrato (un mese o una
 * settimana), non tutti i contenuti di tutti i clienti come la pagina classica. Si scrive nelle celle come nell'Excel.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const CLIENTE_KEY = 'hub:contenuti:cliente';
const VISTA_KEY = 'hub:contenuti:vista2';
const read = (k: string) => { try { return window.localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* niente */ } };

type Item = EditorialContent;

/** Sposta la data di un contenuto su un altro giorno tenendo l'ora, se c'era. */
function suGiorno(c: Pick<Item, 'publicationDate'>, giorno: string): string {
    const ora = oraDi(c.publicationDate);
    if (!ora) return giorno;
    const [y, m, d] = giorno.split('-').map(Number);
    return combineDateAndTime(new Date(y, m - 1, d), ora);
}

/** Un campo che si salva quando si esce (o con Invio): come scrivere in una cella. */
function Cella({ value, onSave, placeholder, list, className, ariaLabel }: { value: string; onSave: (v: string) => void; placeholder?: string; list?: string; className?: string; ariaLabel: string }) {
    const [v, setV] = useState(value);
    useEffect(() => setV(value), [value]);
    return (
        <input
            value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} list={list} aria-label={ariaLabel}
            onBlur={() => { if (v.trim() !== (value || '').trim()) onSave(v.trim()); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setV(value); (e.target as HTMLInputElement).blur(); } }}
            className={cn('h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] text-[#0F0F0D] placeholder:text-[#B8B5AC] hover:border-[#DEDAD0] focus:border-[#FFD21F] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#FFD21F]/40', className)}
        />
    );
}

function TestoLungo({ value, onSave, placeholder, rows = 5, ariaLabel }: { value: string; onSave: (v: string) => void; placeholder?: string; rows?: number; ariaLabel: string }) {
    const [v, setV] = useState(value);
    useEffect(() => setV(value), [value]);
    return (
        <textarea
            value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} rows={rows} aria-label={ariaLabel}
            onBlur={() => { if (v !== (value || '')) onSave(v); }}
            className="w-full resize-y rounded-lg border border-[#DEDAD0] bg-white px-3 py-2 text-[13px] leading-relaxed text-[#0F0F0D] placeholder:text-[#B8B5AC] focus:border-[#FFD21F] focus:outline-none focus:ring-[3px] focus:ring-[#FFD21F]/40"
        />
    );
}

function StatoSelect({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) {
    const tone = statoTone(value || 'Bozza');
    const opts = STATI.includes(value as any) || !value ? STATI : [value, ...STATI];
    return (
        <label className={cn('relative inline-flex cursor-pointer items-center rounded-full font-semibold focus-within:ring-[3px] focus-within:ring-[#FFD21F]/40', compact ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-xs')} style={{ background: tone.bg, color: tone.fg }}>
            <span className="truncate">{value || 'Bozza'}</span>
            <select value={value || 'Bozza'} onChange={(e) => onChange(e.target.value)} aria-label="Stato" className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                {opts.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
        </label>
    );
}

function Canali({ c, onToggle, size = 'md', nowrap }: { c: Item; onToggle?: (k: CanaleKey) => void; size?: 'sm' | 'md'; nowrap?: boolean }) {
    return (
        <span className={cn('flex gap-1', nowrap ? 'flex-nowrap' : 'flex-wrap')}>
            {CANALI.map((k) => {
                const on = !!(c as any)[k.key];
                if (!onToggle && !on) return null;
                // Sola lettura (dentro una scheda cliccabile): niente bottoni dentro il bottone
                if (!onToggle) return <span key={k.key} title={k.label} className={cn('inline-flex items-center justify-center rounded bg-[#0F0F0D] font-bold tracking-tight text-white', size === 'sm' ? 'h-5 min-w-[26px] px-1 text-[9.5px]' : 'h-7 min-w-[32px] px-1.5 text-[10.5px]')}>{k.short}</span>;
                return (
                    <button
                        key={k.key} type="button" disabled={!onToggle} onClick={onToggle ? () => onToggle(k.key) : undefined} aria-pressed={on} title={k.label}
                        className={cn('rounded font-bold tracking-tight transition-colors', size === 'sm' ? 'h-5 min-w-[26px] px-1 text-[9.5px]' : 'h-7 min-w-[32px] px-1.5 text-[10.5px]', on ? 'bg-[#0F0F0D] text-white' : 'border border-dashed border-[#DEDAD0] text-[#8C897F] hover:border-[#0F0F0D] hover:text-[#0F0F0D]', !onToggle && 'cursor-default')}
                    >{k.short}</button>
                );
            })}
        </span>
    );
}

export default function ContenutiPage() {
    const { clients, clientsById, users, usersById, isLoadingLayout, currentUser } = useLayoutData();
    const [now, setNow] = useState<Date | null>(null);
    useEffect(() => setNow(new Date()), []);
    const oggi = now ? dayKeyOf(now) : '';

    const [vista, setVista] = useState<Vista>('account');
    const [mese, setMese] = useState('');
    const [lunedi, setLunedi] = useState('');
    const [clienteId, setClienteId] = useState('');
    const [filtroCliente, setFiltroCliente] = useState('');
    const [filtroAccount, setFiltroAccount] = useState('');
    const [stato, setStato] = useState('');
    const [q, setQ] = useState('');
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [aperto, setAperto] = useState<string | null>(null);
    const [espanso, setEspanso] = useState<string | null>(null);
    const [menu, setMenu] = useState<string | null>(null);
    const [trascinato, setTrascinato] = useState<string | null>(null);
    const loadSeq = useRef(0);

    useEffect(() => {
        if (!now) return;
        setMese(meseDi(now)); setLunedi(lunediDi(dayKeyOf(now)));
        // Un link può aprire una vista precisa: /contenuti?vista=mese&cliente=<id>&mese=2026-12 (dalla scheda cliente)
        let url: URLSearchParams | null = null;
        try { url = new URLSearchParams(window.location.search); } catch { /* niente */ }
        const v = url?.get('vista') || read(VISTA_KEY); if (v === 'account' || v === 'mese' || v === 'settimana' || v === 'calendario') setVista(v);
        const c = url?.get('cliente') || read(CLIENTE_KEY); if (c) setClienteId(c);
        const m = url?.get('mese'); if (m && /^\d{4}-\d{2}$/.test(m)) setMese(m);
    }, [now]);

    const attivi = useMemo(() => (clients || []).filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name)), [clients]);
    const nome = useCallback((id: string) => clientsById[id]?.name ?? 'Cliente', [clientsById]);
    const accounts = useMemo(() => {
        const ids = new Set(attivi.map((c) => accountDi(c, (id) => !!usersById[id])).filter((x): x is string => !!x));
        return (users || []).filter((u) => ids.has(u.id)).sort((a, b) => a.name.localeCompare(b.name));
    }, [attivi, users, usersById]);

    const range = mese && lunedi ? intervallo(vista, mese, lunedi) : null;
    const carica = useCallback(async () => {
        if (!range) return;
        const seq = ++loadSeq.current;
        setLoading(true);
        try {
            const snap = await getDocs(query(collection(db, 'editorialContents'), where('publicationDate', '>=', range.da), where('publicationDate', '<', range.a)));
            if (seq !== loadSeq.current) return;
            setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Item, 'id'>) })));
        } catch (e: any) {
            toast.error('Non riesco a leggere i contenuti: ' + (e?.message || 'riprova'));
        } finally { if (seq === loadSeq.current) setLoading(false); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [range?.da, range?.a]);
    useEffect(() => { void carica(); }, [carica]);

    // Nel Mese serve un cliente: quello di prima, altrimenti quello con più contenuti nel mese
    useEffect(() => {
        if (vista !== 'mese' || loading || clienteId) return;
        const conta: Record<string, number> = {};
        for (const c of items) conta[c.clientId] = (conta[c.clientId] || 0) + 1;
        const top = Object.entries(conta).filter(([id]) => clientsById[id] && !clientsById[id].archived).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (top) setClienteId(top);
    }, [vista, loading, clienteId, items, clientsById]);

    const scegliCliente = (id: string) => { setClienteId(id); write(CLIENTE_KEY, id); };
    const scegliVista = (v: Vista) => { setVista(v); write(VISTA_KEY, v); setAperto(null); setEspanso(null); };

    const filtrati = useMemo(() => {
        const needle = q.trim().toLowerCase();
        const chi = vista === 'mese' ? clienteId : filtroCliente;
        return items.filter((c) => (!chi || c.clientId === chi)
            && (vista === 'mese' || !filtroAccount || accountDi(clientsById[c.clientId], (id) => !!usersById[id]) === filtroAccount)
            && (!stato || (c.status || 'Bozza') === stato)
            && (!needle || [c.topic, c.focus, c.copy, c.format].some((x) => (x || '').toLowerCase().includes(needle))));
    }, [items, clienteId, filtroCliente, filtroAccount, vista, stato, q, clientsById, usersById]);
    const giorni = useMemo(() => perGiorno(filtrati, nome), [filtrati, nome]);

    // ── scrittura ────────────────────────────────────────────────────────
    const salva = async (id: string, patch: Partial<Item>) => {
        const prima = items.find((c) => c.id === id);
        setItems((xs) => xs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
        try { await updateEditorialContent(id, patch); }
        catch (e: any) {
            if (prima) setItems((xs) => xs.map((c) => (c.id === id ? prima : c)));
            toast.error('Non salvato: ' + (e?.message || 'riprova'));
        }
    };
    const crea = async (giorno: string, cliente = (vista === 'mese' ? clienteId : filtroCliente || clienteId), apri = true) => {
        if (!cliente) { toast.info('Scegli prima il cliente.'); return; }
        const data = nuovoContenuto(cliente, giorno);
        try {
            const id = await addEditorialContent(data);
            setItems((xs) => [...xs, { id, ...data }]);
            if (apri) { if (vista === 'mese') setEspanso(id); else setAperto(id); }
        } catch (e: any) { toast.error('Non creato: ' + (e?.message || 'riprova')); }
    };
    const duplica = async (c: Item) => {
        const { id: _id, publishResults: _p, approval: _a, publishAlert: _pa, createdAt: _c, updatedAt: _u, ...rest } = c as any;
        const data = { ...rest, status: 'Bozza' };
        try { const id = await addEditorialContent(data); setItems((xs) => [...xs, { id, ...data }]); toast.success('Duplicato come bozza'); }
        catch (e: any) { toast.error('Non duplicato: ' + (e?.message || 'riprova')); }
    };
    const elimina = async (c: Item) => {
        if (!window.confirm(`Eliminare «${titoloDi(c)}» del ${giornoDi(c.publicationDate) ?? ''}? Non si recupera.`)) return;
        setItems((xs) => xs.filter((x) => x.id !== c.id));
        setAperto(null); setMenu(null);
        try { await deleteEditorialContent(c.id); toast.success('Eliminato'); }
        catch (e: any) { setItems((xs) => [...xs, c]); toast.error('Non eliminato: ' + (e?.message || 'riprova')); }
    };
    const sposta = (c: Item, giorno: string) => { if (giorno && giorno !== giornoDi(c.publicationDate)) void salva(c.id, { publicationDate: suGiorno(c, giorno) }); };

    if (!now || isLoadingLayout || !currentUser || !mese) return <div className="p-8 text-sm text-[#5A5850]">Sto preparando il piano…</div>;

    // ── testata ──────────────────────────────────────────────────────────
    const settimanale = vista === 'settimana' || vista === 'account';
    const periodo = settimanale ? etichettaSettimana(lunedi) : nomeMese(mese);
    const dentroMese = vista === 'mese' ? filtrati.filter((c) => (giornoDi(c.publicationDate) ?? '').startsWith(mese)) : vista === 'calendario' ? filtrati : filtrati;
    const dove = settimanale ? 'questa settimana' : `a ${nomeMese(mese).split(' ')[0]}`;
    const chiVede = vista === 'mese' ? clienteId : filtroCliente;
    const chiAccount = vista !== 'mese' && filtroAccount ? `degli account di ${usersById[filtroAccount]?.name.split(' ')[0] ?? ''} ` : '';
    const frase = loading ? 'Sto leggendo i contenuti…' : riepilogo(dentroMese, oggi, (chiVede ? `per ${nome(chiVede)} ` : chiAccount ? `per i clienti ${chiAccount}` : 'per tutti i clienti ') + dove);
    const indietro = () => (settimanale ? setLunedi(aggiungiGiorni(lunedi, -7)) : setMese(spostaMese(mese, -1)));
    const avanti = () => (settimanale ? setLunedi(aggiungiGiorni(lunedi, 7)) : setMese(spostaMese(mese, 1)));
    const adesso = () => { setMese(meseDi(now)); setLunedi(lunediDi(oggi)); };
    const apertoItem = aperto ? items.find((c) => c.id === aperto) ?? null : null;

    return (
        <div className="flex h-full flex-col gap-5 px-8 py-7 pb-10">
            <datalist id="formati-ped">{FORMATI.map((f) => <option key={f} value={f} />)}</datalist>
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                        <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Contenuti</h1>
                        <p className="text-sm text-[#5A5850]" aria-live="polite">{frase}</p>
                    </div>
                    <ContenutiNav />
                </div>
                <div className="flex items-center gap-2">
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca topic, focus, caption" aria-label="Cerca"
                        className="h-10 w-64 rounded-[10px] border border-[#DEDAD0] bg-white px-3 text-sm outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
                    <button type="button" onClick={() => crea(settimanale ? (oggi >= lunedi && oggi < aggiungiGiorni(lunedi, 7) ? oggi : lunedi) : oggi.startsWith(mese) ? oggi : `${mese}-01`)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#FFD21F] px-4 text-sm font-semibold text-[#0F0F0D] hover:bg-[#E8B90F]">
                        <Plus className="h-4 w-4" aria-hidden />Nuovo contenuto
                    </button>
                </div>
            </header>

            <FilterBar>
                <Segmented value={vista} onChange={(v) => scegliVista(v as Vista)} options={[{ value: 'account', label: 'Settimana per account' }, { value: 'settimana', label: 'Settimana' }, { value: 'calendario', label: 'Calendario' }, { value: 'mese', label: 'Mese per cliente' }]} />
                <span className="inline-flex h-9 items-center gap-1 rounded-full border border-[#DEDAD0] bg-white px-1">
                    <button type="button" onClick={indietro} aria-label="Periodo prima" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#ECE9E1]"><ChevronLeft className="h-4 w-4" /></button>
                    <span className="min-w-[150px] text-center text-[13px] font-semibold capitalize">{periodo}</span>
                    <button type="button" onClick={avanti} aria-label="Periodo dopo" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#ECE9E1]"><ChevronRight className="h-4 w-4" /></button>
                </span>
                <button type="button" onClick={adesso} className="h-9 rounded-full border border-[#DEDAD0] bg-white px-3 text-[13px] font-semibold hover:bg-[#FAF9F5]">Oggi</button>
                {vista === 'mese'
                    ? <PillSelect label="Cliente" allLabel="scegli" value={clienteId} onChange={scegliCliente} options={attivi.map((c) => ({ value: c.id, label: c.name }))} />
                    : <PillSelect label="Cliente" allLabel="tutti" value={filtroCliente} onChange={setFiltroCliente} options={attivi.map((c) => ({ value: c.id, label: c.name }))} />}
                <PillSelect label="Stato" allLabel="tutti" value={stato} onChange={setStato} options={STATI.map((s) => ({ value: s, label: s }))} />
                {vista !== 'mese' && <PillSelect label="Account" allLabel="tutti" value={filtroAccount} onChange={setFiltroAccount} options={accounts.map((u) => ({ value: u.id, label: u.name }))} />}
                {(stato || q || (vista !== 'mese' && (filtroCliente || filtroAccount))) && <ResetLink onClick={() => { setStato(''); setQ(''); setFiltroCliente(''); setFiltroAccount(''); }} />}
            </FilterBar>

            {vista === 'mese' && (
                <MeseView
                    mese={mese} oggi={oggi} cliente={clienteId ? clientsById[clienteId] : undefined} giorni={giorni} loading={loading}
                    espanso={espanso} setEspanso={setEspanso} menu={menu} setMenu={setMenu}
                    salva={salva} crea={(g) => crea(g)} duplica={duplica} elimina={elimina} sposta={sposta}
                    filtrando={!!(stato || q)}
                />
            )}
            {vista === 'account' && (
                <AccountView lunedi={lunedi} oggi={oggi} items={filtrati} loading={loading} clientsById={clientsById} usersById={usersById} io={currentUser.id}
                    onApri={setAperto} trascinato={trascinato} setTrascinato={setTrascinato} sposta={(id, g) => { const c = items.find((x) => x.id === id); if (c) sposta(c, g); }} />
            )}
            {vista === 'settimana' && (
                <SettimanaView lunedi={lunedi} oggi={oggi} giorni={giorni} loading={loading} clientsById={clientsById} onApri={setAperto} onNuovo={(g) => crea(g)}
                    trascinato={trascinato} setTrascinato={setTrascinato} sposta={(id, g) => { const c = items.find((x) => x.id === id); if (c) sposta(c, g); }} />
            )}
            {vista === 'calendario' && (
                <CalendarioView mese={mese} oggi={oggi} giorni={giorni} loading={loading} clientsById={clientsById} onApri={setAperto} unCliente={!!filtroCliente}
                    trascinato={trascinato} setTrascinato={setTrascinato} sposta={(id, g) => { const c = items.find((x) => x.id === id); if (c) sposta(c, g); }} />
            )}

            {apertoItem && (
                <Pannello c={apertoItem} cliente={clientsById[apertoItem.clientId]} clienti={attivi} onClose={() => setAperto(null)} salva={salva} duplica={duplica} elimina={elimina} sposta={sposta} />
            )}
        </div>
    );
}

/* ─── Mese per cliente: la tabella dell'Excel ─────────────────────────────────── */

function MeseView({ mese, oggi, cliente, giorni, loading, espanso, setEspanso, menu, setMenu, salva, crea, duplica, elimina, sposta, filtrando }: {
    mese: string; oggi: string; cliente?: Client; giorni: Record<string, Item[]>; loading: boolean;
    espanso: string | null; setEspanso: (id: string | null) => void; menu: string | null; setMenu: (id: string | null) => void;
    salva: (id: string, patch: Partial<Item>) => void; crea: (g: string) => void; duplica: (c: Item) => void; elimina: (c: Item) => void; sposta: (c: Item, g: string) => void;
    filtrando: boolean;
}) {
    if (!cliente) return <div className={cn(card, 'p-8 text-sm text-[#5A5850]')}>Scegli un cliente dal filtro «Cliente» per vedere il suo mese giorno per giorno.</div>;
    const days = giorniDelMese(mese);
    return (
        <section aria-label={`Piano di ${cliente.name}`} className={cn(card, 'overflow-hidden')}>
            <div className="flex items-center gap-3 border-b border-[#ECE9E1] px-5 py-3">
                <ClientMark client={cliente} size={28} />
                <h2 className="text-[15px] font-semibold">{cliente.name}</h2>
                <span className="text-xs text-[#5A5850]">· {nomeMese(mese)}</span>
                <Link href={`/clienti/${cliente.id}`} className="ml-auto text-xs font-semibold text-[#8A6A00] hover:underline">Scheda cliente</Link>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[1180px] border-collapse text-left">
                    <thead>
                        <tr className="border-b border-[#ECE9E1] bg-[#FAF9F5] text-[11px] font-semibold text-[#5A5850]">
                            <th className="w-[74px] px-3 py-2">Giorno</th>
                            <th className="w-[150px] px-2 py-2">Stato</th>
                            <th className="w-[170px] px-2 py-2">Topic</th>
                            <th className="w-[150px] px-2 py-2">Formato</th>
                            <th className="px-2 py-2">Focus</th>
                            <th className="w-[340px] px-2 py-2">Canali</th>
                            <th className="w-[220px] px-2 py-2">Caption</th>
                            <th className="w-[44px] px-2 py-2"><span className="sr-only">Azioni</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading && Array.from({ length: 8 }).map((_, i) => (
                            <tr key={`s${i}`} className="border-b border-[#ECE9E1]"><td colSpan={8} className="px-3 py-2"><div className="h-7 animate-pulse rounded bg-[#ECE9E1]" /></td></tr>
                        ))}
                        {!loading && days.map((g) => {
                            const list = giorni[g] ?? [];
                            if (filtrando && list.length === 0) return null;
                            const isToday = g === oggi;
                            const tint = isToday ? 'bg-[#FFF8DC]' : weekend(g) ? 'bg-[#FAF9F5]' : '';
                            const giornoCell = (first: boolean, piu = false) => (
                                <td className={cn('px-3 align-top', first ? 'pt-2.5' : '')}>
                                    {first && (
                                        <span className="flex items-start gap-1.5">
                                            <span className={cn('flex flex-col leading-tight', isToday && 'font-semibold')}>
                                                <span className={cn('text-[10.5px] font-semibold', isToday ? 'text-[#8A6A00]' : 'text-[#77746B]')}>{sigla(g)}</span>
                                                <span className="text-[15px] font-semibold">{Number(g.slice(8))}</span>
                                            </span>
                                            {piu && (
                                                <button type="button" onClick={() => crea(g)} aria-label={`Altro contenuto il ${Number(g.slice(8))}`} title="Altro contenuto in questo giorno"
                                                    className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-md text-[#B8B5AC] opacity-0 hover:bg-[#ECE9E1] hover:text-[#0F0F0D] focus:opacity-100 group-hover:opacity-100"><Plus className="h-3.5 w-3.5" /></button>
                                            )}
                                        </span>
                                    )}
                                </td>
                            );
                            if (list.length === 0) {
                                return (
                                    <tr key={g} className={cn('group border-b border-[#ECE9E1]', tint)}>
                                        {giornoCell(true)}
                                        <td colSpan={7} className="px-2 py-1.5">
                                            <button type="button" onClick={() => crea(g)} className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-[#8C897F] opacity-0 hover:bg-[#ECE9E1] hover:text-[#0F0F0D] focus:opacity-100 group-hover:opacity-100">
                                                <Plus className="h-3.5 w-3.5" aria-hidden />Aggiungi un contenuto il {Number(g.slice(8))}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            }
                            return (
                                <React.Fragment key={g}>
                                    {list.map((c, i) => {
                                        const late = inRitardo(c, oggi);
                                        const open = espanso === c.id;
                                        return (
                                            <React.Fragment key={c.id}>
                                                <tr className={cn('group border-b border-[#ECE9E1] align-middle', tint, open && 'border-b-0')}>
                                                    {giornoCell(i === 0, true)}
                                                    <td className="px-2 py-1.5">
                                                        <span className="flex flex-col gap-0.5">
                                                            <StatoSelect value={c.status} onChange={(v) => salva(c.id, { status: v })} />
                                                            {late && <span className="text-[10.5px] font-semibold text-[#C4442A]">in ritardo</span>}
                                                        </span>
                                                    </td>
                                                    <td className="px-1 py-1.5"><Cella value={c.topic || ''} onSave={(v) => salva(c.id, { topic: v })} placeholder="Topic" ariaLabel="Topic" /></td>
                                                    <td className="px-1 py-1.5"><Cella value={c.format || ''} onSave={(v) => salva(c.id, { format: v })} placeholder="Formato" list="formati-ped" ariaLabel="Formato" /></td>
                                                    <td className="px-1 py-1.5"><Cella value={c.focus || ''} onSave={(v) => salva(c.id, { focus: v })} placeholder="Di cosa parla" ariaLabel="Focus" className="font-semibold" /></td>
                                                    <td className="px-2 py-1.5"><Canali c={c} nowrap onToggle={(k) => salva(c.id, { [k]: !(c as any)[k] } as Partial<Item>)} /></td>
                                                    <td className="px-2 py-1.5">
                                                        <button type="button" onClick={() => setEspanso(open ? null : c.id)} aria-expanded={open}
                                                            className={cn('block w-full truncate rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-[#ECE9E1]', c.copy ? 'text-[#3F3D38]' : 'text-[#B8B5AC]')}>
                                                            {c.copy ? c.copy.split('\n')[0] : 'Scrivi la caption'}
                                                        </button>
                                                    </td>
                                                    <td className="relative px-2 py-1.5">
                                                        <button type="button" onClick={() => setMenu(menu === c.id ? null : c.id)} aria-label="Altre azioni" aria-expanded={menu === c.id} className="flex h-8 w-8 items-center justify-center rounded-md text-[#5A5850] hover:bg-[#ECE9E1]"><MoreHorizontal className="h-4 w-4" /></button>
                                                        {menu === c.id && (
                                                            <div role="menu" className="absolute right-2 top-10 z-20 flex w-56 flex-col rounded-xl border border-[#DEDAD0] bg-white p-1 shadow-[0_8px_24px_rgba(20,21,24,0.12)]">
                                                                <button role="menuitem" type="button" onClick={() => { setMenu(null); duplica(c); }} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] hover:bg-[#F3F1EA]"><Copy className="h-4 w-4" />Duplica come bozza</button>
                                                                <label className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] hover:bg-[#F3F1EA]">Sposta al
                                                                    <input type="date" defaultValue={giornoDi(c.publicationDate) ?? ''} onChange={(e) => { setMenu(null); sposta(c, e.target.value); }} className="h-7 flex-1 rounded border border-[#DEDAD0] px-1 text-xs" />
                                                                </label>
                                                                <Link role="menuitem" href={`/editorial-plan?apri=${c.id}`} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] hover:bg-[#F3F1EA]"><ExternalLink className="h-4 w-4" />Scheda completa (media, pubblica)</Link>
                                                                <button role="menuitem" type="button" onClick={() => elimina(c)} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-[#C4442A] hover:bg-[#FBEFEC]"><Trash2 className="h-4 w-4" />Elimina</button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                                {open && (
                                                    <tr className={cn('border-b border-[#ECE9E1]', tint)}>
                                                        <td />
                                                        <td colSpan={7} className="px-2 pb-4">
                                                            <div className="grid gap-3 rounded-xl border border-[#ECE9E1] bg-[#FAF9F5] p-3 lg:grid-cols-[1fr_320px]">
                                                                <label className="flex flex-col gap-1 text-xs font-semibold text-[#5A5850]">Caption
                                                                    <TestoLungo value={c.copy || ''} onSave={(v) => salva(c.id, { copy: v })} placeholder="Il testo che esce sul profilo" rows={7} ariaLabel="Caption" />
                                                                </label>
                                                                <div className="flex flex-col gap-3">
                                                                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#5A5850]">Hashtag
                                                                        <Cella value={c.tags || ''} onSave={(v) => salva(c.id, { tags: v })} placeholder="#promo #suzuki" ariaLabel="Hashtag" className="border-[#DEDAD0] bg-white" />
                                                                    </label>
                                                                    <label className="flex flex-col gap-1 text-xs font-semibold text-[#5A5850]">Note per il team
                                                                        <TestoLungo value={c.customFields?.note || ''} onSave={(v) => salva(c.id, { customFields: { ...(c.customFields || {}), note: v } })} placeholder="Grafica, riferimenti, link" rows={3} ariaLabel="Note" />
                                                                    </label>
                                                                    <button type="button" onClick={() => setEspanso(null)} className="self-end text-xs font-semibold text-[#5A5850] hover:text-[#0F0F0D]">Chiudi</button>
                                                                </div>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

/* ─── Settimana per account: una riga per persona, sette giorni ─────────────────────────────────── */

function AccountView({ lunedi, oggi, items, loading, clientsById, usersById, io, onApri, trascinato, setTrascinato, sposta }: {
    lunedi: string; oggi: string; items: Item[]; loading: boolean; clientsById: Record<string, Client>; usersById: Record<string, User>; io: string;
    onApri: (id: string) => void; trascinato: string | null; setTrascinato: (id: string | null) => void; sposta: (id: string, g: string) => void;
}) {
    const [sopra, setSopra] = useState<string | null>(null);
    const days = Array.from({ length: 7 }, (_, i) => aggiungiGiorni(lunedi, i));
    const gruppi = perAccount(items, (cid) => accountDi(clientsById[cid], (id) => !!usersById[id]), (id) => usersById[id]?.name ?? '', io);
    const nomeCliente = (id: string) => clientsById[id]?.name ?? '';
    if (loading) return <div className="flex flex-col gap-3">{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-[#ECE9E1]" />)}</div>;
    if (gruppi.length === 0) return <div className={cn(card, 'p-8 text-sm text-[#5A5850]')}>Nessun contenuto in questa settimana.</div>;
    return (
        <div className="flex flex-col gap-4">
            <div className="sticky top-0 z-10 hidden grid-cols-[200px_repeat(7,minmax(0,1fr))] gap-2 bg-[#F3F1EA] py-1 xl:grid">
                <span />
                {days.map((g) => (
                    <span key={g} className={cn('rounded-lg px-2 py-1 text-xs font-semibold', g === oggi ? 'bg-[#FFF8DC] text-[#8A6A00]' : 'text-[#5A5850]')}>{sigla(g)} {Number(g.slice(8))}{g === oggi ? ' · oggi' : ''}</span>
                ))}
            </div>
            {gruppi.map(({ accountId, items: list }) => {
                const u = accountId ? usersById[accountId] : undefined;
                const g = perGiorno(list, nomeCliente);
                const usciti = list.filter((c) => chiuso(c.status)).length;
                const ritardo = list.filter((c) => inRitardo(c, oggi)).length;
                const clientiN = new Set(list.map((c) => c.clientId)).size;
                return (
                    <section key={accountId ?? 'nessuno'} aria-label={u ? `Piano di ${u.name}` : 'Clienti senza account'} className={cn(card, 'grid grid-cols-1 overflow-hidden xl:grid-cols-[200px_repeat(7,minmax(0,1fr))]')}>
                        <div className="flex items-center gap-3 border-b border-[#ECE9E1] bg-[#FAF9F5] p-4 xl:flex-col xl:items-start xl:border-b-0 xl:border-r">
                            {u ? (
                                <Avatar className="h-10 w-10"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-xs">{getInitials(u.name)}</AvatarFallback></Avatar>
                            ) : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ECE9E1] text-xs font-semibold text-[#5A5850]">?</span>}
                            <span className="flex flex-col gap-0.5">
                                <span className="text-[15px] font-semibold leading-tight">{u ? u.name : 'Senza account'}{accountId === io ? ' (tu)' : ''}</span>
                                <span className="text-xs text-[#5A5850]">{list.length} {list.length === 1 ? 'contenuto' : 'contenuti'} · {clientiN} {clientiN === 1 ? 'cliente' : 'clienti'}</span>
                                <span className="text-xs text-[#5A5850]">{usciti} {usciti === 1 ? 'uscito' : 'usciti'}{ritardo > 0 && <span className="font-semibold text-[#C4442A]"> · {ritardo} in ritardo</span>}</span>
                            </span>
                        </div>
                        {days.map((d) => {
                            const key = `${accountId}|${d}`;
                            const dayList = g[d] ?? [];
                            return (
                                <div key={d}
                                    onDragOver={(e) => { if (trascinato) { e.preventDefault(); setSopra(key); } }} onDragLeave={() => setSopra((s) => (s === key ? null : s))}
                                    onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); setSopra(null); setTrascinato(null); if (id) sposta(id, d); }}
                                    className={cn('flex min-h-[96px] flex-col gap-1.5 border-b border-[#ECE9E1] p-2 xl:border-b-0 xl:border-r last:border-r-0', weekend(d) && 'bg-[#FAF9F5]', d === oggi && 'bg-[#FFFCEE]', sopra === key && 'ring-2 ring-inset ring-[#FFD21F]')}>
                                    <span className="text-[11px] font-semibold text-[#77746B] xl:hidden">{sigla(d)} {Number(d.slice(8))}</span>
                                    {dayList.map((c) => <Scheda key={c.id} c={c} cliente={clientsById[c.clientId]} onApri={() => onApri(c.id)} onDragStart={() => setTrascinato(c.id)} oggi={oggi} compact conStato />)}
                                </div>
                            );
                        })}
                    </section>
                );
            })}
        </div>
    );
}

/* ─── Settimana di tutti i clienti ─────────────────────────────────── */

function Scheda({ c, cliente, onApri, onDragStart, oggi, compact, senzaNome, conStato }: { c: Item; cliente?: Client; onApri: () => void; onDragStart: () => void; oggi: string; compact?: boolean; senzaNome?: boolean; conStato?: boolean }) {
    const tone = statoTone(c.status || 'Bozza');
    const late = inRitardo(c, oggi);
    const color = clientColor(cliente) ?? '#DEDAD0';
    if (compact && conStato) {
        return (
            <button type="button" draggable={!chiuso(c.status)} onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); onDragStart(); }} onClick={onApri}
                title={`${cliente?.name ?? ''} · ${titoloDi(c)} · ${c.status || 'Bozza'}`}
                className={cn('flex w-full flex-col gap-0.5 rounded-lg border px-2 py-1.5 text-left hover:border-[#0F0F0D]', late ? 'border-[#E8B4A6] bg-[#FBEFEC]' : 'border-[#ECE9E1] bg-white', chiuso(c.status) && 'opacity-70')}
                style={{ borderLeft: `3px solid ${color}` }}>
                <span className="truncate text-[10.5px] font-semibold text-[#5A5850]">{cliente?.name ?? 'Cliente'}</span>
                <span className="line-clamp-2 text-[12px] font-semibold leading-snug">{titoloDi(c)}</span>
                <span className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="rounded-full px-1.5 py-px font-semibold" style={{ background: tone.bg, color: tone.fg }}>{c.status || 'Bozza'}</span>
                    {c.format && <span className="truncate text-[#77746B]">{c.format}</span>}
                </span>
            </button>
        );
    }
    if (compact) {
        return (
            <button type="button" draggable={!chiuso(c.status)} onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); onDragStart(); }} onClick={onApri}
                title={`${cliente?.name ?? ''} · ${titoloDi(c)} · ${c.status || 'Bozza'}`}
                className={cn('flex w-full items-center gap-1.5 truncate rounded-md border px-1.5 py-1 text-left text-[11.5px] hover:border-[#0F0F0D]', late ? 'border-[#E8B4A6] bg-[#FBEFEC]' : 'border-[#ECE9E1] bg-white', chiuso(c.status) && 'opacity-70')}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                <span className="truncate">{!senzaNome && <span className="font-semibold">{cliente?.name?.split(' ')[0] ?? ''} </span>}{titoloDi(c)}</span>
            </button>
        );
    }
    return (
        <button type="button" draggable={!chiuso(c.status)} onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.id); onDragStart(); }} onClick={onApri}
            className={cn('flex w-full flex-col gap-2 rounded-xl border bg-white p-3 pl-3.5 text-left transition-shadow hover:shadow-[0_2px_12px_rgba(20,21,24,0.08)]', late ? 'border-[#E8B4A6]' : 'border-[#ECE9E1]', chiuso(c.status) && 'opacity-75')}
            style={{ borderLeft: `4px solid ${color}` }}>
            <span className="flex items-center gap-2">
                <ClientMark client={cliente} size={20} />
                <span className="truncate text-[11.5px] font-semibold text-[#5A5850]">{cliente?.name ?? 'Cliente'}</span>
                {oraDi(c.publicationDate) && <span className="ml-auto text-[11px] font-semibold text-[#5A5850]">{oraDi(c.publicationDate)}</span>}
            </span>
            <span className="line-clamp-2 text-[13.5px] font-semibold leading-snug">{titoloDi(c)}</span>
            <span className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ background: tone.bg, color: tone.fg }}>{c.status || 'Bozza'}</span>
                {c.format && <span className="text-[11px] text-[#5A5850]">{c.format}</span>}
            </span>
            <Canali c={c} size="sm" />
        </button>
    );
}

function SettimanaView({ lunedi, oggi, giorni, loading, clientsById, onApri, onNuovo, trascinato, setTrascinato, sposta }: {
    lunedi: string; oggi: string; giorni: Record<string, Item[]>; loading: boolean; clientsById: Record<string, Client>; onApri: (id: string) => void; onNuovo: (g: string) => void;
    trascinato: string | null; setTrascinato: (id: string | null) => void; sposta: (id: string, g: string) => void;
}) {
    const [sopra, setSopra] = useState<string | null>(null);
    const days = Array.from({ length: 7 }, (_, i) => aggiungiGiorni(lunedi, i));
    return (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
            {days.map((g) => {
                const list = giorni[g] ?? [];
                const isToday = g === oggi;
                return (
                    <section key={g} aria-label={`${sigla(g)} ${Number(g.slice(8))}`}
                        onDragOver={(e) => { if (trascinato) { e.preventDefault(); setSopra(g); } }} onDragLeave={() => setSopra((s) => (s === g ? null : s))}
                        onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); setSopra(null); setTrascinato(null); if (id) sposta(id, g); }}
                        className={cn(card, 'flex min-h-[220px] flex-col overflow-hidden', weekend(g) && 'bg-[#FAF9F5]', sopra === g && 'ring-[3px] ring-[#FFD21F]')}>
                        <div className={cn('flex items-center justify-between border-b border-[#ECE9E1] px-3 py-2.5', isToday && 'bg-[#FFF8DC]')}>
                            <span className="flex items-baseline gap-1.5">
                                <span className={cn('text-[11px] font-semibold', isToday ? 'text-[#8A6A00]' : 'text-[#77746B]')}>{sigla(g)}</span>
                                <span className="text-[17px] font-semibold">{Number(g.slice(8))}</span>
                                {isToday && <span className="text-[11px] font-semibold text-[#8A6A00]">oggi</span>}
                            </span>
                            <span className="text-xs font-semibold text-[#5A5850]">{loading ? '…' : list.length}</span>
                        </div>
                        <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-2.5">
                            {loading && <div className="h-24 animate-pulse rounded-xl bg-[#ECE9E1]" />}
                            {!loading && list.map((c) => <Scheda key={c.id} c={c} cliente={clientsById[c.clientId]} onApri={() => onApri(c.id)} onDragStart={() => setTrascinato(c.id)} oggi={oggi} />)}
                            {!loading && <button type="button" onClick={() => onNuovo(g)} className="mt-auto inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-dashed border-[#DEDAD0] text-xs font-semibold text-[#8C897F] hover:border-[#0F0F0D] hover:text-[#0F0F0D]"><Plus className="h-3.5 w-3.5" />Aggiungi</button>}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

/* ─── Calendario del mese ─────────────────────────────────── */

function CalendarioView({ mese, oggi, giorni, loading, clientsById, onApri, trascinato, setTrascinato, sposta, unCliente }: {
    unCliente?: boolean; mese: string; oggi: string; giorni: Record<string, Item[]>; loading: boolean; clientsById: Record<string, Client>; onApri: (id: string) => void;
    trascinato: string | null; setTrascinato: (id: string | null) => void; sposta: (id: string, g: string) => void;
}) {
    const [sopra, setSopra] = useState<string | null>(null);
    const [tutti, setTutti] = useState<string | null>(null);
    const grid = grigliaMese(mese);
    return (
        <section aria-label={`Calendario di ${nomeMese(mese)}`} className={cn(card, 'overflow-hidden')}>
            <div className="grid grid-cols-7 border-b border-[#ECE9E1] bg-[#FAF9F5] text-[11px] font-semibold text-[#5A5850]">
                {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map((d) => <div key={d} className="px-3 py-2">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
                {grid.map((g) => {
                    const list = giorni[g] ?? [];
                    const fuori = !g.startsWith(mese);
                    const isToday = g === oggi;
                    const max = tutti === g ? list.length : 4;
                    return (
                        <div key={g}
                            onDragOver={(e) => { if (trascinato) { e.preventDefault(); setSopra(g); } }} onDragLeave={() => setSopra((s) => (s === g ? null : s))}
                            onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); setSopra(null); setTrascinato(null); if (id) sposta(id, g); }}
                            className={cn('flex min-h-[130px] flex-col gap-1 border-b border-r border-[#ECE9E1] p-1.5', fuori && 'bg-[#FAF9F5]', sopra === g && 'bg-[#FFF8DC] ring-2 ring-inset ring-[#FFD21F]')}>
                            <span className={cn('flex h-6 w-6 items-center justify-center self-start rounded-full text-[12px] font-semibold', isToday ? 'bg-[#FFD21F] text-[#0F0F0D]' : fuori ? 'text-[#B8B5AC]' : 'text-[#0F0F0D]')}>{Number(g.slice(8))}</span>
                            {loading && !fuori && <div className="h-5 animate-pulse rounded bg-[#ECE9E1]" />}
                            {!loading && list.slice(0, max).map((c) => <Scheda key={c.id} c={c} cliente={clientsById[c.clientId]} onApri={() => onApri(c.id)} onDragStart={() => setTrascinato(c.id)} oggi={oggi} compact senzaNome={unCliente} />)}
                            {!loading && list.length > max && <button type="button" onClick={() => setTutti(g)} className="self-start px-1 text-[11px] font-semibold text-[#8A6A00] hover:underline">e altri {list.length - max}</button>}
                            {!loading && tutti === g && list.length > 4 && <button type="button" onClick={() => setTutti(null)} className="self-start px-1 text-[11px] font-semibold text-[#5A5850] hover:underline">meno</button>}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

/* ─── Pannello di un contenuto (Settimana e Calendario) ─────────────────────────────────── */

function Pannello({ c, cliente, clienti, onClose, salva, duplica, elimina, sposta }: {
    c: Item; cliente?: Client; clienti: Client[]; onClose: () => void;
    salva: (id: string, patch: Partial<Item>) => void; duplica: (c: Item) => void; elimina: (c: Item) => void; sposta: (c: Item, g: string) => void;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    const field = 'flex flex-col gap-1 text-xs font-semibold text-[#5A5850]';
    const box = 'border-[#DEDAD0] bg-white';
    return (
        <Portal>
            <div className="fixed inset-0 z-[60] bg-[#0F0F0D]/25" onClick={onClose} aria-hidden />
            <aside role="dialog" aria-modal="true" aria-label={titoloDi(c)} className="fixed inset-y-0 right-0 z-[61] flex w-full max-w-[520px] flex-col bg-[#F3F1EA] text-[#0F0F0D] shadow-[-12px_0_40px_rgba(20,21,24,0.18)]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
                <div className="flex items-center gap-3 border-b border-[#DEDAD0] bg-white px-5 py-4">
                    <ClientMark client={cliente} size={30} />
                    <span className="flex min-w-0 flex-col">
                        <span className="truncate text-xs font-semibold text-[#5A5850]">{cliente?.name ?? 'Cliente'}</span>
                        <span className="truncate text-[15px] font-semibold">{titoloDi(c)}</span>
                    </span>
                    <button type="button" onClick={onClose} aria-label="Chiudi" className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#ECE9E1]"><X className="h-4 w-4" /></button>
                </div>
                <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-5">
                    <div className="grid grid-cols-2 gap-3">
                        <label className={field}>Giorno
                            <input type="date" value={giornoDi(c.publicationDate) ?? ''} onChange={(e) => sposta(c, e.target.value)} className="h-9 rounded-md border border-[#DEDAD0] bg-white px-2 text-[13px] text-[#0F0F0D]" />
                        </label>
                        <div className={field}>Stato<StatoSelect value={c.status} onChange={(v) => salva(c.id, { status: v })} /></div>
                    </div>
                    <CalendarioClienteToggle c={c} onChange={(v) => salva(c.id, { calendarioCliente: v } as Partial<Item>)} />
                    <label className={field}>Cliente
                        <select value={c.clientId} onChange={(e) => salva(c.id, { clientId: e.target.value })} className="h-9 rounded-md border border-[#DEDAD0] bg-white px-2 text-[13px] text-[#0F0F0D]">
                            {clienti.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                    </label>
                    <label className={field}>Focus — di cosa parla<Cella value={c.focus || ''} onSave={(v) => salva(c.id, { focus: v })} placeholder="Es. Nissan Juke" ariaLabel="Focus" className={cn(box, 'font-semibold')} /></label>
                    <div className="grid grid-cols-2 gap-3">
                        <label className={field}>Topic<Cella value={c.topic || ''} onSave={(v) => salva(c.id, { topic: v })} placeholder="Es. Auto nuove" ariaLabel="Topic" className={box} /></label>
                        <label className={field}>Formato<Cella value={c.format || ''} onSave={(v) => salva(c.id, { format: v })} placeholder="Reel, Post…" list="formati-ped" ariaLabel="Formato" className={box} /></label>
                    </div>
                    <div className={field}>Canali<Canali c={c} onToggle={(k) => salva(c.id, { [k]: !(c as any)[k] } as Partial<Item>)} /></div>
                    <label className={field}>Caption<TestoLungo value={c.copy || ''} onSave={(v) => salva(c.id, { copy: v })} placeholder="Il testo che esce sul profilo" rows={8} ariaLabel="Caption" /></label>
                    <label className={field}>Hashtag<Cella value={c.tags || ''} onSave={(v) => salva(c.id, { tags: v })} placeholder="#promo" ariaLabel="Hashtag" className={box} /></label>
                    <label className={field}>Note per il team<TestoLungo value={c.customFields?.note || ''} onSave={(v) => salva(c.id, { customFields: { ...(c.customFields || {}), note: v } })} placeholder="Grafica, riferimenti, link" rows={3} ariaLabel="Note" /></label>
                    {c.customFields?.statoExcel && <p className="text-xs text-[#77746B]">Nell'Excel era: «{c.customFields.statoExcel}».</p>}
                </div>
                <div className="flex items-center gap-2 border-t border-[#DEDAD0] bg-white px-5 py-3">
                    <Link href={`/editorial-plan?apri=${c.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-3 text-[13px] font-semibold hover:bg-[#FAF9F5]"><ExternalLink className="h-4 w-4" />Scheda completa</Link>
                    <button type="button" onClick={() => duplica(c)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-3 text-[13px] font-semibold hover:bg-[#FAF9F5]"><Copy className="h-4 w-4" />Duplica</button>
                    <button type="button" onClick={() => elimina(c)} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold text-[#C4442A] hover:bg-[#FBEFEC]"><Trash2 className="h-4 w-4" />Elimina</button>
                </div>
            </aside>
        </Portal>
    );
}

/** Mostrare il contenuto nel calendario del cliente (area cliente › Contenuti). Le bozze si vedono solo come segnaposto. */
function CalendarioClienteToggle({ c, onChange }: { c: Item; onChange: (v: boolean) => void }) {
    const bozza = (c.status || 'Bozza') === 'Bozza' && (c as any).approval?.status !== 'changes';
    if (!bozza) return <p className="rounded-lg bg-white px-3 py-2 text-xs text-[#5A5850]">Il cliente lo vede già nel suo calendario, intero.</p>;
    const on = (c as any).calendarioCliente === true;
    return (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#DEDAD0] bg-white px-3 py-2.5">
            <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0F0F0D]" />
            <span className="flex flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-[#0F0F0D]">Mostra nel calendario del cliente</span>
                <span className="text-xs text-[#77746B]">Da bozza vede solo giorno, titolo, formato e canali. Testi e grafiche quando glielo mandi da approvare.</span>
            </span>
        </label>
    );
}
