'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { type CruscottoPayload } from '@/lib/cruscotto';
import type { VerdictState } from '@/lib/kpi-compute';
import { agoLabel, buildList, filterList, FIRST_DIR, PROFILE_LABEL, sortList, type Need, type SortDir, type SortKey } from '@/lib/clienti';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { NuovoClienteDialog } from '@/components/nuovo-cliente-dialog';
import { ClientiNav } from '@/components/clienti-nav';

/*
 * Clienti: una riga per cliente, dal mockup «Area staff · Clienti». Chi è, cosa è collegato, come va, cosa serve
 * adesso, chi lo segue, l'ultimo lavoro. In cima chi ha bisogno di qualcosa. Clic sulla riga → la scheda.
 * Le righe arrivano da /api/cruscotto (una chiamata), task e persone dal contesto già in memoria.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const STATE: Record<VerdictState, { label: string; cls: string }> = {
    up: { label: 'In crescita', cls: 'text-[#1F8A5B]' }, flat: { label: 'Stabile', cls: 'text-[#5A5850]' },
    down: { label: 'In calo', cls: 'text-[#C4442A]' }, unknown: { label: 'Dati insufficienti', cls: 'text-[#5A5850]' },
};
const NEED_CLS: Record<Need['kind'], string> = { source: 'text-[#C4442A]', down: 'text-[#C4442A]', waiting: 'text-[#8A6A00]', posts: 'text-[#8A6A00]', data: 'text-[#3F3D38]', none: 'text-[#5A5850]' };
const SOURCE_DOT = [
    { id: 'meta', label: 'Meta', color: '#2E63E8' }, { id: 'google_ads', label: 'Google Ads', color: '#0E8A7E' },
    { id: 'ga4', label: 'GA4', color: '#7B4FE0' }, { id: 'gbp', label: 'Schede Google', color: '#0E8A7E' },
] as const;

export default function ClientiPage() {
    const { currentUser, isLoadingLayout, users, allTasks, activeClients, isLoadingWorkData } = useLayoutData();
    const { authFetch } = useAuthFetch();
    const router = useRouter();
    const [now, setNow] = useState<Date | null>(null);
    const [data, setData] = useState<CruscottoPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const [profile, setProfile] = useState<string | null>(null);
    const [mineOnly, setMineOnly] = useState(false);
    const [nuovoOpen, setNuovoOpen] = useState(false);
    const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'need', dir: 'asc' });
    // Clic sull'intestazione: prima volta nel verso naturale della colonna, poi si inverte.
    const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: FIRST_DIR[key] }));

    useEffect(() => { setNow(new Date()); }, []);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);
    useEffect(() => {
        if (!currentUser || currentUser.role === 'Cliente') return;
        setLoading(true);
        authFetch('/api/cruscotto', { cache: 'no-store' })
            .then(async (r) => { if (r.ok) setData(await r.json()); })
            .catch(() => { /* la lista vive anche senza: niente fonti e verdetti */ })
            .finally(() => setLoading(false));
    }, [currentUser, authFetch]);

    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const clientsById = useMemo(() => Object.fromEntries(activeClients.map((c) => [c.id, c])), [activeClients]);

    const entries = useMemo(() => {
        if (!now) return [];
        // Senza /api/cruscotto si costruisce comunque una riga per cliente, senza fonti né verdetto
        const rows = data?.perClient ?? activeClients.map((c) => ({ id: c.id, name: c.name, kpiProfile: c.kpiProfile ?? null, sources: { meta: false, google_ads: false, ga4: false, gbp: false }, state: null, headline: null, alerts: [], pendingPosts: 0 }));
        return buildList(rows.filter((r) => clientsById[r.id]), allTasks, now, 'need');
    }, [data, activeClients, allTasks, now, clientsById]);

    // Il referente è il «Social Media Manager Assegnato/a» della scheda (come in Admin); se manca, il primo di managedBy.
    const referenteId = (clientId: string): string | undefined => {
        const c = clientsById[clientId];
        if (c?.socialManagerId && usersById[c.socialManagerId]) return c.socialManagerId;
        return (c?.managedBy ?? []).find((id) => usersById[id]);
    };

    const shown = useMemo(() => {
        const filtered = filterList(entries, q, profile);
        const base = !mineOnly || !currentUser ? filtered
            : filtered.filter((e) => { const c = clientsById[e.row.id]; return (c?.managedBy ?? []).includes(currentUser.id) || c?.socialManagerId === currentUser.id || c?.backupManagerId === currentUser.id; });
        return sortList(base, sort.key, sort.dir, (id) => { const r = referenteId(id); return r ? usersById[r]?.name ?? null : null; });
    }, [entries, q, profile, mineOnly, currentUser, clientsById, sort, usersById]); // eslint-disable-line react-hooks/exhaustive-deps

    const profiles = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const e of entries) counts[e.row.kpiProfile ?? 'none'] = (counts[e.row.kpiProfile ?? 'none'] ?? 0) + 1;
        return Object.entries(counts).sort((a, b) => b[1] - a[1]);
    }, [entries]);

    if (!now || isLoadingLayout || !currentUser) return <div className="p-8 text-sm text-[#5A5850]">Sto leggendo i clienti…</div>;

    const needing = entries.filter((e) => e.need.rank < 9).length;

    return (
        <div className="flex flex-col gap-5 px-8 py-7 pb-16">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-[26px] font-semibold leading-none tracking-[-0.6px]">Clienti <span className="text-base font-medium text-[#5A5850]">{entries.length} attivi</span></h1>
                    <p className="text-sm text-[#5A5850]">
                        {loading ? 'Sto leggendo fonti e andamento…' : needing ? `${needing} ${needing === 1 ? 'ha' : 'hanno'} qualcosa in sospeso: sono in cima.` : 'Nessuno ha qualcosa in sospeso.'}
                        {data ? ` Andamento dalle fotografie di ${data.monthLabel.toLowerCase()}.` : ''}
                    </p>
                    <ClientiNav className="mt-1.5" />
                </div>
                <div className="flex items-center gap-2">
                    <label className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A5850]" aria-hidden="true" />
                        <input
                            value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un cliente" aria-label="Cerca un cliente"
                            className="h-10 w-64 rounded-[10px] border border-[#DEDAD0] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#FFD21F] focus:ring-[3px] focus:ring-[#FFD21F]/40"
                        />
                    </label>
                    <button type="button" onClick={() => setNuovoOpen(true)} className="inline-flex h-10 items-center rounded-[10px] border border-[#DEDAD0] bg-white px-3.5 text-sm font-semibold hover:bg-[#FAF9F5]">Nuovo cliente</button>
                    <NuovoClienteDialog open={nuovoOpen} onOpenChange={setNuovoOpen} users={users} currentUserId={currentUser.id} />
                </div>
            </header>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mostra">
                <Chip active={!profile && !mineOnly} onClick={() => { setProfile(null); setMineOnly(false); }}>Tutti</Chip>
                <Chip active={mineOnly} onClick={() => { setMineOnly((v) => !v); }}>Seguiti da me</Chip>
                <span className="mx-1 h-5 w-px bg-[#DEDAD0]" />
                {profiles.map(([p, n]) => <Chip key={p} active={profile === p} onClick={() => setProfile(profile === p ? null : p)}>{PROFILE_LABEL[p] ?? 'Senza profilo'} <span className="opacity-60">{n}</span></Chip>)}
                <span className="ml-auto flex items-center gap-1 text-xs text-[#5A5850] lg:hidden">
                    Ordina per
                    <button type="button" onClick={() => setSort({ key: 'need', dir: 'asc' })} className={cn('rounded-md px-2 py-1 font-semibold', sort.key === 'need' ? 'bg-[#0F0F0D] text-white' : 'hover:bg-[#ECE9E1]')}>cosa serve prima</button>
                    <button type="button" onClick={() => setSort({ key: 'name', dir: 'asc' })} className={cn('rounded-md px-2 py-1 font-semibold', sort.key === 'name' ? 'bg-[#0F0F0D] text-white' : 'hover:bg-[#ECE9E1]')}>nome</button>
                </span>
                <span className="ml-auto hidden text-xs text-[#5A5850] lg:inline">Clicca sul nome di una colonna per ordinare</span>
            </div>

            <section aria-label="Elenco clienti" className={cn(card, 'overflow-hidden')}>
                <div className="hidden grid-cols-[minmax(220px,1.4fr)_120px_130px_minmax(200px,1.6fr)_140px_150px] gap-4 border-b border-[#ECE9E1] px-5 py-2.5 text-xs font-semibold text-[#5A5850] lg:grid">
                    {([['name', 'Cliente'], ['sources', 'Fonti dati'], ['state', 'Andamento'], ['need', 'Cosa serve'], ['referente', 'Referente'], ['last', 'Ultimo lavoro']] as [SortKey, string][]).map(([k, label]) => {
                        const on = sort.key === k;
                        const Icon = sort.dir === 'asc' ? ArrowUp : ArrowDown;
                        return (
                            <button key={k} type="button" onClick={() => sortBy(k)} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                                className={cn('group inline-flex items-center gap-1 justify-self-start rounded text-left hover:text-[#0F0F0D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD21F]', on && 'text-[#0F0F0D]')}>
                                {label}
                                <Icon className={cn('h-3 w-3', on ? 'opacity-100' : 'opacity-0 group-hover:opacity-40')} aria-hidden />
                            </button>
                        );
                    })}
                </div>
                {shown.length === 0 && <p className="px-5 py-6 text-sm text-[#5A5850]">Nessun cliente con questi filtri.</p>}
                {shown.map(({ row, need, last, sources }) => {
                    const c = clientsById[row.id];
                    const refId = referenteId(row.id);
                    const ref = refId ? usersById[refId] : undefined;
                    // Il secondo nome: chi gestisce (managedBy) se diverso dal referente, altrimenti il backup.
                    const otherId = (c?.managedBy ?? []).find((id) => id !== refId && usersById[id]) ?? (c?.backupManagerId && c.backupManagerId !== refId ? c.backupManagerId : undefined);
                    const social = otherId ? usersById[otherId] : undefined;
                    const lastUser = last?.userId ? usersById[last.userId] : undefined;
                    const st = row.state ? STATE[row.state] : null;
                    return (
                        <Link
                            key={row.id} href={`/clienti/${row.id}`}
                            className="grid grid-cols-1 gap-2 border-b border-[#ECE9E1] px-5 py-3.5 last:border-b-0 hover:bg-[#FAF9F5] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F] lg:grid-cols-[minmax(220px,1.4fr)_120px_130px_minmax(200px,1.6fr)_140px_150px] lg:items-center lg:gap-4"
                        >
                            <span className="flex items-center gap-3">
                                <ClientMark client={c} name={row.name} size={36} />
                                <span className="flex min-w-0 flex-col">
                                    <span className="truncate text-sm font-semibold">{row.name}</span>
                                    <span className="truncate text-xs text-[#5A5850]">{PROFILE_LABEL[row.kpiProfile ?? ''] ?? 'Senza profilo KPI'}</span>
                                </span>
                            </span>
                            <span className="flex items-center gap-2" title={SOURCE_DOT.filter((s) => row.sources[s.id]).map((s) => s.label).join(', ') || 'Nessuna fonte collegata'}>
                                <span className="flex gap-1">
                                    {SOURCE_DOT.map((s) => <span key={s.id} className="h-2.5 w-2.5 rounded-sm" style={{ background: row.sources[s.id] ? s.color : '#E4E1D8' }} aria-hidden="true" />)}
                                </span>
                                <span className="text-xs text-[#5A5850]">{sources}/4</span>
                            </span>
                            <span className={cn('text-sm font-semibold', st ? st.cls : 'text-[#B8B5AC]')}>{st ? st.label : loading ? '…' : 'Senza fotografia'}</span>
                            <span className={cn('text-sm leading-snug', NEED_CLS[need.kind])}>{need.text}</span>
                            <span className="flex items-center gap-2">
                                {ref ? (
                                    <>
                                        <Avatar className="h-6 w-6"><AvatarImage src={getUserAvatar(ref)} alt="" /><AvatarFallback className="text-[9px]">{getInitials(ref.name)}</AvatarFallback></Avatar>
                                        <span className="truncate text-sm">{ref.name.split(' ')[0]}{social ? ` + ${social.name.split(' ')[0]}` : ''}</span>
                                    </>
                                ) : <span className="text-sm text-[#B8B5AC]">Nessuno</span>}
                            </span>
                            <span className="flex min-w-0 flex-col">
                                {last ? (
                                    <>
                                        <span className="truncate text-xs text-[#3F3D38]">{last.title}</span>
                                        <span className="text-xs text-[#5A5850]">{agoLabel(last.at, now)}{lastUser ? ` · ${lastUser.name.split(' ')[0]}` : ''}</span>
                                    </>
                                ) : <span className="text-xs text-[#B8B5AC]">{isLoadingWorkData ? '…' : 'Nessun task'}</span>}
                            </span>
                        </Link>
                    );
                })}
            </section>
            <p className="text-xs text-[#5A5850]">«Cosa serve» mostra una sola cosa per cliente, la più urgente: fonte ferma, calo, task fermo dal cliente, post da approvare, dati da inserire. Il resto è nella scheda.</p>
        </div>
    );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button" onClick={onClick} aria-pressed={active}
            className={cn(
                'h-8 rounded-full px-3 text-[13px] font-semibold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]',
                active ? 'bg-[#0F0F0D] text-white' : 'border border-[#DEDAD0] bg-white text-[#0F0F0D] hover:bg-[#FAF9F5]',
            )}
        >
            {children}
        </button>
    );
}
