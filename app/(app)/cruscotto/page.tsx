'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useLayoutData } from '@/app/(app)/layout-context';
import { formatValue, type VerdictState } from '@/lib/kpi-compute';
import { cruscottoVerdict, dueSummary, localDay, nextMailDate, teamLoad, totalDelta, type CruscottoPayload, type WatchItem } from '@/lib/cruscotto';
import { taskSince, taskTodo } from '@/lib/staff-todo';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ClientMark } from '@/components/client-mark';
import { AccountCruscotto, ProduzioneCruscotto } from '@/components/cruscotto-mansione';
import { MANSIONI, mansioneOf, type Mansione } from '@/lib/mansioni';

/*
 * Il Cruscotto: la home dello staff. Una fascia scura in cima dice in una frase cosa chiede attenzione oggi,
 * sotto ci sono i dettagli. Convive con /dashboard finché non si decide cosa sostituire.
 *
 * Colori delle fonti (gli stessi dei mockup): registro/cliente ambra, Meta blu, Google verde-acqua, sito viola.
 */
const SOURCE_COLOR: Record<string, string> = { meta: 'bg-blue-600', google_ads: 'bg-teal-700', ga4: 'bg-violet-600', gbp: 'bg-teal-700' };
const STATE_LABEL: Record<VerdictState, string> = { up: 'In crescita', flat: 'Stabile', down: 'In calo', unknown: 'Dati insufficienti' };
const KIND_LABEL: Record<WatchItem['kind'], string> = { kpi: 'numeri', source: 'fonte ferma', data: 'dato mancante' };

const card = 'rounded-2xl border border-[#DCD8CE] bg-white text-[#141518]';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';

