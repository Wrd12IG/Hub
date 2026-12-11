'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useLayoutData } from '@/app/(app)/layout-context';
import { cruscottoVerdict, localDay, nextMailDate, type CruscottoPayload } from '@/lib/cruscotto';
import { groupTasks, waitingDays } from '@/lib/oggi';
import { agendaBetween } from '@/lib/agenda';
import { rejectionOf } from '@/lib/task-decisions';
import { isClosedTask } from '@/lib/task-model';
import { changesFor, isVideoFormat, MANSIONE_INFO, myClientIds, productionQueue, whenLabel, type Mansione, type ProductionItem } from '@/lib/mansioni';
import { cn } from '@/lib/utils';
import { ClientMark } from '@/components/client-mark';

/*
 * Il Cruscotto per mansione (lib/mansioni.ts). Stessa fascia scura in cima e stessi pezzi della versione generale,
 * ma con quello che serve a chi fa quel lavoro:
 *  - Account: solo i clienti di cui è referente (responsabile o social manager; il backup no), come vanno e cosa aspetta;
 *  - Graphic designer / Content creator: cosa preparare nei prossimi 14 giorni, le modifiche chieste dai clienti,
 *    i propri task e le riprese in calendario.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white text-[#0F0F0D]';
const link = 'text-sm font-semibold text-[#8A6A00] hover:underline';
const STATE: Record<string, { label: string; tone: string }> = {
    up: { label: 'In crescita', tone: 'text-[#1F8A5B]' }, flat: { label: 'Stabile', tone: 'text-[#5A5850]' },
    down: { label: 'In calo', tone: 'text-[#C4442A]' }, unknown: { label: 'Dati insufficienti', tone: 'text-[#77746B]' },
};

function dateHeading(now: Date): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    return s.charAt(0).toUpperCase() + s.slice(1);
}
function dayHeading(day: string): string {
    const s = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${day}T12:00:00`));
    return s.charAt(0).toUpperCase() + s.slice(1);
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Header({ now, kicker, title, tiles }: { now: Date; kicker: string; title: string; tiles: { label: string; value: string; sub: string; href: string }[] }) {
    return (
        <header data-paper-keep className="bg-[#0F0F0D] px-8 py-7 text-[#F3F1EA]">
            <div className="flex max-w-3xl flex-col gap-2">
                <span className="text-sm text-[#B8B5AC]">{dateHeading(now)} · {kicker}</span>
                <h1 className="text-2xl font-semibold leading-[1.15] tracking-[-0.8px] text-white sm:text-[28px]">{title}</h1>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {tiles.map((t) => {
                    const body = (<><span className="text-xs font-semibold text-[#B8B5AC]">{t.label}</span><span className="text-3xl font-semibold leading-none tracking-tight text-white">{t.value}</span><span className="min-h-[1rem] text-xs text-[#77746B]">{t.sub}</span></>);
                    const cls = 'flex flex-col gap-1.5 rounded-[14px] border border-[#2A2A26] bg-[#1C1C19] px-[18px] py-4 hover:border-[#5A5850]';
                    return t.href.startsWith('#') ? <a key={t.label} href={t.href} className={cls}>{body}</a> : <Link key={t.label} href={t.href} className={cls}>{body}</Link>;
                })}
            </div>
        </header>
    );
}

function SectionHead({ title, hint, right }: { title: string; hint?: string; right?: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#ECE9E1] px-5 py-4">
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            {hint && <span className="text-sm text-[#5A5850]">{hint}</span>}
            {right && <span className="ml-auto">{right}</span>}
        </div>
    );
}

/* ───────────────────────────── Account ───────────────────────────── */

