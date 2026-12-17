'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { addSharedCalendar, deleteCalendarActivity, deleteSharedCalendar, updateSharedCalendar } from '@/lib/actions';
import { agendaBetween, type AgendaItem } from '@/lib/agenda';
import { dayLabel, monthGrid, monthLabel } from '@/lib/calendario';
import { localDay } from '@/lib/cruscotto';
import { isAdminUser } from '@/lib/roles';
import type { CalendarActivity, SharedCalendar } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { CalendarActivityForm } from '@/components/calendar-activity-form';
import { LavoroNav } from '@/components/lavoro-nav';
import { authFetch } from '@/lib/client-api-auth';
import { RefreshCw } from 'lucide-react';

/*
 * Calendari condivisi: «Shooting», «Eventi clienti», «Fiere»… Ognuno è un elenco di attività che vedono tutti, a
 * prescindere da chi le ha create. A sinistra i calendari con la prossima attività; a destra il mese in piccolo e il
 * programma, con creazione e modifica delle attività sul posto.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const PALETTE = ['#FFD21F', '#2E63E8', '#0E8A7E', '#7B4FE0', '#C4442A', '#1F8A5B', '#E07A2F', '#8C897F'];
const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

export default function CalendariPage() {
    const { currentUser, isLoadingLayout, calendarActivities, users, clientsById, refetchData } = useLayoutData();
    const { calendars, loading, reload } = useSharedCalendars();
    const router = useRouter();
    const [selected, setSelected] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [color, setColor] = useState(PALETTE[0]);
    const [saving, setSaving] = useState(false);
    const [renaming, setRenaming] = useState<string | null>(null);
    const [newActivity, setNewActivity] = useState<string | null>(null); // giorno yyyy-MM-dd
    const [editing, setEditing] = useState<CalendarActivity | null>(null);
    const [copying, setCopying] = useState<CalendarActivity | null>(null); // Duplica: il modulo precompilato, si cambia il giorno e si salva
    const [deleting, setDeleting] = useState<CalendarActivity | null>(null);
    const [removingCal, setRemovingCal] = useState<SharedCalendar | null>(null);
    const [showPast, setShowPast] = useState(false);
    const [monthShift, setMonthShift] = useState(0);
    const [focusDay, setFocusDay] = useState<string | null>(null);
    // Collegamento Google Calendar (iCal): l'indirizzo lo incolla l'amministratore, lo legge solo il server
    const [linking, setLinking] = useState(false);
    const [icsUrl, setIcsUrl] = useState('');
    const [defaultUserId, setDefaultUserId] = useState('');
    const [syncing, setSyncing] = useState(false);
    const [newResource, setNewResource] = useState('');
    const [importing, setImporting] = useState(false);
    const now = useMemo(() => new Date(), []);
    const today = localDay(now);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const isAdmin = isAdminUser(currentUser);

    React.useEffect(() => { if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`); }, [currentUser, isLoadingLayout, router]);
    React.useEffect(() => { if (!selected && calendars.length) setSelected(calendars[0].id); }, [calendars, selected]);

    const from = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()), [now]);
    const to = useMemo(() => new Date(from.getTime() + 60 * 86_400_000), [from]);
    const upcomingAll = useMemo(() => agendaBetween(calendarActivities, from, to, null).filter((a) => a.calendarId), [calendarActivities, from, to]);
    const pastAll = useMemo(() => agendaBetween(calendarActivities, new Date(from.getTime() - 30 * 86_400_000), from, null).filter((a) => a.calendarId), [calendarActivities, from]);
    const current = calendars.find((c) => c.id === selected) ?? null;
    const items = current ? upcomingAll.filter((a) => a.calendarId === current.id) : [];
    const past = current ? pastAll.filter((a) => a.calendarId === current.id).reverse() : [];
    const activityById = useMemo(() => Object.fromEntries(calendarActivities.map((a) => [a.id, a])), [calendarActivities]);

    // Il mese in piccolo: giorni con attività di questo calendario (anche oltre i 60 giorni)
    const shown = useMemo(() => new Date(now.getFullYear(), now.getMonth() + monthShift, 1), [now, monthShift]);
    const grid = monthGrid(shown.getFullYear(), shown.getMonth());
    const dotsByDay = useMemo(() => {
        const m: Record<string, number> = {};
        if (!current) return m;
        const a0 = new Date(shown.getFullYear(), shown.getMonth(), 1 - 7); const a1 = new Date(shown.getFullYear(), shown.getMonth() + 1, 7);
        for (const a of agendaBetween(calendarActivities, a0, a1, null)) if (a.calendarId === current.id) m[a.day] = (m[a.day] ?? 0) + 1;
        return m;
    }, [calendarActivities, current, shown]);

    const create = async () => {
        if (!currentUser || !name.trim()) return;
        setSaving(true);
        try {
            const id = await addSharedCalendar({ name: name.trim(), color }, currentUser.id);
            setName(''); setCreating(false); await reload(); setSelected(id);
            toast.success(`Calendario «${name.trim()}» creato`);
        } catch (e: any) { toast.error(e.message || 'Non sono riuscito a creare il calendario'); } finally { setSaving(false); }
    };
    const recolor = async (c: SharedCalendar, col: string) => { try { await updateSharedCalendar(c.id, { color: col }); await reload(); } catch { toast.error('Colore non salvato'); } };
    const saveRename = async (c: SharedCalendar, v: string) => {
        setRenaming(null);
        if (!v.trim() || v.trim() === c.name) return;
        try { await updateSharedCalendar(c.id, { name: v.trim() }); await reload(); } catch { toast.error('Nome non salvato'); }
    };
    const removeCal = async (c: SharedCalendar) => {
        try { await deleteSharedCalendar(c.id); setSelected(null); setRemovingCal(null); await reload(); toast.success('Calendario eliminato'); } catch { toast.error('Non sono riuscito a eliminarlo'); }
    };

    const syncNow = async (c: SharedCalendar, body: Record<string, unknown> = {}) => {
        setSyncing(true);
        try {
            const res = await authFetch(`/api/calendari/${c.id}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await res.json();
            if (!res.ok) throw new Error(j.error || 'Non è andata');
            await Promise.all([reload(), refetchData('calendarActivities')]);
            if (j.result) {
                const r = j.result;
                if (r.error) toast.error(`Sincronizzazione fallita: ${r.error}`);
                else toast.success(`Sincronizzato: ${r.created} nuove, ${r.updated} aggiornate, ${r.removed} tolte${r.skippedRecurring ? ` · ${r.skippedRecurring} ricorrenti saltate` : ''}`);
            } else toast.success(body.icsUrl === null ? 'Google Calendar scollegato' : 'Salvato');
            setLinking(false); setIcsUrl('');
        } catch (e: any) { toast.error(e?.message || 'Sincronizzazione non riuscita'); } finally { setSyncing(false); }
    };
    const saveResources = async (c: SharedCalendar, resources: string[], resourceLabel?: string) => {
        try { await updateSharedCalendar(c.id, { resources, ...(resourceLabel !== undefined ? { resourceLabel } : {}) }); await reload(); } catch { toast.error('Non salvato'); }
    };
    /** Import di un file .ics esportato da Google (una fotografia: aggiunge e aggiorna, non toglie). */
    const importFile = async (c: SharedCalendar, file: File) => {
        setImporting(true);
        try {
            const ics = await file.text();
            const res = await authFetch(`/api/calendari/${c.id}/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ics, defaultUserId: c.defaultUserId || currentUser?.id }) });
            const j = await res.json();
            if (!res.ok) throw new Error(j.error || 'Import non riuscito');
            await Promise.all([reload(), refetchData('calendarActivities')]);
            const r = j.result;
            if (r.error) toast.error(r.error); else toast.success(`Importate ${r.created} attività nuove, ${r.updated} aggiornate${r.skippedRecurring ? ` · ${r.skippedRecurring} ricorrenti saltate` : ''} (su ${r.total} nel file)`);
        } catch (e: any) { toast.error(e?.message || 'Import non riuscito'); } finally { setImporting(false); }
    };
    const fmtSync = (iso?: string) => iso ? new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

    if (isLoadingLayout || !currentUser) return <div className="p-8 text-sm text-[#5A5850]">Sto aprendo i calendari…</div>;

    const byDay = items.reduce<Record<string, AgendaItem[]>>((acc, a) => { (acc[a.day] ??= []).push(a); return acc; }, {});
    const nextOf = (id: string) => upcomingAll.find((a) => a.calendarId === id);
    const peopleOf = (list: AgendaItem[]) => Array.from(new Set(list.flatMap((a) => a.userIds))).map((id) => usersById[id]).filter(Boolean);

    const row = (a: AgendaItem, muted = false) => {
        const people = a.userIds.map((id) => usersById[id]).filter(Boolean);
        const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
        const src = activityById[a.id];
        return (
            <li key={a.id}>
                <button type="button" onClick={() => src && setEditing(src)} className={cn('flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-[#FAF9F5]', muted && 'opacity-70')}>
                    <span className="w-[104px] shrink-0 text-sm font-semibold text-[#5A5850]">{a.when}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold">{a.title}</span>{src?.resource && <span className="shrink-0 rounded-full bg-[#F3F1EA] px-2 text-[11px] font-semibold text-[#0F0F0D]">{src.resource}</span>}{src?.externalId && <span className="shrink-0 rounded px-1.5 text-[10px] font-semibold text-[#5A5850] ring-1 ring-[#DEDAD0]" title="Importata da Google Calendar: si modifica lì">Google</span>}</span>
                        {(clients.length > 0 || a.notes) && <span className="truncate text-xs text-[#5A5850]">{clients.join(', ')}{clients.length && a.notes ? ' · ' : ''}{a.notes ?? ''}</span>}
                    </span>
                    {people.length > 0 && (
                        <span className="flex items-center gap-2 text-xs text-[#5A5850]">
                            <span className="flex -space-x-1.5">{people.map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}</span>
                            <span className="hidden sm:inline">{people.map((u) => u.name.split(' ')[0]).join(', ')}</span>
                        </span>
                    )}
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-[#B8B5AC]" aria-hidden="true" />
                </button>
            </li>
        );
    };

    return (
        <div className="flex flex-col gap-5 px-8 py-7 pb-16">
            <header className="flex flex-col gap-3">
                <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Calendari condivisi</h1>
                <p className="text-sm text-[#5A5850]">Un calendario condiviso lo vedono tutti, a prescindere da chi crea le attività: gli shooting, le fiere, gli eventi dei clienti.</p>
                <LavoroNav />
            </header>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
                {/* elenco calendari */}
                <aside className="flex flex-col gap-3">
                    {loading && <p className="px-1 text-sm text-[#5A5850]">Sto leggendo…</p>}
                    {!loading && calendars.length === 0 && <p className={cn(card, 'p-4 text-sm text-[#5A5850]')}>Nessun calendario condiviso ancora.{isAdmin ? ' Creane uno qui sotto.' : ' Può crearli un amministratore.'}</p>}
                    {calendars.map((c) => {
                        const n = upcomingAll.filter((a) => a.calendarId === c.id);
                        const next = nextOf(c.id);
                        const ppl = peopleOf(n);
                        const active = selected === c.id;
                        return (
                            <button key={c.id} type="button" onClick={() => { setSelected(c.id); setShowPast(false); setFocusDay(null); }} aria-pressed={active}
                                className={cn(card, 'flex flex-col gap-2 overflow-hidden p-4 text-left transition-shadow hover:shadow-[0_2px_12px_rgba(20,21,24,0.08)]', active && 'ring-2 ring-[#0F0F0D]')}
                                style={{ borderLeft: `6px solid ${c.color || '#B8B5AC'}` }}>
                                <span className="flex items-center justify-between gap-2">
                                    <span className="truncate text-[15px] font-semibold">{c.name}</span>
                                    <span className="shrink-0 rounded-full bg-[#F3F1EA] px-2 text-xs font-semibold text-[#5A5850]">{n.length}</span>
                                </span>
                                {next ? (
                                    <span className="flex flex-col text-xs text-[#5A5850]">
                                        <span><span className="font-semibold text-[#0F0F0D]">{next.day === today ? 'Oggi' : dayLabel(next.day)}</span>{next.when !== 'tutto il giorno' ? ` · ${next.when}` : ''}</span>
                                        <span className="truncate">{next.title}</span>
                                    </span>
                                ) : <span className="text-xs text-[#8C897F]">Niente nei prossimi 60 giorni</span>}
                                {ppl.length > 0 && <span className="flex -space-x-1.5 pt-0.5">{ppl.slice(0, 6).map((u) => <Avatar key={u.id} className="h-5 w-5 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}</span>}
                            </button>
                        );
                    })}
                    {isAdmin && !creating && <button type="button" onClick={() => setCreating(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#B8B5AC] text-sm font-semibold hover:bg-white"><Plus className="h-4 w-4" />Nuovo calendario</button>}
                    {isAdmin && creating && (
                        <form onSubmit={(e) => { e.preventDefault(); create(); }} className={cn(card, 'flex flex-col gap-3 p-4')}>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-[#5A5850]">Nome
                                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Shooting, Fiere, Eventi clienti…" className="h-10 rounded-[10px] border border-[#DEDAD0] px-3 text-sm font-normal text-[#0F0F0D] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
                            </label>
                            <span className="text-xs font-semibold text-[#5A5850]">Colore</span>
                            <div className="flex flex-wrap gap-2">{PALETTE.map((p) => <button key={p} type="button" onClick={() => setColor(p)} aria-label={p} className={cn('h-7 w-7 rounded-full', color === p && 'ring-2 ring-[#0F0F0D] ring-offset-2')} style={{ background: p }} />)}</div>
                            <div className="flex gap-2 pt-1">
                                <button type="submit" disabled={saving || !name.trim()} className="h-9 flex-1 rounded-lg bg-[#0F0F0D] text-sm font-semibold text-white disabled:opacity-50">Crea</button>
                                <button type="button" onClick={() => setCreating(false)} className="h-9 rounded-lg border border-[#DEDAD0] px-3 text-sm font-semibold">Annulla</button>
                            </div>
                        </form>
                    )}
                </aside>

                {/* programma */}
                <section className="flex min-w-0 flex-col gap-4">
                    {!current && !loading && <p className="text-sm text-[#5A5850]">Scegli un calendario a sinistra.</p>}
                    {current && (
                        <>
                            <div className={cn(card, 'flex flex-wrap items-center justify-between gap-3 px-5 py-4')} style={{ borderLeft: `6px solid ${current.color || '#B8B5AC'}` }}>
                                <div className="flex min-w-0 flex-col gap-1">
                                    {renaming === current.id ? (
                                        <input autoFocus defaultValue={current.name} aria-label="Nome del calendario" onBlur={(e) => saveRename(current, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(current, (e.target as HTMLInputElement).value); if (e.key === 'Escape') setRenaming(null); }}
                                            className="h-9 rounded-lg border border-[#DEDAD0] px-2 text-xl font-semibold tracking-tight outline-none focus:border-[#FFD21F]" />
                                    ) : (
                                        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">{current.name}{isAdmin && <button type="button" onClick={() => setRenaming(current.id)} aria-label="Rinomina" className="text-[#B8B5AC] hover:text-[#0F0F0D]"><Pencil className="h-4 w-4" /></button>}</h2>
                                    )}
                                    <p className="text-sm text-[#5A5850]">{items.length === 0 ? 'Niente nei prossimi 60 giorni' : `${items.length} attività nei prossimi 60 giorni`}{peopleOf(items).length > 0 ? ` · ${peopleOf(items).map((u) => u.name.split(' ')[0]).join(', ')}` : ''}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {isAdmin && <span className="mr-1 flex items-center gap-1" aria-label="Colore">{PALETTE.map((p) => <button key={p} type="button" onClick={() => recolor(current, p)} aria-label={p} className={cn('h-4 w-4 rounded-full', current.color === p && 'ring-2 ring-[#0F0F0D] ring-offset-1')} style={{ background: p }} />)}</span>}
                                    <Link href={`/calendario?calendar=${current.id}`} className="h-9 rounded-lg border border-[#DEDAD0] bg-white px-3 text-sm font-semibold leading-9 hover:bg-[#FAF9F5]">Apri nel calendario</Link>
                                    <button type="button" onClick={() => setNewActivity(today)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FFD21F] px-3 text-sm font-semibold text-[#0F0F0D] hover:bg-[#F0C30F]"><Plus className="h-4 w-4" />Nuova attività</button>
                                    {isAdmin && <button type="button" onClick={() => setRemovingCal(current)} aria-label="Elimina calendario" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DEDAD0] bg-white text-[#5A5850] hover:border-[#E8B4A6] hover:text-[#C4442A]"><Trash2 className="h-4 w-4" /></button>}
                                </div>
                            </div>

                            {/* Risorse del calendario (per lo Shooting: le macchine) */}
                            {(isAdmin || (current.resources?.length ?? 0) > 0) && (
                                <div className={cn(card, 'flex flex-wrap items-center gap-2 px-5 py-3 text-sm')}>
                                    {isAdmin ? (
                                        <input placeholder="Risorsa" aria-label="Come chiamare le risorse" onBlur={(e) => { const v = e.target.value.trim(); if (v !== (current.resourceLabel ?? '')) saveResources(current, current.resources ?? [], v || undefined); }} defaultValue={current.resourceLabel ?? ''} key={`lbl-${current.id}-${current.resourceLabel ?? ''}`}
                                            className="h-8 w-[120px] rounded-lg border border-transparent bg-transparent px-1 font-semibold hover:border-[#DEDAD0] focus:border-[#FFD21F] focus:outline-none" />
                                    ) : <span className="font-semibold">{current.resourceLabel || 'Risorsa'}</span>}
                                    <span className="text-xs text-[#5A5850]">:</span>
                                    {(current.resources ?? []).map((r) => (
                                        <span key={r} className="inline-flex h-8 items-center gap-1 rounded-full bg-[#F3F1EA] pl-3 pr-1.5 text-sm font-semibold">
                                            {r}{isAdmin && <button type="button" onClick={() => saveResources(current, (current.resources ?? []).filter((x) => x !== r))} aria-label={`Togli ${r}`} className="flex h-5 w-5 items-center justify-center rounded-full text-[#5A5850] hover:bg-[#DEDAD0] hover:text-[#0F0F0D]">×</button>}
                                        </span>
                                    ))}
                                    {(current.resources ?? []).length === 0 && <span className="text-xs text-[#5A5850]">nessuna{isAdmin ? ' — aggiungi le macchine, le sale, l\'attrezzatura: ogni attività ne prenota una e il modulo avvisa se è già presa' : ''}</span>}
                                    {isAdmin && (
                                        <form onSubmit={(e) => { e.preventDefault(); const v = newResource.trim(); if (!v || (current.resources ?? []).includes(v)) return; saveResources(current, [...(current.resources ?? []), v]); setNewResource(''); }} className="flex items-center gap-1">
                                            <input value={newResource} onChange={(e) => setNewResource(e.target.value)} placeholder="es. Renault R5" className="h-8 w-[150px] rounded-lg border border-[#DEDAD0] px-2 text-sm outline-none focus:border-[#FFD21F]" />
                                            <button type="submit" disabled={!newResource.trim()} className="h-8 rounded-lg border border-[#DEDAD0] bg-white px-2.5 text-xs font-semibold hover:bg-[#FAF9F5] disabled:opacity-50">Aggiungi</button>
                                        </form>
                                    )}
                                </div>
                            )}

                            {/* Google Calendar collegato: la scatola c'è solo se è collegato o mentre lo si collega; i link per
                                collegare/importare stanno in piccolo in fondo alla pagina */}
                            {(current.icsUrl || linking) && (
                                <div className={cn(card, 'flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm')}>
                                    {current.icsUrl && !linking ? (
                                        <>
                                            <span className="flex min-w-0 flex-col">
                                                <span className="font-semibold">Collegato a Google Calendar</span>
                                                <span className="text-xs text-[#5A5850]">
                                                    {current.lastSync?.error ? <span className="text-[#C4442A]">Ultimo tentativo {fmtSync(current.lastSyncAt)}: {current.lastSync.error}</span>
                                                        : current.lastSyncAt ? `Ultima sincronizzazione ${fmtSync(current.lastSyncAt)} · ${current.lastSync?.total ?? 0} eventi${current.lastSync?.skippedRecurring ? ` · ${current.lastSync.skippedRecurring} ricorrenti saltati` : ''}` : 'Mai sincronizzato'}
                                                    {' · '}si riallinea ogni mattina; gli eventi si modificano su Google{current.defaultUserId && usersById[current.defaultUserId] ? ` · intestati a ${usersById[current.defaultUserId].name.split(' ')[0]}` : ''}
                                                </span>
                                            </span>
                                            {isAdmin && (
                                                <span className="flex items-center gap-2">
                                                    <button type="button" disabled={syncing} onClick={() => syncNow(current)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DEDAD0] bg-white px-2.5 text-xs font-semibold hover:bg-[#FAF9F5] disabled:opacity-50"><RefreshCw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />{syncing ? 'Sincronizzo…' : 'Sincronizza adesso'}</button>
                                                    <button type="button" onClick={() => { setDefaultUserId(current.defaultUserId ?? ''); setLinking(true); }} className="text-xs font-semibold text-[#8A6A00] hover:underline">Cambia</button>
                                                    <button type="button" disabled={syncing} onClick={() => syncNow(current, { icsUrl: null })} className="text-xs font-semibold text-[#C4442A] hover:underline">Scollega</button>
                                                </span>
                                            )}
                                        </>
                                    ) : (
                                        <form onSubmit={(e) => { e.preventDefault(); syncNow(current, { icsUrl: icsUrl || undefined, defaultUserId }); }} className="flex w-full flex-col gap-3">
                                            <p className="text-xs text-[#5A5850]">Su Google Calendar: impostazioni del calendario → <b>Integra il calendario</b> → copia l'<b>Indirizzo segreto in formato iCal</b> e incollalo qui. Vale come una chiave: chi ce l'ha legge quel calendario.</p>
                                            <div className="flex flex-wrap items-end gap-3">
                                                <label className="flex min-w-[280px] flex-1 flex-col gap-1 text-xs font-semibold text-[#5A5850]">Indirizzo iCal{current.icsUrl ? ' (lascia vuoto per non cambiarlo)' : ''}
                                                    <input type="password" autoComplete="off" value={icsUrl} onChange={(e) => setIcsUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" className="h-10 rounded-[10px] border border-[#DEDAD0] px-3 text-sm font-normal text-[#0F0F0D] outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40" />
                                                </label>
                                                <label className="flex flex-col gap-1 text-xs font-semibold text-[#5A5850]">Intesta le attività a
                                                    <select value={defaultUserId} onChange={(e) => setDefaultUserId(e.target.value)} className="h-10 rounded-[10px] border border-[#DEDAD0] bg-white px-2.5 text-sm font-normal text-[#0F0F0D]">
                                                        {users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo').sort((a, b) => a.name.localeCompare(b.name, 'it')).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                                                    </select>
                                                </label>
                                                <button type="submit" disabled={syncing || (!icsUrl && !current.icsUrl)} className="h-10 rounded-[10px] bg-[#0F0F0D] px-4 text-sm font-semibold text-white disabled:opacity-50">{syncing ? 'Sincronizzo…' : 'Collega e sincronizza'}</button>
                                                <button type="button" onClick={() => { setLinking(false); setIcsUrl(''); }} className="h-10 rounded-[10px] border border-[#DEDAD0] px-3 text-sm font-semibold">Annulla</button>
                                            </div>
                                            <p className="text-xs text-[#5A5850]">Si importano gli eventi dagli ultimi 30 giorni in poi; quelli ricorrenti per ora si saltano. Le persone le puoi aggiungere nell'Hub, non vengono sovrascritte.</p>
                                        </form>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
                                {/* mese in piccolo */}
                                <div className={cn(card, 'h-fit p-4')}>
                                    <div className="mb-2 flex items-center justify-between">
                                        <button type="button" onClick={() => setMonthShift((m) => m - 1)} aria-label="Mese precedente" className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#F3F1EA]"><ChevronLeft className="h-4 w-4" /></button>
                                        <span className="text-sm font-semibold">{monthLabel(shown.getFullYear(), shown.getMonth())}</span>
                                        <button type="button" onClick={() => setMonthShift((m) => m + 1)} aria-label="Mese successivo" className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#F3F1EA]"><ChevronRight className="h-4 w-4" /></button>
                                    </div>
                                    <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-[#8C897F]">{WEEKDAYS.map((d, i) => <span key={i} className="py-1">{d}</span>)}</div>
                                    {grid.map((w, wi) => (
                                        <div key={wi} className="grid grid-cols-7">
                                            {w.map(({ day, inMonth }) => {
                                                const n = dotsByDay[day] ?? 0;
                                                return (
                                                    <button key={day} type="button" onClick={() => (n ? setFocusDay(day) : setNewActivity(day))} title={n ? `${n} attività` : `Nuova attività il ${dayLabel(day)}`}
                                                        className={cn('relative mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-full text-[13px] hover:bg-[#F3F1EA]', !inMonth && 'text-[#CFCCC3]', day === today && 'font-bold ring-1 ring-[#0F0F0D]', focusDay === day && 'bg-[#0F0F0D] text-white hover:bg-[#0F0F0D]')}>
                                                        {Number(day.slice(-2))}
                                                        {n > 0 && <span className="absolute bottom-1 flex gap-0.5">{Array.from({ length: Math.min(n, 3) }).map((_, i) => <span key={i} className="h-1 w-1 rounded-full" style={{ background: focusDay === day ? '#fff' : current.color || '#B8B5AC' }} />)}</span>}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ))}
                                    <p className="mt-2 text-[11px] text-[#8C897F]">Clic su un giorno vuoto per aggiungere un'attività.</p>
                                </div>

                                {/* agenda */}
                                <div className="flex min-w-0 flex-col gap-3">
                                    {focusDay && (
                                        <div className="flex items-center justify-between rounded-xl bg-[#FFF6D1] px-4 py-2 text-sm">
                                            <span><b>{dayLabel(focusDay)}</b>: {(dotsByDay[focusDay] ?? 0)} attività</span>
                                            <span className="flex gap-3"><button type="button" onClick={() => setNewActivity(focusDay)} className="font-semibold text-[#8A6A00] hover:underline">+ attività</button><button type="button" onClick={() => setFocusDay(null)} className="font-semibold text-[#8A6A00] hover:underline">tutte</button></span>
                                        </div>
                                    )}
                                    {items.length === 0 && !focusDay && <div className={cn(card, 'p-5 text-sm text-[#5A5850]')}>Niente in programma nei prossimi 60 giorni. <button type="button" onClick={() => setNewActivity(today)} className="font-semibold text-[#8A6A00] hover:underline">Aggiungi la prima attività</button>.</div>}
                                    {Object.entries(byDay).filter(([day]) => !focusDay || day === focusDay).map(([day, list]) => (
                                        <div key={day} className={cn(card, 'overflow-hidden')}>
                                            <div className={cn('flex items-center justify-between px-5 py-2.5 text-sm font-semibold', day === today ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#F3F1EA]')}>
                                                <span>{dayLabel(day)}{day === today ? ' · oggi' : ''}</span>
                                                <button type="button" onClick={() => setNewActivity(day)} className="text-xs font-semibold text-[#8A6A00] hover:underline">+ attività</button>
                                            </div>
                                            <ul className="divide-y divide-[#ECE9E1]">{list.map((a) => row(a))}</ul>
                                        </div>
                                    ))}
                                    {focusDay && !byDay[focusDay] && (
                                        <div className={cn(card, 'p-5 text-sm text-[#5A5850]')}>
                                            {pastAll.some((a) => a.day === focusDay && a.calendarId === current.id) ? 'Quel giorno è passato: le attività sono tra quelle degli ultimi 30 giorni.' : 'Quel giorno è oltre i prossimi 60 giorni: '}
                                            <Link href={`/calendario?calendar=${current.id}&view=agenda`} className="font-semibold text-[#8A6A00] hover:underline">aprilo nel calendario</Link>.
                                        </div>
                                    )}
                                    {past.length > 0 && (
                                        <div className={cn(card, 'overflow-hidden')}>
                                            <button type="button" onClick={() => setShowPast((v) => !v)} className="flex w-full items-center justify-between px-5 py-2.5 text-sm font-semibold text-[#5A5850] hover:bg-[#FAF9F5]">
                                                <span>Ultimi 30 giorni · {past.length}</span><span className="text-xs">{showPast ? 'nascondi' : 'mostra'}</span>
                                            </button>
                                            {showPast && <ul className="divide-y divide-[#ECE9E1] border-t border-[#ECE9E1]">{past.map((a) => row(a, true))}</ul>}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {isAdmin && (
                                <p className="px-1 text-xs text-[#5A5850]">
                                    Da Google:{' '}
                                    {!current.icsUrl && !linking && (
                                        <><button type="button" onClick={() => { setDefaultUserId(current.defaultUserId ?? currentUser.id); setLinking(true); }} className="font-semibold text-[#8A6A00] hover:underline">collega il calendario</button>{' · '}</>
                                    )}
                                    <label className={cn('cursor-pointer font-semibold text-[#8A6A00] hover:underline', importing && 'opacity-50')}>
                                        {importing ? 'importo…' : 'importa un file .ics'}
                                        <input type="file" accept=".ics,text/calendar" className="sr-only" disabled={importing} onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(current, f); e.currentTarget.value = ''; }} />
                                    </label>
                                </p>
                            )}
                        </>
                    )}
                </section>
            </div>

            {/* nuova attività nel calendario corrente */}
            <Dialog open={!!newActivity && !!current} onOpenChange={(o) => !o && setNewActivity(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogTitle>Nuova attività · {current?.name}</DialogTitle>
                    {newActivity && current && <CalendarActivityForm initialDate={new Date(`${newActivity}T12:00:00`)} defaultCalendarId={current.id} onSuccess={() => { setNewActivity(null); refetchData('calendarActivities'); }} onCancel={() => setNewActivity(null)} />}
                </DialogContent>
            </Dialog>

            {/* modifica attività */}
            <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <div className="flex items-center justify-between pr-6">
                        <DialogTitle>Modifica attività</DialogTitle>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={() => { setCopying(editing); setEditing(null); }} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-2.5 text-xs font-semibold text-[#5A5850] hover:border-[#B8B5AC] hover:text-[#0F0F0D]"><Copy className="h-3.5 w-3.5" />Duplica</button>
    <button type="button" onClick={() => setDeleting(editing)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DEDAD0] px-2.5 text-xs font-semibold text-[#5A5850] hover:border-[#E8B4A6] hover:text-[#C4442A]"><Trash2 className="h-3.5 w-3.5" />Elimina</button>
                        </div>
                    </div>
                    {editing && <CalendarActivityForm key={editing.id} activity={editing} onSuccess={() => { setEditing(null); refetchData('calendarActivities'); }} onCancel={() => setEditing(null)} />}
                </DialogContent>
            </Dialog>

            {/* duplica attività */}
            <Dialog open={!!copying} onOpenChange={(o) => !o && setCopying(null)}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogTitle className="sr-only">Duplica attività</DialogTitle>
                    {copying && <CalendarActivityForm key={`copia-${copying.id}`} copyFrom={copying} onSuccess={() => { setCopying(null); refetchData('calendarActivities'); }} onCancel={() => setCopying(null)} />}
                </DialogContent>
            </Dialog>

            {/* conferme */}
            <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
                <DialogContent className="max-w-md">
                    <DialogTitle className="text-lg font-semibold">Eliminare l'attività?</DialogTitle>
                    <p className="text-sm">«{deleting?.title}» sparisce dal calendario di tutti. Non si può annullare.</p>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setDeleting(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5A5850] hover:bg-[#F3F1EA]">Annulla</button>
                        <button type="button" onClick={async () => { if (!deleting) return; try { await deleteCalendarActivity(deleting.id); await refetchData('calendarActivities'); toast.success('Attività eliminata'); setDeleting(null); setEditing(null); } catch (e: any) { toast.error(e?.message || 'Non è andata: riprova.'); } }} className="h-9 rounded-lg bg-[#C4442A] px-4 text-sm font-semibold text-white hover:bg-[#A93A23]">Elimina</button>
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog open={!!removingCal} onOpenChange={(o) => !o && setRemovingCal(null)}>
                <DialogContent className="max-w-md">
                    <DialogTitle className="text-lg font-semibold">Eliminare il calendario «{removingCal?.name}»?</DialogTitle>
                    <p className="text-sm">Le sue {removingCal ? upcomingAll.filter((a) => a.calendarId === removingCal.id).length + pastAll.filter((a) => a.calendarId === removingCal.id).length : 0} attività restano, ma tornano personali: le vede solo chi ci lavora.</p>
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setRemovingCal(null)} className="h-9 rounded-lg px-3 text-sm font-semibold text-[#5A5850] hover:bg-[#F3F1EA]">Annulla</button>
                        <button type="button" onClick={() => removingCal && removeCal(removingCal)} className="h-9 rounded-lg bg-[#C4442A] px-4 text-sm font-semibold text-white hover:bg-[#A93A23]">Elimina calendario</button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
