'use client';

import { authFetch } from '@/lib/client-api-auth';
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CLIENT_STATUS_LABEL } from '@/lib/brief-status';
import { CLIENT_BRIEF_TEXT_FIELDS, type ClientBriefTextField } from '@/lib/client-brief';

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

const campo = 'w-full rounded-[10px] border border-[#DCD8CE] bg-[#FAF9F5] px-3 py-2 text-sm text-[#141518] placeholder:text-[#7E818A] focus:border-[#141518] focus:outline-none';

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

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSending(true);
        setMessage('');
        try {
            const res = await authFetch(`/api/clients/${clientId}/briefs`, {
                method: 'POST',
                body: JSON.stringify({ title, request, deadline: deadline || undefined, budget: budget || undefined, serviceIds, ...testi }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.error || 'Non siamo riusciti a inviare la richiesta.');
            setMessage('Richiesta inviata: il team la prenderà in carico.');
            setTitle(''); setRequest(''); setDeadline(''); setBudget(''); setServiceIds([]); setTesti(TESTI_VUOTI);
            await load();
        } catch (err: any) {
            setMessage(err.message);
        } finally {
            setSending(false);
        }
    };

    const compilati = (campi: { k: ClientBriefTextField }[]) => campi.filter((c) => testi[c.k].trim()).length;

    return (
        <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8 xl:px-12">
            <header>
                <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#141518]">Chiedi una lavorazione</h1>
                <p className="mt-1 text-sm text-[#5F626B]">Servono solo titolo e obiettivo. Più dettagli aggiungi, meno domande ti faremo dopo.</p>
            </header>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <form onSubmit={submit} className="min-w-0 rounded-2xl border border-[#DCD8CE] bg-white">
                    <fieldset className="grid gap-4 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                        <legend className="sr-only">La richiesta</legend>
                        <div className="space-y-4">
                            <h2 className="text-base font-semibold text-[#141518]">La richiesta</h2>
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
                            <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
                                <h2 className="text-base font-semibold text-[#141518]">Cosa serve</h2>
                                <p className="text-xs text-[#5F626B]">Scegli uno o più servizi{serviceIds.length ? ` · ${serviceIds.length} scelt${serviceIds.length === 1 ? 'o' : 'i'}` : ''}</p>
                            </div>
                            <div className="gap-x-6 md:columns-2 2xl:columns-3">
                                {groups.map((g) => (
                                    <div key={g.id} className="mb-5 min-w-0 break-inside-avoid space-y-2">
                                        <p className="text-xs font-semibold text-[#5F626B]">{g.name}</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {g.services.map((sv) => {
                                                const on = serviceIds.includes(sv.id);
                                                return (
                                                    <button key={sv.id} type="button" aria-pressed={on} onClick={() => toggleService(sv.id)}
                                                        className={`rounded-full border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141518] ${on ? 'border-[#141518] bg-[#141518] text-white' : 'border-[#DCD8CE] bg-[#FAF9F5] text-[#141518] hover:border-[#7E818A]'}`}>
                                                        {on && <Check className="mr-1 inline h-3 w-3" aria-hidden />}{sv.name}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </fieldset>
                    )}

                    <div className="grid border-t border-[#ECE9E1] lg:grid-cols-3 lg:divide-x lg:divide-[#ECE9E1]">
                        {SEZIONI.map((sez) => {
                            const n = compilati(sez.campi);
                            return (
                                <fieldset key={sez.titolo} className="min-w-0 space-y-4 border-b border-[#ECE9E1] p-5 last:border-b-0 sm:p-6 lg:border-b-0">
                                    <legend className="sr-only">{sez.titolo}</legend>
                                    <div>
                                        <h2 className="text-base font-semibold text-[#141518]">{sez.titolo} <span className="text-xs font-normal text-[#7E818A]">facoltativo</span></h2>
                                        <p className="text-xs text-[#5F626B]">{sez.aiuto}{n ? ` · ${n} compilat${n === 1 ? 'o' : 'i'}` : ''}</p>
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

                    <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-[#ECE9E1] bg-white/95 px-5 py-4 backdrop-blur sm:px-6">
                        <Button type="submit" disabled={sending || !title.trim() || !request.trim()}>
                            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Invia richiesta
                        </Button>
                        {message
                            ? <p role="status" className="text-sm text-[#5F626B]">{message}</p>
                            : (!title.trim() || !request.trim()) && <p className="text-xs text-[#7E818A]">Compila titolo e obiettivo per inviare</p>}
                    </div>
                </form>

                <aside className="min-w-0 space-y-3 lg:sticky lg:top-6">
                    <h2 className="text-base font-semibold text-[#141518]">Le tue richieste{items?.length ? <span className="ml-1.5 text-xs font-normal text-[#7E818A]">{items.length}</span> : null}</h2>
                    {error && <p className="flex items-center gap-2 text-sm text-[#5F626B]"><AlertCircle className="h-4 w-4" />{error}</p>}
                    {!items && !error && <Loader2 className="h-5 w-5 animate-spin text-[#7E818A]" />}
                    {items && items.length === 0 && <p className="rounded-2xl border border-dashed border-[#DCD8CE] p-4 text-sm text-[#5F626B]">Non hai ancora inviato richieste. Quelle che invii compaiono qui con il loro stato.</p>}
                    <div className="space-y-2 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto">
                        {items?.map((b) => (
                            <article key={b.id} className="rounded-2xl border border-[#DCD8CE] bg-white p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="min-w-0 text-sm font-semibold text-[#141518]">{b.title}</h3>
                                    <Badge variant={b.status === 'Consegnato' ? 'default' : 'secondary'} className="shrink-0">{STATUS_LABEL[b.status] || b.status}</Badge>
                                </div>
                                <p className="mt-1 text-xs text-[#7E818A]">
                                    {b.createdAt ? `Inviata il ${new Date(b.createdAt).toLocaleDateString('it-IT')}` : ''}
                                    {b.deadline ? ` · entro il ${new Date(b.deadline).toLocaleDateString('it-IT')}` : ''}
                                </p>
                                {b.request && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-[#5F626B]">{b.request}</p>}
                            </article>
                        ))}
                    </div>
                </aside>
            </div>
        </div>
    );
}