export function AccountCruscotto({ data, now, userId }: { data: CruscottoPayload | null; now: Date; userId: string }) {
    const { allTasks, clientsById, isLoadingWorkData, currentUser } = useLayoutData();
    const mine = useMemo(() => myClientIds(Object.values(clientsById ?? {}), userId), [clientsById, userId]);
    const scoped = mine.size > 0;
    const has = (id: string) => !scoped || mine.has(id);

    const myTasks = useMemo(() => groupTasks(allTasks, userId, now), [allTasks, userId, now]);
    const clientTasks = useMemo(() => allTasks.filter((t) => !isClosedTask(t) && (mine.size === 0 || mine.has(t.clientId))), [allTasks, mine]);
    const waiting = useMemo(() => groupTasks(clientTasks, null, now).waitingClient, [clientTasks, now]);

    const watch = (data?.watch ?? []).filter((w) => has(w.clientId));
    const pending = (data?.pending.byClient ?? []).filter((p) => has(p.clientId));
    const pendingPosts = pending.reduce((n, p) => n + p.requested + p.changes, 0);
    const recent = (data?.recent ?? []).filter((r) => has(r.clientId));
    const rows = (data?.perClient ?? []).filter((c) => has(c.id));
    const counts = { up: 0, flat: 0, down: 0, unknown: 0 };
    for (const r of rows) counts[(r.state ?? 'unknown') as keyof typeof counts]++;
    const verdict = data ? cruscottoVerdict({ watch: watch.length, failingSources: 0, pendingPosts, pendingClients: pending.length, overdue: myTasks.overdue.length, dueToday: myTasks.today.length, counts, snapshotCount: rows.filter((r) => r.state).length }) : 'Sto leggendo i tuoi clienti…';
    const mailDate = data ? nextMailDate(data.mail.sendDay, now) : null;

    const watchIds = new Set(watch.map((w) => w.clientId));
    const pendingBy = Object.fromEntries(pending.map((p) => [p.clientId, p]));
    const waitingBy: Record<string, number> = {};
    for (const t of waiting) waitingBy[t.clientId] = (waitingBy[t.clientId] ?? 0) + 1;
    const overdueBy: Record<string, number> = {};
    const today = localDay(now);
    for (const t of clientTasks) if (t.dueDate && localDay(new Date(t.dueDate)) < today) overdueBy[t.clientId] = (overdueBy[t.clientId] ?? 0) + 1;
    const sorted = rows.slice().sort((a, b) => Number(watchIds.has(b.id)) - Number(watchIds.has(a.id)) || (pendingBy[b.id]?.requested ?? 0) + (waitingBy[b.id] ?? 0) - (pendingBy[a.id]?.requested ?? 0) - (waitingBy[a.id] ?? 0) || a.name.localeCompare(b.name));

    return (
        <div className="flex flex-col gap-6 pb-16">
            <Header now={now} kicker={scoped ? `Account · ${plural(mine.size, 'cliente tuo', 'clienti tuoi')}` : 'Account · nessun cliente assegnato, vedi tutti'} title={verdict} tiles={[
                { label: 'Clienti da guardare', value: data ? String(watch.length) : '…', sub: 'numeri fuori dal solito', href: '#i-tuoi-clienti' },
                { label: 'Post fermi dal cliente', value: data ? String(pendingPosts) : '…', sub: pending.length ? `da ${plural(pending.length, 'cliente', 'clienti')}` : 'nessuno', href: '#post-fermi' },
                { label: 'Task fermi dal cliente', value: isLoadingWorkData ? '…' : String(waiting.length), sub: 'da più di tre giorni', href: '#task-fermi' },
                { label: 'Le tue scadenze', value: isLoadingWorkData ? '…' : String(myTasks.overdue.length + myTasks.today.length), sub: `${myTasks.overdue.length} scadute, ${myTasks.today.length} oggi`, href: '/oggi' },
            ]} />

            <div className="grid grid-cols-1 gap-5 px-8 xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="flex min-w-0 flex-col gap-5">
                    <section id="i-tuoi-clienti" aria-label="I tuoi clienti" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title={scoped ? 'I tuoi clienti' : 'Tutti i clienti'} hint={data ? `come vanno a ${data.monthLabel.toLowerCase()} e cosa aspetta` : undefined} right={<Link href="/clienti" className={link}>Clienti</Link>} />
                        {!data && <p className="px-5 py-6 text-sm text-[#5A5850]">Sto leggendo…</p>}
                        {sorted.map((r) => {
                            const w = watch.find((x) => x.clientId === r.id);
                            const st = STATE[r.state ?? 'unknown'];
                            const bits = [
                                pendingBy[r.id]?.requested ? plural(pendingBy[r.id].requested, 'post aspetta il cliente', 'post aspettano il cliente') : '',
                                pendingBy[r.id]?.changes ? plural(pendingBy[r.id].changes, 'post con modifiche', 'post con modifiche') : '',
                                waitingBy[r.id] ? plural(waitingBy[r.id], 'task fermo dal cliente', 'task fermi dal cliente') : '',
                                overdueBy[r.id] ? plural(overdueBy[r.id], 'task scaduto', 'task scaduti') : '',
                            ].filter(Boolean);
                            return (
                                <Link key={r.id} href={`/clienti/${r.id}`} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-4 border-b border-[#ECE9E1] px-5 py-3.5 last:border-b-0 hover:bg-[#FAF9F5]">
                                    <ClientMark client={clientsById[r.id]} name={r.name} size={36} />
                                    <span className="flex min-w-0 flex-col gap-0.5">
                                        <span className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-semibold">{r.name}</span>
                                            <span className={cn('text-xs font-semibold', st.tone)}>{st.label}</span>
                                        </span>
                                        <span className="text-sm leading-snug text-[#3F3D38]">{w?.why ?? r.headline ?? 'Nessuna fotografia del mese.'}</span>
                                        {bits.length > 0 && <span className="text-xs text-[#5A5850]">{bits.join(' · ')}</span>}
                                    </span>
                                    {w && <span className="rounded-full bg-[#FBEFEC] px-2 py-0.5 text-xs font-bold text-[#C4442A]">da guardare</span>}
                                </Link>
                            );
                        })}
                    </section>
                </div>

                <aside className="flex flex-col gap-5">
                    <section id="post-fermi" aria-label="Post fermi" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between"><h2 className="text-base font-semibold">Post fermi</h2><Link href="/editorial-plan/approvazioni" className={link}>Approvazioni</Link></div>
                        {data && pending.length === 0 && <p className="text-sm text-[#5A5850]">Nessun post aspetta i tuoi clienti.</p>}
                        {pending.slice(0, 6).map((p) => {
                            const days = p.oldest ? Math.floor((now.getTime() - Date.parse(p.oldest)) / 86_400_000) : null;
                            return (
                                <div key={p.clientId} className="flex items-center justify-between gap-3">
                                    <span className="flex min-w-0 flex-col">
                                        <Link href={`/clienti/${p.clientId}`} className="truncate text-sm font-semibold hover:underline">{p.name}</Link>
                                        <span className="text-xs text-[#5A5850]">{p.requested ? `${p.requested} dal cliente` : ''}{p.requested && p.changes ? ' · ' : ''}{p.changes ? `${p.changes} con modifiche` : ''}</span>
                                    </span>
                                    {days !== null && <span className={cn('shrink-0 text-xs font-semibold', days >= 3 ? 'text-[#C4442A]' : 'text-[#5A5850]')}>{days === 0 ? 'oggi' : `${days} g`}</span>}
                                </div>
                            );
                        })}
                    </section>

                    <section id="task-fermi" aria-label="Task fermi dal cliente" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between"><h2 className="text-base font-semibold">Fermi dal cliente</h2><span className="text-xs text-[#5A5850]">{waiting.length} task</span></div>
                        {!isLoadingWorkData && waiting.length === 0 && <p className="text-sm text-[#5A5850]">Nessun task aspetta i tuoi clienti da più di tre giorni.</p>}
                        {waiting.slice(0, 6).map((t) => {
                            const days = waitingDays(t, now);
                            return (
                                <Link key={t.id} href={`/lavoro?taskId=${t.id}`} className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-3 hover:underline">
                                    <span className={cn('text-sm font-semibold', (days ?? 0) >= 10 ? 'text-[#C4442A]' : 'text-[#8A6A00]')}>{days === null ? '—' : `${days} g`}</span>
                                    <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{t.title}</span><span className="truncate text-xs text-[#5A5850]">{clientsById[t.clientId]?.name ?? ''}</span></span>
                                </Link>
                            );
                        })}
                    </section>

                    <section aria-label="Risposte dei clienti" className={cn(card, 'px-5 py-4')}>
                        <h2 className="mb-1 text-base font-semibold">Risposte dei tuoi clienti, ultime 48 ore</h2>
                        {data && recent.length === 0 && <p className="py-2 text-sm text-[#5A5850]">Nessuna risposta.</p>}
                        {recent.map((r, i) => (
                            <div key={`${r.clientId}-${i}`} className="grid grid-cols-[10px_minmax(0,1fr)] items-start gap-2.5 border-b border-[#ECE9E1] py-2 last:border-b-0">
                                <span className={cn('mt-1.5 h-2 w-2 rounded-full', r.status === 'approved' ? 'bg-[#FFD21F]' : 'bg-[#2A2A26]')} />
                                <span className="text-sm leading-snug"><b className="font-semibold">{r.name}</b>{r.status === 'approved' ? ' ha approvato ' : ' ha chiesto una modifica a '}<span className="text-[#3F3D38]">«{r.topic}»</span></span>
                            </div>
                        ))}
                    </section>

                    {mailDate && data && currentUser?.role === 'Amministratore' && (
                        <section aria-label="Mail KPI" className={cn(card, 'flex flex-col gap-1 px-5 py-4')}>
                            <span className="text-xs text-[#77746B]">{dayHeading(localDay(mailDate))}</span>
                            <span className="text-sm font-semibold">Parte la mail mensile dei KPI</span>
                            {(() => { const miss = data.mail.missingProfile.filter((c) => has(c.id)); return miss.length ? <span className="text-xs font-semibold text-[#C4442A]">senza profilo: {miss.map((c) => c.name).join(', ')}</span> : <span className="text-xs text-[#5A5850]">i tuoi clienti hanno tutti un profilo</span>; })()}
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

/* ─────────────────────── Graphic designer / Content creator ─────────────────────── */

export function ProduzioneCruscotto({ data, now, userId, mansione }: { data: CruscottoPayload | null; now: Date; userId: string; mansione: Exclude<Mansione, 'Account'> }) {
    const { allTasks, calendarActivities, clientsById, isLoadingWorkData } = useLayoutData();
    const today = localDay(now);
    const tasks = useMemo(() => groupTasks(allTasks, userId, now), [allTasks, userId, now]);
    const rejected = useMemo(() => allTasks.filter((t) => t.assignedUserId === userId && rejectionOf(t)), [allTasks, userId]);
    const items = useMemo(() => data?.production ?? [], [data]);
    const queue = useMemo(() => productionQueue(items, mansione, today, 14), [items, mansione, today]);
    const changes = useMemo(() => changesFor(items, mansione), [items, mansione]);
    const myTaskIds = useMemo(() => new Set(allTasks.filter((t) => t.assignedUserId === userId).map((t) => t.id)), [allTasks, userId]);
    const agenda = useMemo(() => {
        const from = new Date(now); from.setHours(0, 0, 0, 0);
        return agendaBetween(calendarActivities, from, new Date(from.getTime() + 8 * 86_400_000), userId, { includeShared: false });
    }, [calendarActivities, userId, now]);
    const isCreator = mansione === 'Content creator';
    const what = isCreator ? 'video' : 'grafica';
    const mineFirst = (a: ProductionItem, b: ProductionItem) => Number(b.taskIds.some((id) => myTaskIds.has(id))) - Number(a.taskIds.some((id) => myTaskIds.has(id)));

    const due = tasks.overdue.length + tasks.today.length;
    const thisWeek = queue.filter((q) => q.publicationDate <= localDay(new Date(now.getTime() + 6 * 86_400_000))).length;
    const parts: string[] = [];
    if (tasks.overdue.length) parts.push(plural(tasks.overdue.length, 'task scaduto', 'task scaduti'));
    if (changes.length) parts.push(plural(changes.length, 'modifica chiesta dai clienti', 'modifiche chieste dai clienti'));
    if (thisWeek) parts.push(`${thisWeek} ${isCreator ? (thisWeek === 1 ? 'video' : 'video') : (thisWeek === 1 ? 'contenuto' : 'contenuti')} senza ${what} che esc${thisWeek === 1 ? 'e' : 'ono'} entro sette giorni`);
    const title = !data ? 'Sto leggendo il piano editoriale…' : parts.length ? `Hai ${parts.slice(0, -1).join(', ')}${parts.length > 1 ? ' e ' : ''}${parts[parts.length - 1]}.` : `Niente di urgente: ${queue.length ? `${plural(queue.length, 'contenuto', 'contenuti')} da preparare nelle prossime due settimane.` : 'il piano dei prossimi 14 giorni è a posto.'}`;

    const byDay: { day: string; items: ProductionItem[] }[] = [];
    for (const q of queue) { const g = byDay.find((d) => d.day === q.publicationDate); if (g) g.items.push(q); else byDay.push({ day: q.publicationDate, items: [q] }); }
    for (const g of byDay) g.items.sort(mineFirst);

    const itemRow = (i: ProductionItem, showComment: boolean) => {
        const client = clientsById[i.clientId];
        const mineTask = i.taskIds.some((id) => myTaskIds.has(id));
        const n = Math.round((Date.parse(`${i.publicationDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
        return (
            <Link key={i.id} href={`/clienti/${i.clientId}`} className="grid grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-[#ECE9E1] px-5 py-3 last:border-b-0 hover:bg-[#FAF9F5]">
                <ClientMark client={client} size={34} />
                <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold">{i.topic || 'Senza titolo'}</span>
                        {mineTask && <span className="shrink-0 rounded bg-[#FFF6D1] px-1.5 text-[11px] font-bold text-[#8A6A00]">tuo</span>}
                    </span>
                    <span className="truncate text-xs text-[#5A5850]"><b className="font-semibold text-[#0F0F0D]">{client?.name ?? ''}</b> · {i.format || 'formato?'}{!showComment && (isVideoFormat(i.format) ? !i.hasVideo : !i.hasMedia) ? ` · manca ${isVideoFormat(i.format) ? 'il video' : 'la grafica'}` : ''}{!i.hasCopy ? ' · manca il testo' : ''}</span>
                    {showComment && i.comment && <span className="text-xs leading-snug text-[#C4442A]">«{i.comment}»</span>}
                </span>
                <span className={cn('whitespace-nowrap text-xs font-semibold', n <= 1 ? 'text-[#C4442A]' : 'text-[#5A5850]')}>{i.publicationDate ? `esce ${whenLabel(i.publicationDate, today)}` : ''}</span>
            </Link>
        );
    };

    return (
        <div className="flex flex-col gap-6 pb-16">
            <Header now={now} kicker={`${MANSIONE_INFO[mansione].short} · ${MANSIONE_INFO[mansione].focus}`} title={title} tiles={[
                { label: 'I tuoi task', value: isLoadingWorkData ? '…' : String(due), sub: `${tasks.overdue.length} scaduti, ${tasks.today.length} oggi`, href: '/oggi' },
                { label: 'Modifiche chieste', value: data ? String(changes.length) : '…', sub: 'dai clienti sui post', href: '#modifiche' },
                { label: `Senza ${what}`, value: data ? String(queue.length) : '…', sub: 'escono nei prossimi 14 giorni', href: '#da-preparare' },
                { label: 'Rifiutati', value: isLoadingWorkData ? '…' : String(rejected.length), sub: 'task tornati indietro', href: '#rifiutati' },
            ]} />

            <div className="grid grid-cols-1 gap-5 px-8 xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="flex min-w-0 flex-col gap-5">
                    <section id="modifiche" aria-label="Modifiche chieste dai clienti" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title="Modifiche chieste dai clienti" hint={isCreator ? 'su reel e video' : 'su post, caroselli e storie'} right={<Link href="/editorial-plan" className={link}>Piano editoriale</Link>} />
                        {!data && <p className="px-5 py-5 text-sm text-[#5A5850]">Sto leggendo…</p>}
                        {data && changes.length === 0 && <p className="px-5 py-5 text-sm text-[#5A5850]">Nessuna modifica da fare.</p>}
                        {changes.slice(0, 10).map((i) => itemRow(i, true))}
                    </section>

                    <section id="da-preparare" aria-label="Da preparare" className={cn(card, 'overflow-hidden')}>
                        <SectionHead title="Da preparare" hint={`contenuti dei prossimi 14 giorni senza ${what}, per giorno di uscita`} />
                        {!data && <p className="px-5 py-5 text-sm text-[#5A5850]">Sto leggendo…</p>}
                        {data && queue.length === 0 && <p className="px-5 py-5 text-sm font-semibold text-[#1F8A5B]">Tutti i contenuti dei prossimi 14 giorni hanno {isCreator ? 'il video' : 'la grafica'}.</p>}
                        {byDay.map((g) => (
                            <div key={g.day}>
                                <div className="border-b border-[#ECE9E1] bg-[#FAF9F5] px-5 py-2 text-xs font-bold text-[#77746B]">{dayHeading(g.day)} · {plural(g.items.length, 'contenuto', 'contenuti')}</div>
                                {g.items.map((i) => itemRow(i, false))}
                            </div>
                        ))}
                    </section>
                </div>

                <aside className="flex flex-col gap-5">
                    <section aria-label="I tuoi task" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between"><h2 className="text-base font-semibold">I tuoi task da chiudere</h2><Link href="/oggi" className={link}>Oggi</Link></div>
                        {!isLoadingWorkData && due === 0 && <p className="text-sm text-[#5A5850]">Niente di scaduto né in scadenza oggi.</p>}
                        {[...tasks.overdue, ...tasks.today].slice(0, 6).map((t) => (
                            <Link key={t.id} href={`/lavoro?taskId=${t.id}`} className="flex min-w-0 flex-col hover:underline">
                                <span className="truncate text-sm font-semibold">{t.title}</span>
                                <span className={cn('truncate text-xs', tasks.overdue.includes(t) ? 'text-[#C4442A]' : 'text-[#5A5850]')}>{clientsById[t.clientId]?.name ?? ''} · {tasks.overdue.includes(t) ? 'scaduto' : 'oggi'}</span>
                            </Link>
                        ))}
                        {due > 6 && <Link href="/oggi" className={cn(link, 'text-xs')}>e altri {due - 6}</Link>}
                    </section>

                    <section id="rifiutati" aria-label="Rifiutati" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <h2 className="text-base font-semibold">Tornati indietro</h2>
                        {!isLoadingWorkData && rejected.length === 0 && <p className="text-sm text-[#5A5850]">Nessun task rifiutato da rifare.</p>}
                        {rejected.slice(0, 5).map((t) => (
                            <Link key={t.id} href={`/lavoro?taskId=${t.id}`} className="flex min-w-0 flex-col hover:underline">
                                <span className="truncate text-sm font-semibold">{t.title}</span>
                                <span className="text-xs leading-snug text-[#C4442A]">«{rejectionOf(t)!.reason}»</span>
                            </Link>
                        ))}
                    </section>

                    <section aria-label="In calendario" className={cn(card, 'flex flex-col gap-3 px-5 py-4')}>
                        <div className="flex items-baseline justify-between"><h2 className="text-base font-semibold">{isCreator ? 'Riprese e attività' : 'In calendario'}</h2><Link href="/calendario" className={link}>Calendario</Link></div>
                        {agenda.length === 0 && <p className="text-sm text-[#5A5850]">Niente in calendario nei prossimi sette giorni.</p>}
                        {agenda.slice(0, 7).map((a) => (
                            <Link key={a.id} href={`/calendario?day=${a.day}`} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3 hover:underline">
                                <span className="text-xs font-semibold text-[#5A5850]">{whenLabel(a.day, today)}</span>
                                <span className="flex min-w-0 flex-col"><span className="truncate text-sm font-semibold">{a.title}</span><span className="truncate text-xs text-[#5A5850]">{[a.clientIds.map((id) => clientsById[id]?.name).filter(Boolean)[0], a.when].filter(Boolean).join(' · ')}</span></span>
                            </Link>
                        ))}
                    </section>
                </aside>
            </div>
        </div>
    );
}
