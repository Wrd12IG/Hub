'use client';

import { authFetch } from '@/lib/client-api-auth';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, CheckCircle2, ExternalLink, Loader2, MessageSquareWarning } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ClientPedItem } from '@/lib/client-ped';

type Tab = 'approve' | 'working' | 'scheduled' | 'published' | 'all';

const TABS: { key: Tab; label: string }[] = [
    { key: 'approve', label: 'Da approvare' },
    { key: 'working', label: 'In lavorazione' },
    { key: 'scheduled', label: 'Programmati' },
    { key: 'published', label: 'Pubblicati' },
    { key: 'all', label: 'Tutti' },
];

function groupOf(i: ClientPedItem): Tab {
    if (i.anteprima) return 'working';
    if (i.awaitingClient) return 'approve';
    if (i.status === 'Pubblicato') return 'published';
    if (i.status === 'Bozza') return 'working'; // visibile solo se tornata per le sue modifiche
    return 'scheduled';
}

function formatWhen(v: string | null): string {
    if (!v) return 'Data da definire';
    const d = new Date(v);
    if (isNaN(d.getTime())) return 'Data da definire';
    const day = d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    return v.includes('T') ? `${day} · ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : day;
}

/**
 * Il PED come lo vede il cliente: i contenuti che il team gli ha mandato, da approvare o chiedere di modificare.
 * Dati dal percorso /api/clients/[id]/ped, che restituisce solo i campi consentiti.
 */
export function ClientPedView({ clientId }: { clientId: string }) {
    const [items, setItems] = useState<ClientPedItem[] | null>(null);
    const [error, setError] = useState('');
    const [tab, setTab] = useState<Tab>('approve');
    const [vista, setVista] = useState<'calendario' | 'elenco'>('calendario');
    const [aperto, setAperto] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [changesFor, setChangesFor] = useState<string | null>(null);
    const [comment, setComment] = useState('');
    const [message, setMessage] = useState('');

    const load = useCallback(async () => {
        const res = await authFetch(`/api/clients/${clientId}/ped`);
        if (!res.ok) throw new Error('Non riusciamo a caricare i contenuti. Riprova più tardi.');
        const d = await res.json();
        setItems(d.items);
    }, [clientId]);

    useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);

    const counts = useMemo(() => {
        const c: Record<Tab, number> = { approve: 0, working: 0, scheduled: 0, published: 0, all: items?.length || 0 };
        (items || []).forEach((i) => { c[groupOf(i)]++; });
        return c;
    }, [items]);

    // All'apertura, se non c'è nulla da approvare, si parte da "Tutti" invece che da una pagina vuota
    useEffect(() => { if (items && counts.approve === 0 && tab === 'approve') setTab('all'); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

    const visible = useMemo(() => (items || []).filter((i) => tab === 'all' || groupOf(i) === tab), [items, tab]);

    const respond = async (id: string, decision: 'approve' | 'changes') => {
        setBusy(id);
        setMessage('');
        try {
            const res = await authFetch(`/api/clients/${clientId}/ped/${id}`, {
                method: 'POST',
                body: JSON.stringify({ decision, comment: decision === 'changes' ? comment : undefined }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.error || 'Non siamo riusciti a registrare la risposta.');
            setMessage(decision === 'approve' ? 'Approvato, grazie!' : 'Richiesta di modifiche inviata, grazie!');
            setChangesFor(null);
            setComment('');
            await load();
        } catch (e: any) {
            setMessage(e.message);
        } finally {
            setBusy(null);
        }
    };

    const renderCard = (c: ClientPedItem) => (
                <article key={c.id} className={cn('space-y-3 rounded-2xl border border-[#DEDAD0] bg-white p-4', c.anteprima && 'border-dashed', c.awaitingClient && 'border-[#FFD21F] ring-1 ring-[#FFD21F]')}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 className="text-lg font-bold text-foreground">{c.topic}</h2>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatWhen(c.publicationDate)}</span>
                                {c.format && <span>{c.format}</span>}
                                {c.channels.length > 0 && <span>{c.channels.join(', ')}</span>}
                            </p>
                        </div>
                        <Badge variant={c.awaitingClient ? 'default' : 'secondary'}>
                            {c.anteprima ? 'In preparazione' : c.awaitingClient ? 'Da approvare' : c.status === 'Pubblicato' ? 'Pubblicato' : c.status === 'Bozza' ? 'Modifiche in lavorazione' : 'Approvato'}
                        </Badge>
                    </div>

                    {(c.imageUrls.length > 0 || c.videoUrl || c.storyMedia.length > 0) && (
                        <div className="flex gap-2 overflow-x-auto">
                            {c.storyMedia.length > 0
                                ? c.storyMedia.map((m) => m.kind === 'video'
                                    ? <video key={m.url} src={`${m.url}#t=0.1`} controls muted preload="metadata" playsInline className="h-72 rounded-lg bg-black" />
                                    // eslint-disable-next-line @next/next/no-img-element
                                    : <img key={m.url} src={m.url} alt="" className="h-72 rounded-lg object-cover" />)
                                : c.imageUrls.map((u) => (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img key={u} src={u} alt="" className="h-48 rounded-lg object-cover" />
                                ))}
                            {c.videoUrl && <video src={`${c.videoUrl}#t=0.1`} poster={c.coverUrl || undefined} controls preload="metadata" playsInline className="max-h-72 rounded-lg" />}
                        </div>
                    )}

                    {c.anteprima && <p className="text-sm text-[#5A5850]">Il team lo sta preparando: testi e grafiche arrivano qui quando è pronto da approvare.</p>}
                    {c.copy && <p className="whitespace-pre-wrap text-sm text-foreground">{c.copy}</p>}
                    {(c.mentions || c.hashtags) && <p className="text-xs text-muted-foreground">{[c.mentions, c.hashtags].filter(Boolean).join('  ')}</p>}
                    {c.storyLink && <p className="text-xs text-muted-foreground">Link della storia: {c.storyLink}</p>}

                    {c.approval?.status === 'changes' && c.approval.comment && (
                        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                            <MessageSquareWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>Hai chiesto modifiche: «{c.approval.comment}»</span>
                        </p>
                    )}

                    {c.published.length > 0 && (
                        <p className="flex flex-wrap gap-3 text-xs">
                            {c.published.map((p) => p.url
                                ? <a key={p.channel} href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><ExternalLink className="h-3 w-3" />{p.channel}</a>
                                : <span key={p.channel} className="text-muted-foreground">{p.channel}</span>)}
                        </p>
                    )}

                    {c.awaitingClient && (changesFor === c.id ? (
                        <div className="space-y-2">
                            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={3} autoFocus placeholder="Cosa vuoi cambiare?" />
                            <div className="flex gap-2">
                                <Button disabled={busy === c.id || !comment.trim()} onClick={() => respond(c.id, 'changes')}>Invia richiesta</Button>
                                <Button variant="ghost" onClick={() => { setChangesFor(null); setComment(''); }}>Annulla</Button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex gap-2">
                            <Button disabled={busy === c.id} onClick={() => respond(c.id, 'approve')} className="bg-green-600 text-white hover:bg-green-700">
                                {busy === c.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Approva
                            </Button>
                            <Button variant="outline" disabled={busy === c.id} onClick={() => { setChangesFor(c.id); setComment(''); }}>Chiedi modifiche</Button>
                        </div>
                    ))}
                </article>
    );

    if (error) return (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-10 text-center">
            <AlertCircle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{error}</p>
        </div>
    );
    if (!items) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

    return (
        <div className="w-full space-y-6 px-4 py-6 sm:px-6 sm:py-8 xl:px-8">
            <header>
                <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#0F0F0D]">I tuoi contenuti</h1>
                <p className="mt-1 text-sm text-[#5A5850]">Il calendario dei post e dei video che il team prepara per te: approvali, oppure chiedi di modificarli.</p>
            </header>

            <div role="tablist" aria-label="Come vedere i contenuti" className="inline-flex gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]">
                {(['calendario', 'elenco'] as const).map((v) => (
                    <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
                        className={cn('rounded-full px-3.5 py-1 text-[13px] font-semibold capitalize', vista === v ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>{v}</button>
                ))}
            </div>

            {message && vista === 'calendario' && <p role="status" className="rounded-xl border bg-card p-3 text-sm text-foreground">{message}</p>}
            {vista === 'calendario' && <CalendarioContenuti items={items} onApri={setAperto} />}
            {vista === 'calendario' && aperto && (() => {
                const c = items.find((x) => x.id === aperto);
                if (!c) return null;
                return (
                    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[#0F0F0D]/40 p-4 sm:p-10" onClick={() => setAperto(null)}>
                        <div role="dialog" aria-modal="true" aria-label={c.topic} className="relative w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => setAperto(null)} className="absolute right-3 top-3 z-10 rounded-full bg-white px-2.5 py-1 text-[13px] font-semibold text-[#5A5850] shadow hover:text-[#0F0F0D]">Chiudi</button>
                            {renderCard(c)}
                        </div>
                    </div>
                );
            })()}
            {vista === 'elenco' && <>

            {vista === 'elenco' && <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]">
                {TABS.map((t) => (
                    <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                        className={cn('rounded-full px-3 py-1 text-[13px] font-semibold transition-colors',
                            tab === t.key ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>
                        {t.label}
                        <span className={cn('ml-1.5 rounded-full px-1.5 text-[11px]', tab === t.key ? 'bg-white/20' : 'bg-[#F3F1EA]')}>{counts[t.key]}</span>
                    </button>
                ))}
            </div>}

            {message && vista === 'elenco' && <p role="status" className="rounded-xl border bg-card p-3 text-sm text-foreground">{message}</p>}

            {visible.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#DEDAD0] bg-white p-10 text-center">
                    <CheckCircle2 className="h-8 w-8 text-[#1F8A5B]" />
                    <p className="text-[#0F0F0D]">{tab === 'approve' ? 'Non c’è nulla da approvare al momento.' : counts.all === 0 ? 'Il team non ha ancora caricato contenuti da mostrarti.' : 'Nessun contenuto in questa sezione.'}</p>
                    {counts.all === 0 && <p className="max-w-md text-sm text-[#5A5850]">Quando ci saranno post o video da vedere li troverai qui, e ti avviseremo quando serve la tua approvazione.</p>}
                </div>
            )}

            {visible.map((c) => renderCard(c))}
            </>}
        </div>
    );
}

const GIORNI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function toneOf(c: ClientPedItem): { bg: string; fg: string; border: string; label: string } {
    if (c.anteprima) return { bg: '#FFFFFF', fg: '#5A5850', border: '1px dashed #B8B5AC', label: 'In preparazione' };
    if (c.awaitingClient) return { bg: '#FFD21F', fg: '#0F0F0D', border: '1px solid #F5C400', label: 'Da approvare' };
    if (c.status === 'Pubblicato') return { bg: '#E3F3EA', fg: '#1F8A5B', border: '1px solid #E3F3EA', label: 'Pubblicato' };
    if (c.status === 'Bozza') return { bg: '#FBEFEC', fg: '#C4442A', border: '1px solid #FBEFEC', label: 'Modifiche in lavorazione' };
    return { bg: '#0F0F0D', fg: '#FFFFFF', border: '1px solid #0F0F0D', label: 'Approvato' };
}

/** Il mese a griglia (da lunedì), con i contenuti sul giorno di uscita. */
function CalendarioContenuti({ items, onApri }: { items: ClientPedItem[]; onApri: (id: string) => void }) {
    const primoConData = useMemo(() => {
        const oggi = keyOf(new Date()).slice(0, 7);
        const prossimi = items.map((i) => (i.publicationDate || '').slice(0, 7)).filter((m) => m && m >= oggi).sort();
        return prossimi[0] && items.some((i) => (i.publicationDate || '').startsWith(oggi)) ? oggi : prossimi[0] || oggi;
    }, [items]);
    const [mese, setMese] = useState(primoConData);
    const [y, m] = mese.split('-').map(Number);
    const primo = new Date(y, m - 1, 1);
    const start = new Date(primo); start.setDate(1 - ((primo.getDay() + 6) % 7));
    const celle = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    const settimane = celle[35].getMonth() === m - 1 ? 6 : 5;
    const perGiorno = new Map<string, ClientPedItem[]>();
    for (const c of items) { const k = (c.publicationDate || '').slice(0, 10); if (k) perGiorno.set(k, [...(perGiorno.get(k) || []), c]); }
    perGiorno.forEach((l) => l.sort((a, b) => (a.publicationDate || '').localeCompare(b.publicationDate || '')));
    const senzaData = items.filter((c) => !c.publicationDate);
    const nelMese = items.filter((c) => (c.publicationDate || '').startsWith(mese)).length;
    const oggi = keyOf(new Date());
    const sposta = (d: number) => { const n = new Date(y, m - 1 + d, 1); setMese(`${n.getFullYear()}-${pad(n.getMonth() + 1)}`); };
    const label = primo.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div className="flex items-center gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]">
                    <button type="button" onClick={() => sposta(-1)} aria-label="Mese prima" className="h-7 w-7 rounded-full text-sm hover:bg-[#F3F1EA]">‹</button>
                    <span className="min-w-[140px] text-center text-[13px] font-semibold capitalize">{label}</span>
                    <button type="button" onClick={() => sposta(1)} aria-label="Mese dopo" className="h-7 w-7 rounded-full text-sm hover:bg-[#F3F1EA]">›</button>
                </div>
                <span className="text-sm text-[#5A5850]"><b className="text-[#0F0F0D]">{nelMese}</b> {nelMese === 1 ? 'contenuto' : 'contenuti'} nel mese</span>
                <span className="flex-1" />
                <div className="flex flex-wrap gap-3 text-[12px] text-[#5A5850]">
                    {[toneOf({ anteprima: false, awaitingClient: true } as ClientPedItem), toneOf({ anteprima: false, status: 'Approvato' } as ClientPedItem), toneOf({ anteprima: false, status: 'Pubblicato' } as ClientPedItem), toneOf({ anteprima: true } as ClientPedItem)].map((t) => (
                        <span key={t.label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: t.bg, border: t.border }} />{t.label}</span>
                    ))}
                </div>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#DEDAD0] bg-white">
                <div className="grid min-w-[760px] grid-cols-7">
                    {GIORNI.map((g) => <div key={g} className="border-b border-[#ECE9E1] px-3 py-2 text-[12px] font-semibold capitalize text-[#77746B]">{g}</div>)}
                    {celle.slice(0, settimane * 7).map((d, i) => {
                        const k = keyOf(d);
                        const fuori = d.getMonth() !== m - 1;
                        const lista = perGiorno.get(k) || [];
                        return (
                            <div key={k} className={cn('flex min-h-[112px] flex-col gap-1 border-[#ECE9E1] p-1.5', i % 7 !== 6 && 'border-r', i < (settimane - 1) * 7 && 'border-b', fuori && 'bg-[#FAF9F5]')}>
                                <span className={cn('ml-1 mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] tabular-nums', k === oggi ? 'bg-[#0F0F0D] font-semibold text-white' : fuori ? 'text-[#B8B5AC]' : 'text-[#5A5850]')}>{d.getDate()}</span>
                                {lista.map((c) => {
                                    const t = toneOf(c);
                                    const img = c.coverUrl || c.imageUrls[0] || c.storyMedia.find((x) => x.kind === 'image')?.url;
                                    return (
                                        <button key={c.id} type="button" onClick={() => onApri(c.id)} title={`${c.topic} · ${t.label}`}
                                            className="flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[12px] leading-tight hover:opacity-85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0F0F0D]"
                                            style={{ background: t.bg, color: t.fg, border: t.border }}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            {img && <img src={img} alt="" className="h-6 w-6 shrink-0 rounded object-cover" loading="lazy" />}
                                            <span className="min-w-0">
                                                <span className="block truncate font-semibold">{c.topic || 'Contenuto'}</span>
                                                {c.format && <span className="block truncate opacity-75">{c.format}</span>}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            </div>
            {items.length === 0 && <p className="text-sm text-[#5A5850]">Il team non ha ancora messo contenuti nel calendario. Quando ci saranno li vedrai qui, giorno per giorno.</p>}
            {senzaData.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5A5850]">
                    <span>Senza data:</span>
                    {senzaData.map((c) => { const t = toneOf(c); return <button key={c.id} type="button" onClick={() => onApri(c.id)} className="rounded-lg px-2 py-1 text-[12px] font-semibold" style={{ background: t.bg, color: t.fg, border: t.border }}>{c.topic || 'Contenuto'}</button>; })}
                </div>
            )}
        </div>
    );
}
