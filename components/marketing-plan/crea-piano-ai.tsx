'use client';

import React from 'react';
import { ExternalLink, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperSection, paperBtn, paperTable } from '@/components/paper';
import { cn } from '@/lib/utils';
import type { BusinessKind, Research, ResearchEvent, ResearchProduct } from '@/lib/marketing-plan/create';
import { euro } from './ui';

/*
 * «Crea il piano con l'AI» (lib/marketing-plan/create.ts): 1) dati del cliente → ricerca sul web con fonti, budget
 * proposto e domande; 2) lo staff corregge prodotti, eventi e budget e scrive le risposte → il piano si crea e si salva
 * (mai sopra un piano che c'è già).
 */

const input = 'rounded-[10px] border border-[#DEDAD0] bg-white px-3 py-2 text-[13px] font-normal focus:border-[#0F0F0D] focus:outline-none';
const label = 'flex flex-col gap-1.5 text-[13px] font-semibold';

export function CreaPianoAI({ clientId, onCreated, onClose }: { clientId: string; onCreated: (year: number) => void; onClose?: () => void }) {
    const [form, setForm] = React.useState({ year: new Date().getFullYear() + 1, kind: 'concessionaria' as BusinessKind, clientName: '', city: '', site: '', include: '', exclude: '', budget: '', notes: '' });
    const [loading, setLoading] = React.useState<null | 'research' | 'build'>(null);
    const [research, setResearch] = React.useState<Research | null>(null);
    const [products, setProducts] = React.useState<ResearchProduct[]>([]);
    const [events, setEvents] = React.useState<(ResearchEvent & { on: boolean })[]>([]);
    const [budget, setBudget] = React.useState('');
    const [answers, setAnswers] = React.useState('');
    const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));
    const payload = () => ({ ...form, budget: Number(form.budget.replace(/\D/g, '')) || null });

    const doResearch = async () => {
        setLoading('research');
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step: 'research', input: payload() }) });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
            const r: Research = body.research;
            setResearch(r);
            setProducts(r.products);
            setEvents(r.events.map((e) => ({ ...e, on: true })));
            setBudget(String(r.budget.amount || ''));
        } catch (e: any) { toast.error(e.message || 'Ricerca non riuscita'); } finally { setLoading(null); }
    };

    const doBuild = async () => {
        if (!research) return;
        setLoading('build');
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan/create`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ step: 'build', input: payload(), research, confirm: { budget: Number(budget.replace(/\D/g, '')), products: products.filter((p) => p.name.trim()), events: events.filter((e) => e.on), answers } }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
            toast.success(`Piano ${body.year} creato: ${body.items} modelli e voci, ${body.activities} attività`);
            onCreated(body.year);
        } catch (e: any) { toast.error(e.message || 'Piano non creato'); } finally { setLoading(null); }
    };

    const revenue = research?.companies.reduce((s, c) => s + (c.revenue ?? 0), 0) ?? 0;
    const groups = Array.from(new Set(products.map((p) => p.group)));

    return (
        <PaperSection title="Crea il piano con l'AI" description="Cerca sul web i dati del cliente con le fonti, propone il budget e ti fa le domande in una volta. Poi crea il piano con buyer persona, mesi, PUSH, canali ed eventi."
            actions={onClose && <button type="button" className={paperBtn.icon} aria-label="Chiudi" onClick={onClose}><X className="h-4 w-4" /></button>}>
            <div className="flex flex-col gap-5">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <label className={label}>Anno<input type="number" className={input} value={form.year} onChange={(e) => set('year', Number(e.target.value))} disabled={!!research} /></label>
                    <label className={label}>Attività
                        <select className={input} value={form.kind} onChange={(e) => set('kind', e.target.value)} disabled={!!research}>
                            <option value="concessionaria">Concessionaria</option>
                            <option value="altro">Altra attività</option>
                        </select>
                    </label>
                    <label className={label}>Città<input className={input} value={form.city} onChange={(e) => set('city', e.target.value)} placeholder="Es. Bergamo" disabled={!!research} /></label>
                    <label className={label}>Sito<input className={input} value={form.site} onChange={(e) => set('site', e.target.value)} placeholder="Se vuoto, quello della scheda" disabled={!!research} /></label>
                    <label className={label}>Nome del cliente<input className={input} value={form.clientName} onChange={(e) => set('clientName', e.target.value)} placeholder="Se vuoto, quello della scheda" disabled={!!research} /></label>
                    <label className={label}>Budget annuo<input className={input} inputMode="numeric" value={form.budget} onChange={(e) => set('budget', e.target.value)} placeholder="Vuoto: lo propone l'AI" disabled={!!research} /></label>
                    <label className={cn(label, 'sm:col-span-2')}>Marchi o prodotti da includere<input className={input} value={form.include} onChange={(e) => set('include', e.target.value)} placeholder="Vuoto: li ricava dal sito" disabled={!!research} /></label>
                    <label className={cn(label, 'sm:col-span-2')}>Da escludere<input className={input} value={form.exclude} onChange={(e) => set('exclude', e.target.value)} placeholder="Vuoto: niente" disabled={!!research} /></label>
                    <label className={cn(label, 'sm:col-span-2')}>Note<input className={input} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Facoltativo: cosa deve sapere l'AI" disabled={!!research} /></label>
                </div>
                {!research && (
                    <div className="flex flex-wrap items-center gap-3">
                        <button type="button" className={paperBtn.primary} onClick={doResearch} disabled={!!loading}>
                            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{loading ? 'Sto cercando sul web… (fino a 3 minuti)' : 'Cerca e preparami le domande'}
                        </button>
                        <span className="text-[12px] text-[#77746B]">Non salva niente: prima vedi i dati e rispondi alle domande.</span>
                    </div>
                )}

                {research && (
                    <div className="flex flex-col gap-5 border-t border-[#ECE9E1] pt-5">
                        <div className="grid gap-4 lg:grid-cols-2">
                            <div className="flex flex-col gap-2 text-sm">
                                <h3 className="font-semibold">Cosa ho trovato</h3>
                                <p><span className="text-[#77746B]">Ragione sociale:</span> {research.legalName}</p>
                                {research.companies.map((c) => (
                                    <p key={c.name}>
                                        <span className="text-[#77746B]">Fatturato {c.name}{c.revenueYear ? ` (${c.revenueYear})` : ''}:</span> {c.revenue ? euro(c.revenue) : 'da confermare'}
                                        {c.source && <a href={c.source} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-[12px] text-[#5A5850] underline">fonte<ExternalLink className="h-3 w-3" /></a>}
                                    </p>
                                ))}
                                {research.sites.length > 0 && <p><span className="text-[#77746B]">Sedi:</span> {research.sites.join(' · ')}</p>}
                                {research.promotions.length > 0 && <p><span className="text-[#77746B]">Promozioni:</span> {research.promotions.join(' · ')}</p>}
                            </div>
                            <div className="flex flex-col gap-2 rounded-[12px] bg-[#FFF6D1] px-4 py-3 text-sm">
                                <label className={label}>Budget annuo
                                    <input className={cn(input, 'max-w-[220px] text-base font-semibold')} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
                                </label>
                                {revenue > 0 && Number(budget) > 0 && <p className="text-[13px]">È lo <strong>{(Number(budget) / revenue * 100).toLocaleString('it-IT', { maximumFractionDigits: 2 })}%</strong> del fatturato.</p>}
                                {research.budget.reason && <p className="text-[13px] text-[#5A5850]">{research.budget.reason}</p>}
                            </div>
                        </div>

                        {research.questions.length > 0 && (
                            <div className="flex flex-col gap-2">
                                <h3 className="text-sm font-semibold">Domande per il cliente</h3>
                                <ol className="list-decimal pl-5 text-[13px] leading-relaxed">{research.questions.map((q) => <li key={q}>{q}</li>)}</ol>
                                <label className={label}>Risposte
                                    <textarea className={input} rows={4} value={answers} onChange={(e) => setAnswers(e.target.value)} placeholder="Scrivi qui le risposte (anche solo quelle che sai): l'AI ne tiene conto per persone, quote e calendario." />
                                </label>
                            </div>
                        )}

                        <div className="flex flex-col gap-2">
                            <h3 className="text-sm font-semibold">Prodotti nel piano ({products.length})</h3>
                            <div className="overflow-x-auto rounded-[12px] border border-[#ECE9E1]">
                                <table className={cn(paperTable.table, 'min-w-[720px]')}>
                                    <thead><tr><th className={paperTable.th}>Gruppo</th><th className={paperTable.th}>Nome</th><th className={paperTable.th}>Novità o lancio</th><th className={cn(paperTable.th, 'w-10')}><span className="sr-only">Togli</span></th></tr></thead>
                                    <tbody>
                                        {products.map((p, i) => (
                                            <tr key={i} className={paperTable.tr}>
                                                <td className="px-3 py-1.5"><input className={cn(input, 'w-full')} list="crea-piano-gruppi" value={p.group} onChange={(e) => setProducts((ps) => ps.map((x, j) => (j === i ? { ...x, group: e.target.value } : x)))} /></td>
                                                <td className="px-3 py-1.5"><input className={cn(input, 'w-full')} value={p.name} onChange={(e) => setProducts((ps) => ps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                                                <td className="px-3 py-1.5"><input className={cn(input, 'w-full')} value={p.launch ?? ''} onChange={(e) => setProducts((ps) => ps.map((x, j) => (j === i ? { ...x, launch: e.target.value || null } : x)))} /></td>
                                                <td className="px-3 py-1.5"><button type="button" className={paperBtn.icon} aria-label={`Togli ${p.name}`} onClick={() => setProducts((ps) => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <datalist id="crea-piano-gruppi">{groups.map((g) => <option key={g} value={g} />)}</datalist>
                            </div>
                            <div><button type="button" className={paperBtn.secondary} onClick={() => setProducts((ps) => [...ps, { name: '', group: groups[0] ?? 'Prodotti', launch: null }])}><Plus className="h-4 w-4" />Aggiungi un prodotto</button></div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <h3 className="text-sm font-semibold">Eventi della zona ({events.filter((e) => e.on).length} di {events.length})</h3>
                            {events.length === 0 ? <p className="text-[13px] text-[#77746B]">Nessun evento trovato: il budget eventi resta a 0 e si aggiunge dopo dalla pagina Eventi.</p> : (
                                <ul className="flex flex-col divide-y divide-[#ECE9E1] rounded-[12px] border border-[#ECE9E1]">
                                    {events.map((e, i) => (
                                        <li key={e.name + i} className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
                                            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0F0F0D]" checked={e.on} aria-label={e.name} onChange={() => setEvents((es) => es.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} />
                                            <span className="min-w-0 flex-1">
                                                <span className="font-semibold">{e.name}</span>{e.place ? `, ${e.place}` : ''}
                                                <span className="block text-[#77746B]">{e.from ? new Date(e.from).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : 'data da confermare'}{e.from && e.dateStatus ? ` (${e.dateStatus})` : ''} · presenze: {e.attendance}</span>
                                            </span>
                                            {e.source && <a href={e.source} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-[#5A5850] underline">fonte<ExternalLink className="h-3 w-3" /></a>}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        {research.sources.length > 0 && (
                            <details className="text-[13px]">
                                <summary className="cursor-pointer font-semibold">Fonti ({research.sources.length})</summary>
                                <ul className="mt-2 flex flex-col gap-1 pl-4">{research.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a></li>)}</ul>
                            </details>
                        )}

                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" className={paperBtn.primary} onClick={doBuild} disabled={!!loading || products.length === 0}>
                                {loading === 'build' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{loading === 'build' ? 'Sto creando il piano… (fino a 3 minuti)' : `Crea il piano ${form.year}`}
                            </button>
                            <button type="button" className={paperBtn.secondary} onClick={() => setResearch(null)} disabled={!!loading}>Rifai la ricerca</button>
                            <span className="text-[12px] text-[#77746B]">Il piano si salva subito; poi lo correggi come gli altri, dai Parametri o riga per riga.</span>
                        </div>
                    </div>
                )}
            </div>
        </PaperSection>
    );
}
