'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ExternalLink, Eye, Loader2, RefreshCw, Upload } from 'lucide-react';
import { impostaAnteprima } from '@/lib/anteprima-cliente';
import { toast } from 'sonner';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { updateClient, uploadFilesAndGetAttachments } from '@/lib/actions';
import { formatDelta, formatValue, type KpiResult, type VerdictState } from '@/lib/kpi-compute';
import { type SchedaPayload } from '@/lib/cruscotto';
import { PROFILE_LABEL } from '@/lib/clienti';
import { groupTasks, dueLabel, waitingDays } from '@/lib/oggi';
import { waitTone } from '@/lib/lavoro';
import { agoLabel } from '@/lib/clienti';
import { isAdminUser } from '@/lib/roles';
import { hidesReports } from '@/lib/report-access';
import { KpiWeeklyGrid } from '@/components/kpi-weekly-cards';
import { typeText, type LogEntry } from '@/lib/client-scheda/types';
import type { SchedaClient } from '@/lib/client-scheda/whitelist';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { TaskDetailDrawer } from '@/components/task-detail-drawer';
import { sezioneDa, sezioniPer, vistaDa, type Sezione } from '@/lib/scheda-sezioni';
import { SchedaPaginaView, type SchedaPagina } from '@/components/scheda-pagine';
import { PianoMarketing, type PianoVista } from '@/components/marketing-plan/piano-marketing';
import { ContenutiInline, LavoroInline } from '@/components/scheda-inline';
import { PlatformPanels } from '@/components/platform-panels';

// Le parti della scheda classica (periodo, audit, campagne, AI, setup…) si caricano solo quando apri la loro sezione
const ClientDetailView = dynamic(() => import('@/app/(app)/clients/[id]/client-detail-view').then((m) => m.ClientDetailView), {
    ssr: false,
    loading: () => <p className="flex items-center gap-2 py-6 text-sm text-[#5A5850]"><Loader2 className="h-4 w-4 animate-spin" />Carico la sezione…</p>,
});

