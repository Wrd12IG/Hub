'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { addSharedCalendar, deleteSharedCalendar, updateSharedCalendar } from '@/lib/actions';
import { agendaBetween } from '@/lib/agenda';
import { isAdminUser } from '@/lib/roles';
import type { SharedCalendar } from '@/lib/data';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { LavoroNav } from '@/components/lavoro-nav';

/*
 * Calendari condivisi: «Shooting», «Eventi clienti», «Fiere»… Ognuno è un elenco di attività che vedono tutti, a
 * prescindere da chi le ha create. Qui si creano i calendari (amministratori) e si legge cosa c'è in programma;
 * le attività si aggiungono dal Calendario con il calendario preselezionato.
 */

const card = 'rounded-2xl border border-[#DCD8CE] bg-white';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';
const PALETTE = ['#F5C518', '#2E63E8', '#0E8A7E', '#7B4FE0', '#C4442A', '#1F8A5B', '#E07A2F', '#9A9DA6'];

export default function CalendariPage() {
    const { currentUser, isLoadingLayout, calendarActivities, users, clientsById } = useLayoutData();
    const { calendars, loading, reload } = useSharedCalendars();
    const router = useRouter();
    const [selected, setSelected] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [color, setColor] = useState(PALETTE[0]);
    const [saving, setSaving] = useState(false);
    const now = useMemo(() => new Date(), []);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const isAdmin = isAdminUser(currentUser);

    React.useEffect(() => { if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`); }, [currentUser, isLoadingLayout, router]);
    React.useEffect(() => { if (!selected && calendars.length) setSelected(calendars[0].id); }, [calendars, selected]);

    const from = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()), [now]);
    const to = useMemo(() => new Date(from.getTime() + 60 * 86_400_000), [from]);
    const countFor = (id: string) => agendaBetween(calendarActivities, from, to, null).filter((a) => a.calendarId === id).length;
    const current = calendars.find((c) => c.id === selected) ?? null;
    const items = current ? agendaBetween(calendarActivities, from, to, null).filter((a) => a.calendarId === current.id) : [];
    const past = current ? agendaBetween(calendarActivities, new Date(from.getTime() - 30 * 86_400_000), from, null).filter((a) => a.calendarId === current.id) : [];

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
    const rename = async (c: SharedCalendar) => {
        const v = window.prompt('Nuovo nome del calendario', c.name);
        if (!v || v.trim() === c.name) return;
        try { await updateSharedCalendar(c.id, { name: v.trim() }); await reload(); } catch { toast.error('Nome non salvato'); }
    };
    const remove = async (c: SharedCalendar) => {
        const n = countFor(c.id) + past.length;
        if (!window.confirm(`Eliminare il calendario «${c.name}»? Le ${n} attività restano, ma tornano personali (le vede solo chi ci lavora).`)) return;
        try { await deleteSharedCalendar(c.id); setSelected(null); await reload(); toast.success('Calendario eliminato'); } catch { toast.error('Non sono riuscito a eliminarlo'); }
    };

    if (isLoadingLayout || !currentUser) return <div className="p-8 text-sm text-[#5F626B]">Sto aprendo i calendari…</div>;

    const byDay = items.reduce<Record<string, typeof items>>((acc, a) => { (acc[a.day] ??= []).push(a); return acc; }, {});
    const dayLabel = (d: string) => { const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00')); return s.charAt(0).toUpperCase() + s.slice(1); };

    return (
        <div className="flex flex-col gap-5 px-8 py-7 pb-16">
            <header className="flex flex-col gap-3">
                <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Calendari condivisi</h1>
                <p className="text-sm text-[#5F626B]">Un calendario condiviso lo vedono tutti, a prescindere da chi crea le attività: gli shooting, le fiere, gli eventi dei clienti.</p>
                <LavoroNav />
            </header>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
                {/* elenco calendari */}
                <aside className="flex flex-col gap-3">
                    <section className={cn(card, 'overflow-hidden')}>
                        {loading && <p className="px-4 py-3 text-sm text-[#5F626B]">Sto leggendo…</p>}
                        {!loading && calendars.length === 0 && <p className="px-4 py-4 text-sm text-[#5F626B]">Nessun calendario condiviso ancora.{isAdmin ? ' Creane uno qui sotto.' : ' Può crearli un amministratore.'}</p>}
                        {calendars.map((c) => (
                            <button key={c.id} type="button" onClick={() => setSelected(c.id)} aria-pressed={selected === c.id} className={cn('flex w-full items-center gap-3 border-b border-[#ECE9E1] px-4 py-3 text-left last:border-b-0 hover:bg-[#FAF9F5]', selected === c.id && 'bg-[#FAF9F5]')}>
                                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color || '#B9BBC2' }} />
                                <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-sm font-semibold">{c.name}</span><span className="text-xs text-[#5F626B]">{countFor(c.id)} nei prossimi 60 giorni</span></span>
                            </button>
                        ))}
                    </section>
                    {isAdmin && !creating && <button type="button" onClick={() => setCreating(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#B9BBC2] text-sm font-semibold hover:bg-white"><Plus className="h-4 w-4" />Nuovo calendario</button>}
                    {isAdmin && creating && (
                        <form onSubmit={(e) => { e.preventDefault(); create(); }} className={cn(card, 'flex flex-col gap-3 p-4')}>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-[#5F626B]">Nome
                                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Shooting" className="h-10 rounded-[10px] border border-[#DCD8CE] px-3 text-sm font-normal text-[#141518] outline-none focus:border-[#F5C518] focus:ring-[3px] focus:ring-[#F5C518]/40" />
                            </label>
                            <span className="text-xs font-semibold text-[#5F626B]">Colore</span>
                            <div className="flex flex-wrap gap-2">{PALETTE.map((p) => <button key={p} type="button" onClick={() => setColor(p)} aria-label={p} className={cn('h-7 w-7 rounded-full', color === p && 'ring-2 ring-[#141518] ring-offset-2')} style={{ background: p }} />)}</div>
                            <div className="flex gap-2 pt-1">
                                <button type="submit" disabled={saving || !name.trim()} className="h-9 flex-1 rounded-lg bg-[#141518] text-sm font-semibold text-white disabled:opacity-50">Crea</button>
                                <button type="button" onClick={() => setCreating(false)} className="h-9 rounded-lg border border-[#DCD8CE] px-3 text-sm font-semibold">Annulla</button>
                            </div>
                        </form>
                    )}
                </aside>

                {/* programma */}
                <section className="flex min-w-0 flex-col gap-4">
                    {!current && !loading && <p className="text-sm text-[#5F626B]">Scegli un calendario a sinistra.</p>}
                    {current && (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight"><span className="h-3.5 w-3.5 rounded-full" style={{ background: current.color || '#B9BBC2' }} />{current.name}</h2>
                                <div className="flex items-center gap-2">
                                    <Link href={`/calendario?action=new-activity&calendar=${current.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F5C518] px-3 text-sm font-semibold text-[#141518] hover:bg-[#E9BA12]"><Plus className="h-4 w-4" />Nuova attività</Link>
                                    {isAdmin && (
                                        <>
                                            <button type="button" onClick={() => rename(current)} className="h-9 rounded-lg border border-[#DCD8CE] bg-white px-3 text-sm font-semibold hover:bg-[#FAF9F5]">Rinomina</button>
                                            <span className="flex items-center gap-1" aria-label="Colore">{PALETTE.map((p) => <button key={p} type="button" onClick={() => recolor(current, p)} aria-label={p} className={cn('h-5 w-5 rounded-full', current.color === p && 'ring-2 ring-[#141518] ring-offset-1')} style={{ background: p }} />)}</span>
                                            <button type="button" onClick={() => remove(current)} aria-label="Elimina calendario" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCD8CE] bg-white text-[#C4442A] hover:bg-[#FBEFEC]"><Trash2 className="h-4 w-4" /></button>
                                        </>
                                    )}
                                </div>
                            </div>
                            {items.length === 0 && <div className={cn(card, 'p-5 text-sm text-[#5F626B]')}>Niente in programma nei prossimi 60 giorni. <Link href={`/calendario?action=new-activity&calendar=${current.id}`} className={link}>Aggiungi la prima attività</Link>.</div>}
                            {Object.entries(byDay).map(([day, list]) => (
                                <div key={day} className={cn(card, 'overflow-hidden')}>
                                    <div className={cn('px-5 py-2.5 text-sm font-semibold', day === items[0]?.day && day === new Date().toISOString().slice(0, 10) ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#F3F1EB]')}>{dayLabel(day)}</div>
                                    <ul className="divide-y divide-[#ECE9E1]">
                                        {list.map((a) => {
                                            const people = a.userIds.map((id) => usersById[id]).filter(Boolean);
                                            const clients = a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean);
                                            return (
                                                <li key={a.id} className="flex items-center gap-4 px-5 py-3">
                                                    <span className="w-[104px] shrink-0 text-sm font-semibold text-[#5F626B]">{a.when}</span>
                                                    <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[15px] font-semibold">{a.title}</span>{(clients.length > 0 || a.notes) && <span className="truncate text-xs text-[#5F626B]">{clients.join(', ')}{clients.length && a.notes ? ' · ' : ''}{a.notes ?? ''}</span>}</span>
                                                    {people.length > 0 && <span className="flex items-center gap-2 text-xs text-[#5F626B]"><span className="flex -space-x-1.5">{people.map((u) => <Avatar key={u.id} className="h-6 w-6 ring-2 ring-white" title={u.name}><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(u.name)}</AvatarFallback></Avatar>)}</span>{people.map((u) => u.name.split(' ')[0]).join(', ')}</span>}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            ))}
                            {past.length > 0 && <p className="text-xs text-[#5F626B]">{past.length} {past.length === 1 ? 'attività' : 'attività'} negli ultimi 30 giorni: <Link href={`/calendario?calendar=${current.id}&view=agenda`} className={link}>nel calendario</Link>.</p>}
                            <p className="text-xs text-[#5F626B]">Le attività si creano e si modificano dal Calendario (campo «Calendario» nel modulo). Qui le vedono tutti.</p>
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}
