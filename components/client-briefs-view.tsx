'use client';

import { authFetch } from '@/lib/client-api-auth';
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, Search, Send, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CLIENT_STATUS_LABEL } from '@/lib/brief-status';
import { CLIENT_BRIEF_TEXT_FIELDS, type ClientBriefTextField } from '@/lib/client-brief';
import type { BriefReview, BriefField } from '@/lib/brief-ai';

interface BriefItem { id: string; title: string; status: string; deadline: string | null; createdAt: string | null; request: string }
interface ServiceGroup { id: string; name: string; services: { id: string; name: string }[] }

const STATUS_LABEL: Record<string, string> = CLIENT_STATUS_LABEL;

type Testi = Record<ClientBriefTextField, string>;
const TESTI_VUOTI: Testi = { references: '', contactPerson: '', formatDimensions: '', toneOfVoice: '', stylePreferences: '', keyMessages: '', slogans: '', publishingPlatforms: '', approvalStakeholders: '', deliveryMethods: '' };

/** Le parti facoltative del brief, come nel brief interno del team. */
const SEZIONI: { titolo: string; aiuto: string; campi: { k: ClientBriefTextField; label: string; placeholder: string; righe?: number }[] }[] = [
    {
        titolo: 'Dettagli creativi', aiuto: 'Formati, tono e stile: evitano giri di revisione.',
        campi: [
            { k: 'formatDimensions', label: 'Formati e dimensioni', placeholder: 'Es. post 1080×1080 e storia 1080×1920, volantino A5' },
            { k: 'toneOfVoice', label: 'Tono di voce', placeholder: 'Es. amichevole, tecnico, elegante' },
            { k: 'stylePreferences', label: 'Stile desiderato o da evitare', placeholder: 'Colori, immagini, cose che non vi piacciono', righe: 3 },
            { k: 'references', label: 'Esempi e riferimenti', placeholder: 'Link a lavori che vi piacciono o materiali già pronti', righe: 3 },
        ],
    },
    {
        titolo: 'Messaggi', aiuto: 'Cosa deve arrivare a chi guarda.',
        campi: [
            { k: 'keyMessages', label: 'Messaggi chiave', placeholder: 'Le cose più importanti da comunicare', righe: 3 },
            { k: 'slogans', label: 'Claim o slogan da usare', placeholder: 'Frasi già decise, promozioni, prezzi' },
        ],
    },
    {
        titolo: 'Pubblicazione e consegna', aiuto: 'Dove esce e chi dà l\'ok finale.',
        campi: [
            { k: 'publishingPlatforms', label: 'Dove verrà pubblicato', placeholder: 'Es. Instagram, Facebook, sito, stampa' },
            { k: 'approvalStakeholders', label: 'Chi approva il lavoro', placeholder: 'Nome e ruolo di chi dà l\'ok' },
            { k: 'deliveryMethods', label: 'Come volete ricevere i file', placeholder: 'Es. email, Google Drive, WeTransfer' },
        ],
    },
];

const campo = 'w-full rounded-[10px] border border-[#DEDAD0] bg-[#FAF9F5] px-3 py-2 text-sm text-[#0F0F0D] placeholder:text-[#77746B] focus:border-[#0F0F0D] focus:outline-none';