function dateHeading(now: Date): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function CruscottoPage() {
    const { currentUser, isLoadingLayout, users, allTasks, isLoadingWorkData, clientsById } = useLayoutData();
    const { authFetch } = useAuthFetch();
    const router = useRouter();
    const [data, setData] = useState<CruscottoPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [now, setNow] = useState<Date | null>(null);
    // Gli amministratori possono guardare il Cruscotto come lo vede ogni mansione; gli altri vedono quello della loro.
    const [vista, setVista] = useState<Mansione | 'generale' | null>(null);

    useEffect(() => { setNow(new Date()); }, []);
    useEffect(() => {
        if (!isLoadingLayout && currentUser?.role === 'Cliente') router.replace(`/clients/${currentUser.clientId ?? ''}`);
    }, [currentUser, isLoadingLayout, router]);

    const load = useCallback(async (fresh = false) => {
        setLoading(true);
        try {
            const res = await authFetch('/api/cruscotto', { cache: 'no-store' });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(j?.error || `Errore ${res.status}`);
            setData(j as CruscottoPayload);
            if (fresh) toast.success('Cruscotto aggiornato');
        } catch (e: any) {
            toast.error(e.message || 'Impossibile leggere il cruscotto');
        } finally { setLoading(false); }
    }, [authFetch]);

    useEffect(() => { if (currentUser && currentUser.role !== 'Cliente') load(); }, [currentUser, load]);

    const staff = useMemo(() => users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo'), [users]);
    const loads = useMemo(() => (now ? teamLoad(allTasks, staff.map((u) => u.id), now) : []), [allTasks, staff, now]);
    const due = useMemo(() => (now ? dueSummary(allTasks, now) : { overdue: 0, today: 0 }), [allTasks, now]);
    const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);
    // I task «In attesa cliente» da più giorni del dovuto: la stessa regola del vecchio «Da chiudere» (lib/staff-todo.ts)
    const stuckTasks = useMemo(() => (now ? taskTodo(allTasks, now).waitingClient : []), [allTasks, now]);

    if (!now || isLoadingLayout || !currentUser) return <Skeleton />;

    const isAdmin = currentUser.role === 'Amministratore';
    const own = mansioneOf(currentUser);
    const shown: Mansione | null = vista === 'generale' ? null : (vista ?? own);
    const switcher = (isAdmin || own) && (
        <div className="flex flex-wrap items-center gap-2 px-8 text-xs text-[#5F626B]" aria-label="Vista del Cruscotto">
            <span>Guarda come:</span>
            {[...(isAdmin || !own ? ['generale' as const] : []), ...(isAdmin ? MANSIONI : [own!]), ...(own && !isAdmin ? ['generale' as const] : [])].map((v) => (
                <button key={v} type="button" onClick={() => setVista(v)} aria-pressed={(shown ?? 'generale') === v}
                    className={cn('rounded-full border px-2.5 py-1 font-semibold', (shown ?? 'generale') === v ? 'border-[#141518] bg-[#141518] text-white' : 'border-[#DCD8CE] bg-white hover:bg-[#FAF9F5]')}>
                    {v === 'generale' ? 'Tutta l’agenzia' : v}
                </button>
            ))}
        </div>
    );
    if (shown === 'Account') return <div className="flex flex-col gap-0"><AccountCruscotto data={data} now={now} userId={currentUser.id} />{switcher}</div>;
    if (shown) return <div className="flex flex-col gap-0"><ProduzioneCruscotto data={data} now={now} userId={currentUser.id} mansione={shown} />{switcher}</div>;

    const failingSources = data ? data.sources.reduce((n, s) => n + s.failing, 0) : 0;
    const pendingPosts = data ? data.pending.requested + data.pending.changes : 0;
    const verdict = data
        ? cruscottoVerdict({ watch: data.watch.length, failingSources, pendingPosts, pendingClients: data.pending.clients, overdue: due.overdue, dueToday: due.today, counts: data.totals.counts, snapshotCount: data.snapshots })
        : null;
    const mailDate = data ? nextMailDate(data.mail.sendDay, now) : null;
    const todayKey = localDay(now);

    return (
        <div className="flex flex-col gap-6 pb-16">
            {/* ───── Fascia: verdetto e tessere ───── */}
            <header data-paper-keep className="bg-[#141518] px-8 py-7 text-[#F3F1EB]">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="flex max-w-3xl flex-col gap-2">
                        <span className="text-sm text-[#B9BBC2]">
                            {dateHeading(now)}{data ? ` · ${data.clients} clienti seguiti · fotografie di ${data.monthLabel.toLowerCase()}` : ''}
                        </span>
                        <h1 className="text-2xl font-semibold leading-[1.15] tracking-[-0.8px] text-white sm:text-[28px]">
                            {verdict ?? (loading ? 'Sto leggendo come va…' : 'Cruscotto non disponibile.')}
                        </h1>
                    </div>
                    <button
                        type="button" onClick={() => load(true)} disabled={loading}
                        className="inline-flex h-10 items-center gap-2 rounded-lg border-0 bg-[#2B2D33] px-3 text-sm font-medium text-[#F3F1EB] hover:bg-[#3A3D45] disabled:opacity-50"
                    >
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Aggiorna
                    </button>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Tile label="Clienti da guardare" value={data ? String(data.watch.length) : '…'} sub={data ? 'numeri fuori dal solito o fonti ferme' : ''} href="#da-guardare" />
                    <Tile label="Approvazioni ferme" value={data ? String(pendingPosts) : '…'} sub={data ? (pendingPosts ? `post fermi da ${data.pending.clients} ${data.pending.clients === 1 ? 'cliente' : 'clienti'}` : 'nessun post fermo') : ''} href="#fermi" />
                    <Tile label="Scadenze" value={isLoadingWorkData ? '…' : String(due.overdue + due.today)} sub={isLoadingWorkData ? '' : `${due.overdue} ${due.overdue === 1 ? 'scaduta' : 'scadute'}, ${due.today} oggi`} href="/tasks" />
                    <Tile label="Fonti dati ferme" value={data ? String(failingSources) : '…'} sub={data ? (failingSources ? data.sources.filter((s) => s.failing).map((s) => s.label).join(', ') : 'tutte rispondono') : ''} href="#fonti" />
                </div>
            </header>

            <div className="grid grid-cols-1 gap-5 px-8 xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="flex min-w-0 flex-col gap-5">
                    {/* ───── Clienti da guardare ───── */}
                    <section id="da-guardare" aria-label="Clienti da guardare" className={cn(card, 'overflow-hidden')}>
                        <div className="flex flex-col gap-1 border-b border-[#ECE9E1] px-5 py-4">
                            <h2 className="text-lg font-semibold tracking-tight">Clienti da guardare</h2>
                            <p className="text-sm text-[#5F626B]">Un cliente finisce qui quando un numero si muove più del solito o una fonte smette di rispondere.</p>
                        </div>
                        {!data && <div className="px-5 py-6 text-sm text-[#5F626B]">{loading ? 'Sto leggendo…' : 'Nessun dato.'}</div>}
                        {data && data.snapshots === 0 && (
                            <div className="px-5 py-6 text-sm text-[#5F626B]">
                                Nessuna fotografia del mese ancora calcolata. <Link href="/andamento-clienti" className={link}>Calcolale in Andamento clienti</Link>.
                            </div>
                        )}
                        {data && data.snapshots > 0 && data.watch.length === 0 && (
                            <div className="px-5 py-6 text-sm font-semibold text-[#1F8A5B]">Nessun cliente da guardare.</div>
                        )}
                        {data?.watch.map((w) => (
                            <div key={w.clientId} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-4 border-b border-[#ECE9E1] px-5 py-3.5 last:border-b-0">
                                <ClientMark client={clientsById[w.clientId]} name={w.name} size={36} />
                                <span className="flex min-w-0 flex-col gap-0.5">
                                    <span className="flex flex-wrap items-center gap-2">
                                        <Link href={`/clienti/${w.clientId}`} className="text-sm font-semibold hover:underline">{w.name}</Link>
                                        <span className={cn('text-xs font-semibold', w.state === 'down' ? 'text-[#C4442A]' : 'text-[#5F626B]')}>{STATE_LABEL[w.state]} · {KIND_LABEL[w.kind]}</span>
                                    </span>
                                    <span className="text-sm leading-snug text-[#3E424D]">{w.why}</span>
                                    {w.more.length > 0 && <span className="text-xs leading-snug text-[#5F626B]">{w.more.join(' ')}</span>}
                                </span>
                                <Link href={`/clienti/${w.clientId}`} className="inline-flex h-8 items-center rounded-lg bg-[#141518] px-3 text-xs font-semibold text-white">Apri la scheda</Link>
                            </div>
                        ))}
                        {data && data.watch.length > 0 && (
                            <div className="border-t border-[#ECE9E1] px-5 py-3"><Link href="/andamento-clienti" className={link}>Tutti i clienti, mese per mese</Link></div>
                        )}
                    </section>

                    {/* ───── Tutti i clienti insieme ───── */}
                    {data && data.snapshots > 0 && (
                        <section aria-label="Tutti i clienti insieme" className="flex flex-col gap-3">
                            <div className="flex items-baseline justify-between">
                                <h2 className="text-lg font-semibold tracking-tight">Tutti i clienti insieme, {data.monthLabel.toLowerCase()}</h2>
                                <Link href="/andamento-clienti" className={link}>Apri i report</Link>
                            </div>
                            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                <Kpi title="Spesa pubblicitaria" value={formatValue(data.totals.spend.value, 'eur')} delta={totalDelta(data.totals.spend)} tone="neutral" note={`${data.totals.spend.clients} clienti con campagne`} />
                                <Kpi title="Lead portati" value={formatValue(data.totals.leads.value, 'int')} delta={totalDelta(data.totals.leads)} tone="up" note={`${data.totals.leads.clients} clienti; reali dove inseriti, altrimenti Meta`} />
                                <Kpi title="Costo per lead" value={data.totals.costPerLead.value === null ? '—' : formatValue(data.totals.costPerLead.value, 'eur')} delta={totalDelta(data.totals.costPerLead)} tone="down" note={`${data.totals.costPerLead.clients} clienti con spesa e lead`} />
                                <Kpi title="Post pubblicati" value={String(data.published)} delta={null} tone="neutral" note={pendingPosts ? `${pendingPosts} in attesa di approvazione` : 'nessuno in attesa'} />
                            </div>
                            <div className={cn(card, 'flex flex-col gap-3 p-4')}>
                                <span className="text-sm font-semibold">Come stanno andando i clienti</span>
                                <Stacked parts={[
                                    { label: 'in crescita', value: data.totals.counts.up, color: 'bg-[#F5C518]' },
                                    { label: 'stabili', value: data.totals.counts.flat, color: 'bg-[#B9BBC2]' },
                                    { label: 'in calo', value: data.totals.counts.down, color: 'bg-[#2B2D33]' },
                                    { label: 'dati insufficienti', value: data.totals.counts.unknown, color: 'bg-[#DCD8CE]' },
                                ]} />
                                <span className="text-xs text-[#5F626B]">
                                    Confronto col mese prima sui KPI del profilo di ogni cliente, su {data.snapshots} clienti con la fotografia ({data.clients - data.snapshots} senza).
                                </span>
                            </div>
                        </section>
                    )}

                    {/* ───── Fonti dati ───── */}
                    <section id="fonti" aria-label="Fonti dati collegate" className="flex flex-col gap-3">
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-lg font-semibold tracking-tight">Fonti dati collegate</h2>
                            <Link href="/admin" className={link}>Vai in Admin</Link>
                        </div>
                        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                            {(data?.sources ?? []).map((s) => (
                                <div key={s.id} className={cn(card, 'flex flex-col gap-1.5 border-t-4 p-3.5', s.id === 'meta' ? 'border-t-[#2E63E8]' : s.id === 'ga4' ? 'border-t-[#7B4FE0]' : 'border-t-[#0E8A7E]')}>
                                    <span className="text-sm font-semibold">{s.label}</span>
                                    <span className="text-xl font-semibold tracking-tight">{s.connected}<span className="text-sm font-medium text-[#5F626B]"> clienti</span></span>
                                    <span className={cn('text-xs font-semibold', s.failing ? 'text-[#C4442A]' : 'text-[#1F8A5B]')}>
                                        {s.failing ? `${s.failing === 1 ? 'ferma per' : 'ferme per'} ${s.failingClients.slice(0, 2).join(', ')}${s.failingClients.length > 2 ? ` e altri ${s.failingClients.length - 2}` : ''}` : 'tutte rispondono'}
                                    </span>
                                </div>
                            ))}
                        </div>
                        <p className="text-xs text-[#5F626B]">«Ferma» = nell'ultima fotografia la fonte non ha risposto. Un cliente senza fotografia non si può giudicare.</p>
                    </section>
                </div>

                <aside className="flex flex-col gap-5">
                    {/* ───── La squadra oggi ───── */}
                    <section aria-label="La squadra oggi" className={cn(card, 'px-5 py-4')}>
                        <div className="mb-1 flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">La squadra oggi</h2>
                            <Link href="/tasks" className={link}>Lavoro</Link>
                        </div>
                        {loads
                            .filter((l) => l.overdue + l.today + l.week + l.waitingClient > 0)
                            .sort((a, b) => b.overdue - a.overdue || b.today - a.today || b.week - a.week)
                            .map((l) => {
                                const u = usersById[l.userId];
                                const total = Math.max(1, l.overdue + l.today + l.week);
                                return (
                                    <div key={l.userId} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#ECE9E1] py-3 last:border-b-0">
                                        <Avatar className="h-8 w-8"><AvatarImage src={getUserAvatar(u)} alt="" /><AvatarFallback className="text-[11px]">{getInitials(u?.name ?? '?')}</AvatarFallback></Avatar>
                                        <span className="flex flex-col gap-1.5">
                                            <span className="text-sm font-semibold">{u?.name ?? l.userId}</span>
                                            <span className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-[#ECE9E1]">
                                                <span className="bg-[#C4442A]" style={{ flex: l.overdue / total }} />
                                                <span className="bg-[#F5C518]" style={{ flex: l.today / total }} />
                                                <span className="bg-[#DCD8CE]" style={{ flex: l.week / total }} />
                                            </span>
                                        </span>
                                        <span className="flex flex-col items-end gap-0.5">
                                            <span className="text-sm font-semibold">{l.today} oggi</span>
                                            <span className={cn('text-xs', l.overdue ? 'text-[#C4442A]' : 'text-[#5F626B]')}>
                                                {l.overdue ? `${l.overdue} ${l.overdue === 1 ? 'scaduta' : 'scadute'}` : l.waitingClient ? `${l.waitingClient} dal cliente` : 'nulla in ritardo'}
                                            </span>
                                        </span>
                                    </div>
                                );
                            })}
                        {!isLoadingWorkData && loads.every((l) => l.overdue + l.today + l.week + l.waitingClient === 0) && (
                            <p className="py-3 text-sm text-[#5F626B]">Nessun task con scadenza nei prossimi sette giorni.</p>
                        )}
                        <div className="flex flex-wrap gap-3 pt-3 text-xs text-[#5F626B]">
                            <Legend color="bg-[#C4442A]" label="scadute" /><Legend color="bg-[#F5C518]" label="oggi" /><Legend color="bg-[#DCD8CE]" label="entro sette giorni" />
                        </div>
                    </section>

                    {/* ───── Task fermi dal cliente ───── */}
                    <section aria-label="Task fermi dal cliente" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Fermi dal cliente</h2>
                            <span className="text-xs text-[#5F626B]">{stuckTasks.length} task</span>
                        </div>
                        {!isLoadingWorkData && stuckTasks.length === 0 && <p className="text-sm text-[#5F626B]">Nessun task aspetta il cliente da più di tre giorni.</p>}
                        {stuckTasks.slice(0, 5).map((t) => {
                            const since = taskSince(t);
                            const days = since ? Math.floor((now.getTime() - Date.parse(since)) / 86_400_000) : null;
                            return (
                                <Link key={t.id} href={`/tasks?taskId=${t.id}`} className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-3 hover:underline">
                                    <span className={cn('text-sm font-semibold', (days ?? 0) >= 10 ? 'text-[#C4442A]' : 'text-[#8A6A00]')}>{days === null ? '—' : `${days} g`}</span>
                                    <span className="flex min-w-0 flex-col">
                                        <span className="truncate text-sm font-semibold">{t.title}</span>
                                        <span className="truncate text-xs text-[#5F626B]">{clientsById[t.clientId]?.name ?? ''}</span>
                                    </span>
                                </Link>
                            );
                        })}
                        {stuckTasks.length > 5 && <Link href="/tasks" className={cn(link, 'text-xs')}>e altri {stuckTasks.length - 5}: tutti in Lavoro</Link>}
                    </section>

                    {/* ───── Post fermi ───── */}
                    <section id="fermi" aria-label="Post fermi" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-base font-semibold">Post fermi</h2>
                            <Link href="/editorial-plan" className={link}>Piani</Link>
                        </div>
                        {data && data.pending.byClient.length === 0 && <p className="text-sm text-[#5F626B]">Nessun post aspetta il cliente.</p>}
                        {data?.pending.byClient.slice(0, 6).map((p) => {
                            const days = p.oldest ? Math.floor((now.getTime() - Date.parse(p.oldest)) / 86_400_000) : null;
                            return (
                                <div key={p.clientId} className="flex items-center justify-between gap-3">
                                    <span className="flex min-w-0 flex-col">
                                        <Link href={`/clients/${p.clientId}`} className="truncate text-sm font-semibold hover:underline">{p.name}</Link>
                                        <span className="text-xs text-[#5F626B]">
                                            {p.requested ? `${p.requested} dal cliente` : ''}{p.requested && p.changes ? ' · ' : ''}{p.changes ? `${p.changes} con modifiche da fare` : ''}
                                        </span>
                                    </span>
                                    {days !== null && <span className={cn('shrink-0 text-xs font-semibold', days >= 3 ? 'text-[#C4442A]' : 'text-[#5F626B]')}>{days === 0 ? 'oggi' : `${days} g`}</span>}
                                </div>
                            );
                        })}
                        {data && data.pending.byClient.length > 6 && <span className="text-xs text-[#5F626B]">e altri {data.pending.byClient.length - 6} clienti</span>}
                    </section>

                    {/* ───── Date fisse ───── */}
                    <section aria-label="Prossime date fisse" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <h2 className="text-base font-semibold">Prossime date fisse</h2>
                        {mailDate && data && (
                            <DateRow date={mailDate} highlight={localDay(mailDate) === todayKey} title={`Mail mensile dei KPI a ${data.mail.included} clienti`}>
                                {data.mail.missingProfile.length > 0 ? (
                                    <>
                                        <span className="text-xs font-semibold text-[#C4442A]">
                                            {data.mail.missingProfile.length} senza profilo: {data.mail.missingProfile.slice(0, 3).map((c) => c.name).join(', ')}{data.mail.missingProfile.length > 3 ? '…' : ''}
                                        </span>
                                        <Link href="/admin/report-mensile" className={cn(link, 'text-xs')}>Sistemali ora</Link>
                                    </>
                                ) : <span className="text-xs text-[#5F626B]">tutti hanno un profilo</span>}
                            </DateRow>
                        )}
                        <DateRow date={firstOfNextMonth(now)} title="Partono i piani del mese nuovo">
                            <span className="text-xs text-[#5F626B]">i post approvati escono da soli nel giorno previsto</span>
                        </DateRow>
                    </section>

                    {/* ───── Risposte recenti ───── */}
                    <section aria-label="Risposte dei clienti" className={cn(card, 'px-5 py-4')}>
                        <h2 className="mb-1 text-base font-semibold">Risposte dei clienti, ultime 48 ore</h2>
                        {data && data.recent.length === 0 && <p className="py-2 text-sm text-[#5F626B]">Nessuna risposta.</p>}
                        {data?.recent.map((r, i) => (
                            <div key={`${r.clientId}-${i}`} className="grid grid-cols-[44px_10px_minmax(0,1fr)] items-start gap-2.5 border-b border-[#ECE9E1] py-2 last:border-b-0">
                                <span className="pt-0.5 text-xs text-[#5F626B]">{timeOf(r.at, now)}</span>
                                <span className={cn('mt-1.5 h-2 w-2 rounded-full', r.status === 'approved' ? 'bg-[#F5C518]' : 'bg-[#2B2D33]')} />
                                <span className="text-sm leading-snug">
                                    <Link href={`/clients/${r.clientId}`} className="font-semibold hover:underline">{r.name}</Link>
                                    {r.status === 'approved' ? ' ha approvato ' : ' ha chiesto una modifica a '}<span className="text-[#3E424D]">«{r.topic}»</span>{r.by ? <span className="text-[#5F626B]"> · {r.by}</span> : null}
                                </span>
                            </div>
                        ))}
                    </section>
                </aside>
            </div>
            {switcher}
        </div>
    );
}

/* ───────────── pezzi ───────────── */

function Tile({ label, value, sub, href }: { label: string; value: string; sub: string; href: string }) {
    const body = (
        <>
            <span className="text-xs font-semibold text-[#B9BBC2]">{label}</span>
            <span className="text-3xl font-semibold leading-none tracking-tight text-white">{value}</span>
            <span className="min-h-[1rem] text-xs text-[#7E818A]">{sub}</span>
        </>
    );
    const cls = 'flex flex-col gap-1.5 rounded-[14px] border border-[#2B2D33] bg-[#1C1E23] px-[18px] py-4 hover:border-[#5F626B]';
    return href.startsWith('#') ? <a href={href} className={cls}>{body}</a> : <Link href={href} className={cls}>{body}</Link>;
}

function Kpi({ title, value, delta, tone, note }: { title: string; value: string; delta: string | null; tone: 'up' | 'down' | 'neutral'; note: string }) {
    // Verde/rosso solo sulla differenza, e solo dove il verso è chiaro: la spesa che cresce non è né buona né cattiva da sola
    const good = delta && tone !== 'neutral' ? (tone === 'up' ? !delta.startsWith('-') : delta.startsWith('-')) : null;
    return (
        <div className={cn(card, 'flex flex-col gap-2 p-4')}>
            <span className="text-sm text-[#5F626B]">{title}</span>
            <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-semibold leading-none tracking-tight">{value}</span>
                {delta && <span className={cn('text-sm font-semibold', good === null ? 'text-[#5F626B]' : good ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>{delta}</span>}
            </div>
            <span className="text-xs text-[#5F626B]">{note}</span>
        </div>
    );
}

function Stacked({ parts }: { parts: { label: string; value: number; color: string }[] }) {
    const total = parts.reduce((n, p) => n + p.value, 0) || 1;
    return (
        <div className="flex flex-col gap-2">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-md">
                {parts.filter((p) => p.value > 0).map((p) => <span key={p.label} className={p.color} style={{ flex: p.value / total }} />)}
            </div>
            <div className="flex flex-wrap gap-4">
                {parts.map((p) => (
                    <span key={p.label} className="inline-flex items-center gap-1.5 text-xs text-[#5F626B]">
                        <span className={cn('h-2 w-2 rounded-sm', p.color)} />{p.label} <b className="font-semibold text-foreground">{p.value}</b>
                    </span>
                ))}
            </div>
        </div>
    );
}

const Legend = ({ color, label }: { color: string; label: string }) => (
    <span className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-sm', color)} />{label}</span>
);

function DateRow({ date, title, highlight, children }: { date: Date; title: string; highlight?: boolean; children: React.ReactNode }) {
    const wd = new Intl.DateTimeFormat('it-IT', { weekday: 'short' }).format(date).replace('.', '');
    return (
        <div className="grid grid-cols-[48px_minmax(0,1fr)] items-start gap-3">
            <span className={cn('flex flex-col items-center rounded-lg py-1.5', highlight ? 'bg-[#FFF6D1] text-[#8A6A00]' : 'bg-[#ECE9E1]')}>
                <span className="text-[11px]">{wd}</span>
                <span className="text-lg font-semibold leading-none">{date.getDate()}</span>
            </span>
            <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{title}</span>
                {children}
            </span>
        </div>
    );
}

function firstOfNextMonth(now: Date): Date { return new Date(now.getFullYear(), now.getMonth() + 1, 1); }

function timeOf(iso: string, now: Date): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const sameDay = localDay(d) === localDay(now);
    return sameDay ? new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(d) : new Intl.DateTimeFormat('it-IT', { weekday: 'short' }).format(d).replace('.', '');
}

function Skeleton() {
    return (
        <div className="flex animate-pulse flex-col gap-6 pb-16">
            <div data-paper-keep className="h-56 bg-[#141518]/90" />
            <div className="grid grid-cols-1 gap-5 px-8 xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="flex flex-col gap-5"><div className="h-72 rounded-2xl bg-[#ECE9E1]" /><div className="h-40 rounded-2xl bg-[#ECE9E1]" /></div>
                <div className="flex flex-col gap-5"><div className="h-56 rounded-2xl bg-[#ECE9E1]" /><div className="h-40 rounded-2xl bg-[#ECE9E1]" /></div>
            </div>
        </div>
    );
}