/*
 * La scheda del cliente nella nuova interfaccia: testata con logo e referenti e le sezioni di lib/scheda-sezioni.ts.
 * Risultati è disegnata qui (verdetto del mese, KPI, fonti, lavoro aperto, post fermi, registro dei contatti); le altre
 * sezioni mostrano gli strumenti del cliente (Meta, Google Ads, social, sito…) con lo stato del collegamento e, sotto,
 * le parti della scheda classica che le riguardano (client-detail-view.tsx), senza doverla aprire.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';
const STATE: Record<VerdictState, { label: string; bg: string; fg: string; dot: string }> = {
    up: { label: 'In crescita', bg: '#1F3A2C', fg: '#8FE3B5', dot: '#3DD68C' },
    flat: { label: 'Stabile', bg: '#2A2A26', fg: '#C9CBD1', dot: '#B8B5AC' },
    down: { label: 'In calo', bg: '#3F2420', fg: '#F2B8A9', dot: '#E0603F' },
    unknown: { label: 'Dati insufficienti', bg: '#2A2A26', fg: '#C9CBD1', dot: '#B8B5AC' },
};

export default function SchedaClientePage() {
    const { id } = useParams<{ id: string }>();
    const { currentUser, isLoadingLayout, users, allTasks, clientsById, projectsById, refetchData } = useLayoutData();
    const { authFetch } = useAuthFetch();
    const router = useRouter();
    const search = useSearchParams();
    const [now, setNow] = useState<Date | null>(null);
    const [data, setData] = useState<SchedaPayload | null>(null);
    const [scheda, setScheda] = useState<{ client: SchedaClient; entries: LogEntry[] } | null>(null);
    const [loading, setLoading] = useState(true);
    const [recomputing, setRecomputing] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    const [openTaskId, setOpenTaskId] = useState<string | null>(null);

    useEffect(() => { setNow(new Date()); }, []);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [a, b] = await Promise.all([
                authFetch(`/api/clienti/${id}`, { cache: 'no-store' }),
                authFetch(`/api/clients/${id}/scheda?limit=6`, { cache: 'no-store' }),
            ]);
            if (a.ok) setData(await a.json()); else toast.error('Impossibile leggere la scheda');
            if (b.ok) setScheda(await b.json()); // chi non è referente del cliente non vede contatti e registro: va bene così
        } finally { setLoading(false); }
    }, [authFetch, id]);
    useEffect(() => { if (currentUser && currentUser.role !== 'Cliente' && id) load(); }, [currentUser, id, load]);

    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    const client = clientsById[id];
    const clientTasks = useMemo(() => allTasks.filter((t) => t.clientId === id), [allTasks, id]);
    const groups = useMemo(() => (now ? groupTasks(clientTasks, null, now) : null), [clientTasks, now]);
    const isAdmin = isAdminUser(currentUser);
    const noReports = hidesReports(currentUser);

    const recompute = async () => {
        if (!data) return;
        setRecomputing(true);
        try {
            const month = new Date().toISOString().slice(0, 7);
            const res = await authFetch('/api/admin/monthly-kpi-mail/client', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: id, month }) });
            if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || `Errore ${res.status}`);
            toast.success('Fotografia del mese ricalcolata');
            await load();
        } catch (e: any) { toast.error(e.message || 'Ricalcolo non riuscito'); } finally { setRecomputing(false); }
    };

    const onLogo = async (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) { toast.error('Serve un file immagine (PNG, JPG, SVG)'); return; }
        if (file.size > 2 * 1024 * 1024) { toast.error('Il logo deve pesare meno di 2 MB'); return; }
        setUploading(true);
        try {
            const [att] = await uploadFilesAndGetAttachments([file], `clients/${id}/logo`, currentUser?.id ?? 'staff');
            await updateClient(id, { logoUrl: att.url } as any);
            await refetchData('clients');
            setData((d) => (d ? { ...d, client: { ...d.client, logoUrl: att.url } } : d));
            toast.success('Logo aggiornato');
        } catch (e: any) { toast.error(e.message || 'Caricamento non riuscito'); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
    };

    if (!now || isLoadingLayout || !currentUser) return <div className="p-8 text-sm text-[#5A5850]">Sto aprendo la scheda…</div>;
    if (!loading && !data && !client) return <div className="p-8 text-sm text-[#5A5850]">Cliente non trovato. <Link href="/clienti" className={link}>Torna ai clienti</Link></div>;

    const name = data?.client.name ?? client?.name ?? '…';
    const refIds = (client?.managedBy ?? []).filter((u) => usersById[u]);
    const social = client?.socialManagerId && !refIds.includes(client.socialManagerId) ? usersById[client.socialManagerId] : undefined;
    const snap = data?.snapshot ?? null;
    const st = snap ? STATE[snap.verdict.state] : null;
    const sources = data?.client.sources;
    const profile = PROFILE_LABEL[data?.client.kpiProfile ?? client?.kpiProfile ?? ''] ?? 'Senza profilo KPI';

    const visibili = sezioniPer({ noReports, client: client ?? (data?.client as any) });
    const sezione = sezioneDa(search.get('sezione'), visibili);
    const goSezione = (sid: string, vista?: string) => router.replace(sid === 'risultati' ? `/clienti/${id}` : `/clienti/${id}?sezione=${sid}${vista ? `&vista=${vista}` : ''}`, { scroll: false });
    const vista = vistaDa(sezione, search.get('vista'));

    return (
        <div className="flex flex-col pb-16">
            {/* ───── Testata ───── */}
            <header className="border-b border-[#DEDAD0] bg-white px-8 pt-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <Link href="/clienti" aria-label="Torna ai clienti" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DEDAD0] text-lg hover:bg-[#FAF9F5]">‹</Link>
                        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} title="Cambia il logo" className="group relative rounded-xl focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]">
                            <ClientMark client={{ ...(client ?? {}), name, logoUrl: data?.client.logoUrl ?? client?.logoUrl }} size={56} />
                            <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#0F0F0D]/70 text-white opacity-0 transition-opacity group-hover:opacity-100">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}</span>
                        </button>
                        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} aria-label="Carica il logo del cliente" />
                        <div className="flex flex-col gap-1">
                            <h1 className="text-[24px] font-semibold leading-none tracking-[-0.6px]">{name}{data?.client.archived ? <span className="ml-2 text-sm font-medium text-[#5A5850]">archiviato</span> : null}</h1>
                            <span className="flex flex-wrap items-center gap-x-2 text-sm text-[#5A5850]">
                                <span>{profile}</span>
                                {refIds.length > 0 && <span>· segue {refIds.map((u) => usersById[u].name.split(' ')[0]).join(', ')}{social ? ` + ${social.name.split(' ')[0]} (social)` : ''}</span>}
                                {data?.client.websiteUrl && <a href={data.client.websiteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">· {data.client.websiteUrl.replace(/^https?:\/\/(www\.)?/, '')}<ExternalLink className="h-3 w-3" /></a>}
                            </span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {currentUser?.role === 'Amministratore' && (
                            <button type="button" onClick={() => { impostaAnteprima(id); router.push(`/clients/${id}`); }}
                                title="Apre l'Hub come lo vede l'utente del cliente, senza la sua password"
                                className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#DEDAD0] bg-white px-3.5 text-sm font-semibold hover:bg-[#FAF9F5]">
                                <Eye className="h-4 w-4" aria-hidden />Vedi come il cliente
                            </button>
                        )}
                        <Link href={`/clients/${id}?vista=classica`} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#DEDAD0] bg-white px-3.5 text-sm font-semibold hover:bg-[#FAF9F5]">Scheda classica</Link>
                        {client?.publicToken && <a href={`/share/client/${encodeURIComponent(client.publicToken)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#DEDAD0] bg-white px-3.5 text-sm font-semibold hover:bg-[#FAF9F5]">Vedi come il cliente<ExternalLink className="h-3.5 w-3.5" /></a>}
                    </div>
                </div>
                <nav aria-label="Sezioni del cliente" className="mt-5 flex gap-1 overflow-x-auto">
                    {visibili.map((t) => (
                        <button key={t.id} type="button" onClick={() => goSezione(t.id)} aria-current={t.id === sezione.id ? 'page' : undefined} className={cn('whitespace-nowrap border-b-2 px-3 pb-3 text-sm font-semibold', t.id === sezione.id ? 'border-[#FFD21F] text-[#0F0F0D]' : 'border-transparent text-[#5A5850] hover:text-[#0F0F0D]')}>{t.label}</button>
                    ))}
                </nav>
            </header>

            {sezione.id !== 'risultati' && <SezioneView sezione={sezione} vista={vista} onVista={(v) => goSezione(sezione.id, v)} clientId={id} client={client} onOpenTask={setOpenTaskId} />}

            {sezione.id === 'risultati' && <>
            {/* ───── Verdetto ───── */}
            {!noReports && <section data-paper-keep aria-label="Come va" className="bg-[#0F0F0D] px-8 py-6 text-[#F3F1EA]">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex max-w-3xl flex-col gap-3">
                        <span className="flex items-center gap-3 text-sm text-[#B8B5AC]">
                            {data ? `Come va a ${data.monthLabel.toLowerCase()}` : 'Come va'}
                            {st && <span className="inline-flex h-6 items-center gap-2 rounded-full px-2.5 text-xs font-semibold" style={{ background: st.bg, color: st.fg }}><span className="h-2 w-2 rounded-full" style={{ background: st.dot }} />{st.label}</span>}
                        </span>
                        <h2 className="text-2xl font-semibold leading-[1.15] tracking-[-0.6px] text-white">
                            {loading && !data ? 'Sto leggendo la fotografia…' : snap ? snap.verdict.headline : 'Nessuna fotografia del mese per questo cliente.'}
                        </h2>
                        {snap && snap.alerts.length > 0 && <ul className="flex flex-col gap-1 text-sm text-[#B8B5AC]">{snap.alerts.map((a, i) => <li key={i}>· {a}</li>)}</ul>}
                        {!loading && !snap && <p className="text-sm text-[#B8B5AC]">{isAdmin ? 'Puoi calcolarla adesso: legge le piattaforme collegate, ci vuole mezzo minuto.' : 'La calcola un amministratore o la mail mensile dei KPI.'}</p>}
                    </div>
                    {isAdmin && (
                        <button type="button" onClick={recompute} disabled={recomputing} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2A2A26] px-3 text-sm font-medium text-[#F3F1EA] hover:bg-[#3A3A35] disabled:opacity-50">
                            {recomputing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{snap ? 'Ricalcola il mese in corso' : 'Calcola adesso'}
                        </button>
                    )}
                </div>
            </section>}

            <div className="grid grid-cols-1 gap-5 px-8 pt-6 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="flex min-w-0 flex-col gap-5">
                    {/* ───── KPI ───── */}
                    {snap && snap.kpis.length > 0 && (
                        <section aria-label="I numeri del mese" className="flex flex-col gap-3">
                            <div className="flex items-baseline justify-between">
                                <h2 className="text-lg font-semibold tracking-tight">I numeri di {data!.monthLabel.toLowerCase()}</h2>
                                <Link href="/andamento-clienti" className={link}>Mese per mese</Link>
                            </div>
                            <KpiWeeklyGrid snap={snap} />
                        </section>
                    )}

                    {/* ───── Fonti ───── */}
                    <section aria-label="Fonti dati" className="flex flex-col gap-3">
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-lg font-semibold tracking-tight">Fonti dati</h2>
                            <button type="button" onClick={() => goSezione('setup')} className={link}>Setup</button>
                        </div>
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            {([['meta', 'Meta', '#2E63E8'], ['google_ads', 'Google Ads', '#0E8A7E'], ['ga4', 'GA4', '#7B4FE0'], ['gbp', 'Schede Google', '#0E8A7E']] as const).map(([key, label, color]) => {
                                const on = !!sources?.[key];
                                return (
                                    <div key={key} className={cn(card, 'flex flex-col gap-1 p-3.5', !on && 'opacity-60')} style={{ borderTop: `3px solid ${on ? color : '#DEDAD0'}` }}>
                                        <span className="text-sm font-semibold">{label}</span>
                                        <span className={cn('text-xs font-semibold', on ? 'text-[#1F8A5B]' : 'text-[#5A5850]')}>{on ? 'collegata' : 'non collegata'}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* ───── Contenuti ───── */}
                    <section aria-label="Contenuti" className={cn(card, 'flex flex-col gap-3 p-5')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Contenuti</h2>
                            <button type="button" onClick={() => goSezione('contenuti')} className={link}>Il piano del mese</button>
                        </div>
                        <div className="flex flex-wrap gap-6 text-sm">
                            <span><b className="text-xl font-semibold">{data?.published ?? '…'}</b> <span className="text-[#5A5850]">pubblicati {data ? `a ${data.monthLabel.toLowerCase()}` : ''}</span></span>
                            <span><b className={cn('text-xl font-semibold', (data?.pendingPosts.length ?? 0) > 0 && 'text-[#8A6A00]')}>{data?.pendingPosts.length ?? '…'}</b> <span className="text-[#5A5850]">fermi</span></span>
                        </div>
                        {data && data.pendingPosts.length > 0 && (
                            <ul className="flex flex-col divide-y divide-[#ECE9E1]">
                                {data.pendingPosts.slice(0, 5).map((p) => {
                                    const days = p.requestedAt ? Math.floor((now.getTime() - Date.parse(p.requestedAt)) / 86_400_000) : null;
                                    return (
                                        <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                                            <span className="truncate"><span className="font-semibold">{p.topic}</span><span className="text-[#5A5850]"> · {p.status === 'requested' ? 'aspetta il cliente' : 'modifiche da fare'}{p.publicationDate ? ` · esce ${p.publicationDate.slice(0, 10)}` : ''}</span></span>
                                            {days !== null && <span className={cn('shrink-0 text-xs font-semibold', days >= 3 ? 'text-[#C4442A]' : 'text-[#5A5850]')}>{days === 0 ? 'oggi' : `${days} g`}</span>}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        {data && data.recent.length > 0 && (
                            <p className="text-xs text-[#5A5850]">Ultima risposta: {data.recent[0].status === 'approved' ? 'approvato' : 'modifica chiesta a'} «{data.recent[0].topic}», {agoLabel(data.recent[0].at, now)}{data.recent[0].by ? ` da ${data.recent[0].by}` : ''}.</p>
                        )}
                    </section>
                </div>

                <aside className="flex flex-col gap-4">
                    {/* ───── Lavoro aperto ───── */}
                    <section aria-label="Lavoro aperto" className={cn(card, 'flex flex-col gap-2 px-5 py-4')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Lavoro aperto</h2>
                            <button type="button" onClick={() => goSezione('lavoro')} className={link}>Tutti</button>
                        </div>
                        {groups && groups.overdue.length + groups.today.length + groups.week.length + groups.waitingClient.length === 0 && <p className="text-sm text-[#5A5850]">Niente in scadenza né fermo.</p>}
                        {groups && [...groups.overdue, ...groups.today, ...groups.week].slice(0, 6).map((t) => {
                            const late = groups.overdue.includes(t);
                            const assignee = t.assignedUserId ? usersById[t.assignedUserId] : undefined;
                            return (
                                <button key={t.id} type="button" onClick={() => setOpenTaskId(t.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1 text-left hover:underline">
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{t.title}</span><span className="truncate text-xs text-[#5A5850]">{t.projectId && projectsById[t.projectId] ? projectsById[t.projectId].name : t.status}</span></span>
                                    <span className="flex items-center gap-2"><span className={cn('text-xs font-semibold', late ? 'text-[#C4442A]' : 'text-[#5A5850]')}>{dueLabel(t.dueDate, now)}</span>{assignee && <Avatar className="h-5 w-5"><AvatarImage src={getUserAvatar(assignee)} alt="" /><AvatarFallback className="text-[8px]">{getInitials(assignee.name)}</AvatarFallback></Avatar>}</span>
                                </button>
                            );
                        })}
                        {groups && groups.waitingClient.map((t) => {
                            const d = waitingDays(t, now);
                            const tone = waitTone(d);
                            return (
                                <button key={t.id} type="button" onClick={() => setOpenTaskId(t.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1 text-left hover:underline">
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{t.title}</span><span className="text-xs text-[#5A5850]">dal cliente</span></span>
                                    <span className={cn('rounded-md px-2 py-0.5 text-xs font-bold', tone === 'long' ? 'bg-[#FBEFEC] text-[#C4442A]' : tone === 'stale' ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#F1ECFD] text-[#7B4FE0]')}>
                                        {d === null ? 'in attesa' : `⏳ fermo da ${d} ${d === 1 ? 'giorno' : 'giorni'}`}
                                    </span>
                                </button>
                            );
                        })}
                    </section>

                    {/* ───── Contatti e registro ───── */}
                    <section aria-label="Contatti e registro" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Contatti e registro</h2>
                            <button type="button" onClick={() => goSezione('lavoro', 'contatti')} className={link}>Apri</button>
                        </div>
                        {!scheda && !loading && <p className="text-sm text-[#5A5850]">Visibili a chi segue il cliente.</p>}
                        {scheda && (
                            <>
                                <div className="flex flex-col gap-0.5 text-sm">
                                    {scheda.client.email && <a href={`mailto:${scheda.client.email}`} className="truncate hover:underline">{scheda.client.email}</a>}
                                    {scheda.client.phone && <a href={`tel:${scheda.client.phone}`} className="hover:underline">{scheda.client.phone}</a>}
                                    {scheda.client.address && <span className="text-[#5A5850]">{scheda.client.address}</span>}
                                </div>
                                {scheda.entries.length === 0 ? <p className="text-sm text-[#5A5850]">Nessuna nota nel registro.</p> : (
                                    <ul className="flex flex-col divide-y divide-[#ECE9E1]">
                                        {scheda.entries.map((e) => (
                                            <li key={e.id} className="flex flex-col gap-0.5 py-2">
                                                <span className="text-xs text-[#5A5850]">{agoLabel(e.createdAt, now)} · {typeText(e)} · {e.authorName}</span>
                                                <span className="line-clamp-2 text-sm">{e.text}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </>
                        )}
                    </section>
                </aside>
            </div>
            </>}
            <TaskDetailDrawer taskId={openTaskId} onClose={() => setOpenTaskId(null)} />
        </div>
    );
}

/** Una sezione diversa da Risultati: gli strumenti del cliente in schede, poi le parti della scheda classica. */
function SezioneView({ sezione, vista, onVista, clientId, client, onOpenTask }: { sezione: Sezione; vista: { id: string; label: string; page?: string } | null; onVista: (id: string) => void; clientId: string; client: any; onOpenTask: (id: string) => void }) {
    const tabs = sezione.viste && sezione.viste.length > 1 && (
        <nav aria-label={`Viste di ${sezione.label}`} className="flex flex-wrap gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px] self-start">
            {sezione.viste.map((v) => (
                <button key={v.id} type="button" onClick={() => onVista(v.id)} aria-current={vista?.id === v.id ? 'page' : undefined}
                    className={cn('rounded-full px-3 py-1 text-[13px] font-semibold', vista?.id === v.id ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>{v.label}</button>
            ))}
        </nav>
    );
    if (vista?.page) {
        return (
            <div className="flex flex-col gap-5 px-8 pt-6">
                {tabs}
                <SchedaPaginaView page={vista.page as SchedaPagina} clientId={clientId} label={vista.label} />
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-5 px-8 pt-6">
            {tabs}
            <p className="text-sm text-[#5A5850]">{sezione.hint.charAt(0).toUpperCase() + sezione.hint.slice(1)}.</p>
            {sezione.strumenti.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {sezione.strumenti.map((t) => {
                        const on = t.connected && client ? t.connected(client) : undefined;
                        const href = t.href(clientId, client ?? undefined);
                        const external = href.startsWith('/report-pdf') || href.startsWith('http');
                        return (
                            <Link key={t.label} href={href} target={external ? '_blank' : undefined}
                                className={cn(card, 'group flex flex-col gap-1 p-4 hover:border-[#B8B5AC] hover:bg-[#FAF9F5]', on === false && 'opacity-70')}>
                                <span className="flex items-center justify-between gap-2">
                                    <span className="text-[15px] font-semibold">{t.label}</span>
                                    {on !== undefined && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', on ? 'bg-[#E3F3EA] text-[#1F8A5B]' : 'bg-[#F3F1EA] text-[#77746B]')}>{on ? 'collegato' : 'non collegato'}</span>}
                                </span>
                                <span className="text-[13px] text-[#5A5850]">{t.desc}</span>
                                <span className="mt-1 text-[13px] font-semibold text-[#8A6A00] group-hover:underline">{on === false && href.includes('sezione=setup') ? 'Collega in Setup' : `Apri${external ? ' ↗' : ''}`}</span>
                            </Link>
                        );
                    })}
                </div>
            )}
            {sezione.platforms && <PlatformPanels clientId={clientId} platforms={sezione.platforms} notConnectedHint={<a href={`/clienti/${clientId}?sezione=setup`} className="font-semibold text-[#8A6A00] hover:underline">Collegali in Setup</a>} />}
            {sezione.id === 'lavoro' && <LavoroInline clientId={clientId} onOpenTask={onOpenTask} />}
            {sezione.id === 'contenuti' && <ContenutiInline clientId={clientId} />}
            {sezione.id === 'piano' && <PianoMarketing clientId={clientId} vista={(vista?.id ?? 'riepilogo') as PianoVista} />}
            {sezione.classic.length > 0 && <ClientDetailView embed={sezione.classic} />}
        </div>
    );
}