/** I brief del cliente: richiesta di una nuova lavorazione (dettagliata come il brief del team) e stato di quelle già inviate. */
export function ClientBriefsView({ clientId }: { clientId: string }) {
    const [items, setItems] = useState<BriefItem[] | null>(null);
    const [groups, setGroups] = useState<ServiceGroup[]>([]);
    const [error, setError] = useState('');
    const [title, setTitle] = useState('');
    const [request, setRequest] = useState('');
    const [deadline, setDeadline] = useState('');
    const [budget, setBudget] = useState('');
    const [serviceIds, setServiceIds] = useState<string[]>([]);
    const [testi, setTesti] = useState<Testi>(TESTI_VUOTI);
    const [sending, setSending] = useState(false);
    const [message, setMessage] = useState('');
    // Proposte dell'AI prima dell'invio: il cliente sceglie quali accettare o invia com'è
    const [review, setReview] = useState<BriefReview | null>(null);
    const [accepted, setAccepted] = useState<Record<string, boolean>>({});
    const [reviewing, setReviewing] = useState(false);

    const load = useCallback(async () => {
        const res = await authFetch(`/api/clients/${clientId}/briefs`);
        if (!res.ok) throw new Error('Non riusciamo a caricare le richieste. Riprova più tardi.');
        const d = await res.json();
        setItems(d.items);
        setGroups(Array.isArray(d.services) ? d.services : []);
    }, [clientId]);

    useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);

    const setTesto = (k: ClientBriefTextField, v: string) => setTesti((t) => ({ ...t, [k]: v }));
    const toggleService = (id: string) => setServiceIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    const [openGroup, setOpenGroup] = useState<string | null>(null);
    const [serviceQuery, setServiceQuery] = useState('');
    const serviceName = Object.fromEntries(groups.flatMap((g) => g.services.map((sv) => [sv.id, sv.name])));
    const openGroupData = groups.find((g) => g.id === openGroup) ?? null;
    const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const foundServices = serviceQuery.trim()
        ? groups.flatMap((g) => g.services.map((sv) => ({ ...sv, area: g.name }))).filter((sv) => fold(`${sv.name} ${sv.area}`).includes(fold(serviceQuery.trim())))
        : [];
    const servicePill = (sv: { id: string; name: string; area?: string }, withArea: boolean) => {
        const on = serviceIds.includes(sv.id);
        return (
            <button key={sv.id} type="button" aria-pressed={on} onClick={() => toggleService(sv.id)}
                className={`rounded-full border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F0F0D] ${on ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-[#FAF9F5] text-[#0F0F0D] hover:border-[#77746B]'}`}>
                {on && <Check className="mr-1 inline h-3 w-3" aria-hidden />}{sv.name}{withArea && sv.area ? <span className={on ? 'text-white/60' : 'text-[#77746B]'}> · {sv.area}</span> : null}
            </button>
        );
    };

    const payload = (over: Partial<Record<BriefField, string>> = {}) => {
        const t = { title, request, ...testi, ...over };
        return { ...t, deadline: deadline || undefined, budget: budget || undefined, serviceIds };
    };

    const send = async (over: Partial<Record<BriefField, string>> = {}) => {
        setSending(true);
        setMessage('');
        try {
            const res = await authFetch(`/api/clients/${clientId}/briefs`, { method: 'POST', body: JSON.stringify(payload(over)) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.error || 'Non siamo riusciti a inviare la richiesta.');
            setMessage('Richiesta inviata: il team la prenderà in carico.');
            setTitle(''); setRequest(''); setDeadline(''); setBudget(''); setServiceIds([]); setTesti(TESTI_VUOTI); setOpenGroup(null); setServiceQuery('');
            setReview(null); setAccepted({});
            await load();
        } catch (err: any) {
            setMessage(err.message);
        } finally {
            setSending(false);
        }
    };

    // «Invia richiesta»: prima l'AI rilegge e propone; se non ha niente da proporre (o non risponde) si invia subito
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (review) return;
        setReviewing(true);
        setMessage('');
        let r: BriefReview | null = null;
        try {
            const res = await authFetch(`/api/clients/${clientId}/briefs/review`, {
                method: 'POST',
                body: JSON.stringify({ ...payload(), serviceNames: serviceIds.map((id) => serviceName[id]).filter(Boolean) }),
            });
            if (res.ok) r = await res.json();
        } catch { /* senza proposte si invia com'è */ } finally {
            setReviewing(false);
        }
        if (r && (r.suggestions.length || r.questions.length)) {
            setReview(r);
            setAccepted(Object.fromEntries(r.suggestions.map((sg) => [sg.field, true])));
            return;
        }
        await send();
    };

    const sendWithChoices = () => {
        const over: Partial<Record<BriefField, string>> = {};
        for (const sg of review?.suggestions ?? []) if (accepted[sg.field]) over[sg.field] = sg.value;
        // I testi accettati restano anche nel modulo, nel caso l'invio non vada a buon fine
        if (over.title !== undefined) setTitle(over.title);
        if (over.request !== undefined) setRequest(over.request);
        setTesti((t) => { const n = { ...t }; for (const [k, v] of Object.entries(over)) if (k in n) (n as any)[k] = v; return n; });
        void send(over);
    };
    const currentValue = (f: BriefField) => (f === 'title' ? title : f === 'request' ? request : testi[f as ClientBriefTextField]) || '';

    const compilati = (campi: { k: ClientBriefTextField }[]) => campi.filter((c) => testi[c.k].trim()).length;

    return (
        <div className="flex w-full flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8 xl:px-12">
            <header>
                <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#0F0F0D]">Chiedi una lavorazione</h1>
                <p className="mt-1 text-sm text-[#5A5850]">Servono solo titolo e obiettivo. Più dettagli aggiungi, meno domande ti faremo dopo.</p>
            </header>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <form onSubmit={submit} className="min-w-0 rounded-2xl border border-[#DEDAD0] bg-white">
                    <fieldset className="grid gap-4 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <legend className="sr-only">La richiesta</legend>
                        <div className="space-y-4">
                            <h2 className="text-base font-semibold text-[#0F0F0D]">La richiesta</h2>
                            <div className="space-y-1.5">
                                <Label htmlFor="brief-title">Titolo</Label>
                                <Input id="brief-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Es. Video di presentazione nuova gamma" />
                            </div>
                            <div className="grid gap-4 sm:grid-cols-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="brief-deadline">Entro quando</Label>
                                    <Input id="brief-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="brief-budget">Budget indicativo (€)</Label>
                                    <Input id="brief-budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="Facoltativo" />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="brief-contact">Referente</Label>
                                    <Input id="brief-contact" value={testi.contactPerson} onChange={(e) => setTesto('contactPerson', e.target.value)} maxLength={120} placeholder="Chi la segue" />
                                </div>
                            </div>
                        </div>
                        <div className="flex flex-col space-y-1.5 xl:pt-[2.125rem]">
                            <Label htmlFor="brief-request">Obiettivo</Label>
                            <Textarea id="brief-request" value={request} onChange={(e) => setRequest(e.target.value)} maxLength={4000} rows={5} required className="min-h-[136px] flex-1" placeholder="Cosa volete ottenere e a chi è rivolto" />
                        </div>
                    </fieldset>

                    {groups.length > 0 && (
                        <fieldset className="border-t border-[#ECE9E1] p-5 sm:p-6">
                            <legend className="sr-only">Cosa serve</legend>
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-semibold text-[#0F0F0D]">Cosa serve</h2>
                                    <p className="text-xs text-[#5A5850]">Scegli un'area, poi i servizi. Oppure cercalo.</p>
                                </div>
                                <label className="relative">
                                    <span className="sr-only">Cerca un servizio</span>
                                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77746B]" aria-hidden />
                                    <input value={serviceQuery} onChange={(e) => setServiceQuery(e.target.value)} placeholder="Cerca un servizio"
                                        className="h-9 w-56 rounded-full border border-[#DEDAD0] bg-white pl-9 pr-3 text-[13px] text-[#0F0F0D] placeholder:text-[#77746B] focus:border-[#0F0F0D] focus:outline-none" />
                                </label>
                            </div>

                            {serviceIds.length > 0 && (
                                <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl bg-[#FAF9F5] p-2.5">
                                    <span className="mr-1 text-xs font-semibold text-[#5A5850]">Hai scelto</span>
                                    {serviceIds.map((id) => (
                                        <button key={id} type="button" onClick={() => toggleService(id)} title="Togli"
                                            className="inline-flex items-center gap-1 rounded-full bg-[#0F0F0D] py-1 pl-2.5 pr-2 text-[13px] text-white hover:bg-[#3F3D38]">
                                            {serviceName[id] ?? id}<X className="h-3 w-3" aria-label="togli" />
                                        </button>
                                    ))}
                                </div>
                            )}

                            {serviceQuery.trim() ? (
                                <div className="flex flex-wrap gap-1.5">
                                    {foundServices.length === 0 && <p className="text-sm text-[#5A5850]">Nessun servizio con «{serviceQuery}». Scrivilo pure nell'obiettivo.</p>}
                                    {foundServices.map((sv) => servicePill(sv, true))}
                                </div>
                            ) : (
                                <>
                                    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Aree di servizi">
                                        {groups.map((g) => {
                                            const n = g.services.filter((sv) => serviceIds.includes(sv.id)).length;
                                            const open = openGroup === g.id;
                                            return (
                                                <button key={g.id} type="button" role="tab" aria-selected={open} onClick={() => setOpenGroup(open ? null : g.id)}
                                                    className={`inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F0F0D] ${open ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white text-[#0F0F0D] hover:border-[#77746B]'}`}>
                                                    {g.name}
                                                    {n > 0 && <span className="rounded-full bg-[#F5C518] px-1.5 text-[11px] text-[#0F0F0D]">{n}</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {openGroupData && (
                                        <div className="mt-3 flex flex-wrap gap-1.5 rounded-xl border border-[#ECE9E1] p-3" role="tabpanel">
                                            {openGroupData.services.map((sv) => servicePill(sv, false))}
                                        </div>
                                    )}
                                </>
                            )}
                        </fieldset>
                    )}

                    <div className="grid border-t border-[#ECE9E1] lg:grid-cols-3 lg:divide-x lg:divide-[#ECE9E1]">
                        {SEZIONI.map((sez) => {
                            const n = compilati(sez.campi);
                            return (
                                <fieldset key={sez.titolo} className="min-w-0 space-y-4 border-b border-[#ECE9E1] p-5 last:border-b-0 sm:p-6 lg:border-b-0">
                                    <legend className="sr-only">{sez.titolo}</legend>
                                    <div>
                                        <h2 className="text-base font-semibold text-[#0F0F0D]">{sez.titolo} <span className="text-xs font-normal text-[#77746B]">facoltativo</span></h2>
                                        <p className="text-xs text-[#5A5850]">{sez.aiuto}{n ? ` · ${n} compilat${n === 1 ? 'o' : 'i'}` : ''}</p>
                                    </div>
                                    {sez.campi.map((c) => (
                                        <div key={c.k} className="space-y-1.5">
                                            <Label htmlFor={`brief-${c.k}`}>{c.label}</Label>
                                            {c.righe
                                                ? <textarea id={`brief-${c.k}`} className={campo} rows={c.righe} maxLength={CLIENT_BRIEF_TEXT_FIELDS[c.k]} value={testi[c.k]} onChange={(e) => setTesto(c.k, e.target.value)} placeholder={c.placeholder} />
                                                : <input id={`brief-${c.k}`} className={campo} maxLength={CLIENT_BRIEF_TEXT_FIELDS[c.k]} value={testi[c.k]} onChange={(e) => setTesto(c.k, e.target.value)} placeholder={c.placeholder} />}
                                        </div>
                                    ))}
                                </fieldset>
                            );
                        })}
                    </div>

                    {review && (
                        <section aria-labelledby="brief-ai-titolo" className="border-t border-[#ECE9E1] bg-[#FAF9F5] px-5 py-5 sm:px-6">
                            <h2 id="brief-ai-titolo" className="flex items-center gap-2 text-[15px] font-semibold text-[#0F0F0D]"><Sparkles className="h-4 w-4" aria-hidden /> Prima di inviare: qualche suggerimento</h2>
                            <p className="mt-1 text-[13px] text-[#5A5850]">{review.summary || 'Abbiamo riletto la richiesta. Scegli cosa tenere, oppure inviala com\'è.'}</p>
                            {review.suggestions.length > 0 && (
                                <ul className="mt-4 flex flex-col gap-3">
                                    {review.suggestions.map((sg) => (
                                        <li key={sg.field} className="rounded-xl border border-[#DEDAD0] bg-white p-4">
                                            <label className="flex cursor-pointer items-start gap-3">
                                                <input type="checkbox" className="mt-1 h-4 w-4 accent-[#0F0F0D]" checked={!!accepted[sg.field]} onChange={(e) => setAccepted((a) => ({ ...a, [sg.field]: e.target.checked }))} />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-[13px] font-semibold text-[#0F0F0D]">{sg.label}{sg.why && <span className="font-normal text-[#5A5850]"> · {sg.why}</span>}</span>
                                                    {currentValue(sg.field).trim() && <span className="mt-1 block whitespace-pre-line text-[13px] text-[#77746B] line-through decoration-[#C9C5BA]">{currentValue(sg.field)}</span>}
                                                    <span className="mt-1 block whitespace-pre-line text-sm text-[#0F0F0D]">{sg.value}</span>
                                                </span>
                                            </label>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {review.questions.length > 0 && (
                                <div className="mt-4">
                                    <p className="text-[13px] font-semibold text-[#0F0F0D]">Ci aiuterebbe sapere anche</p>
                                    <ul className="mt-1 list-disc pl-5 text-[13px] text-[#5A5850]">{review.questions.map((q) => <li key={q}>{q}</li>)}</ul>
                                    <p className="mt-1 text-xs text-[#77746B]">Puoi aggiungerlo nei campi sopra prima di inviare, oppure ve lo chiederemo noi.</p>
                                </div>
                            )}
                        </section>
                    )}

                    <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-[#ECE9E1] bg-white/95 px-5 py-4 backdrop-blur sm:px-6">
                        {review ? (
                            <>
                                {review.suggestions.length > 0 && (
                                    <Button type="button" onClick={sendWithChoices} disabled={sending}>
                                        {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                        {Object.values(accepted).some(Boolean) ? 'Invia con i suggerimenti scelti' : 'Invia'}
                                    </Button>
                                )}
                                <Button type="button" variant="outline" onClick={() => void send()} disabled={sending}>Invia com&apos;è</Button>
                                <button type="button" className="text-sm text-[#5A5850] underline-offset-2 hover:underline" onClick={() => { setReview(null); setAccepted({}); }} disabled={sending}>Torna a modificare</button>
                            </>
                        ) : (
                            <Button type="submit" disabled={sending || reviewing || !title.trim() || !request.trim()}>
                                {sending || reviewing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}{reviewing ? 'Rileggo la richiesta…' : 'Invia richiesta'}
                            </Button>
                        )}
                        {message
                            ? <p role="status" className="text-sm text-[#5A5850]">{message}</p>
                            : !review && (!title.trim() || !request.trim()) && <p className="text-xs text-[#77746B]">Compila titolo e obiettivo per inviare</p>}
                    </div>
                </form>

                <aside className="min-w-0 space-y-3 lg:sticky lg:top-6">
                    <h2 className="text-base font-semibold text-[#0F0F0D]">Le tue richieste{items?.length ? <span className="ml-1.5 text-xs font-normal text-[#77746B]">{items.length}</span> : null}</h2>
                    {error && <p className="flex items-center gap-2 text-sm text-[#5A5850]"><AlertCircle className="h-4 w-4" />{error}</p>}
                    {!items && !error && <Loader2 className="h-5 w-5 animate-spin text-[#77746B]" />}
                    {items && items.length === 0 && <p className="rounded-2xl border border-dashed border-[#DEDAD0] p-4 text-sm text-[#5A5850]">Non hai ancora inviato richieste. Quelle che invii compaiono qui con il loro stato.</p>}
                    <div className="space-y-2 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto">
                        {items?.map((b) => (
                            <article key={b.id} className="rounded-2xl border border-[#DEDAD0] bg-white p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="min-w-0 text-sm font-semibold text-[#0F0F0D]">{b.title}</h3>
                                    <Badge variant={b.status === 'Consegnato' ? 'default' : 'secondary'} className="shrink-0">{STATUS_LABEL[b.status] || b.status}</Badge>
                                </div>
                                <p className="mt-1 text-xs text-[#77746B]">
                                    {b.createdAt ? `Inviata il ${new Date(b.createdAt).toLocaleDateString('it-IT')}` : ''}
                                    {b.deadline ? ` · entro il ${new Date(b.deadline).toLocaleDateString('it-IT')}` : ''}
                                </p>
                                {b.request && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-[#5A5850]">{b.request}</p>}
                            </article>
                        ))}
                    </div>
                </aside>
            </div>
        </div>
    );
}
