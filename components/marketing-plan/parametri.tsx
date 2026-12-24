'use client';

import React from 'react';
import { AlertTriangle, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperSection, paperBtn, paperTable } from '@/components/paper';
import { cn } from '@/lib/utils';
import { computePlan, serviceShare } from '@/lib/marketing-plan/engine';
import { CHANNELS, type MarketingPlan } from '@/lib/marketing-plan/types';
import { ModelPhoto, NumberCell, PctCell, TextCell, euro, pct } from './ui';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Check, ChevronDown } from 'lucide-react';
import type { ChannelGroup } from '@/lib/marketing-plan/types';
import { ProponiAI } from './proponi-ai';
import { uploadFilesAndGetAttachments } from '@/lib/actions';
import { useLayoutData } from '@/app/(app)/layout-context';

/*
 * I parametri del piano (le «celle gialle» del foglio Excel): si cambiano qui, il budget di ogni attività si ricalcola
 * subito sotto i tuoi occhi e si salva tutto insieme con «Salva». Solo staff.
 */

const th = paperTable.th;
const thr = cn(paperTable.th, 'text-right');
const td = 'px-5 py-2 align-middle';
const tdr = 'px-5 py-2 text-right [font-variant-numeric:tabular-nums] align-middle';
const near1 = (x: number) => Math.abs(x - 1) < 0.0001;

function Warn({ children }: { children: React.ReactNode }) {
    return <p className="mt-2 flex items-center gap-2 px-5 pb-3 text-[13px] text-[#8A6A00]"><AlertTriangle className="h-4 w-4 shrink-0" />{children}</p>;
}

export function ParametriPiano({ clientId, plan, version, onSaved }: { clientId: string; plan: MarketingPlan; version: string | null; onSaved: (p: MarketingPlan, version: string) => void }) {
    const [draft, setDraft] = React.useState<MarketingPlan>(plan);
    const [saving, setSaving] = React.useState(false);
    const [uploading, setUploading] = React.useState<string | null>(null);
    const { currentUser } = useLayoutData();
    const uploadPhoto = async (idx: number, file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) { toast.error('Serve un\'immagine (PNG, JPG, WEBP)'); return; }
        if (file.size > 3 * 1024 * 1024) { toast.error('La foto deve pesare meno di 3 MB'); return; }
        const it = draft.items[idx];
        setUploading(it.id);
        try {
            const [att] = await uploadFilesAndGetAttachments([file], `clients/${clientId}/marketing-plan`, currentUser?.id ?? 'staff');
            edit((p) => { p.items[idx].image = att.url; });
            toast.success(`Foto di ${it.label} pronta: ricordati di salvare`);
        } catch (e: any) { toast.error(e.message || 'Caricamento non riuscito'); } finally { setUploading(null); }
    };
    React.useEffect(() => { setDraft(plan); }, [plan]);
    const comp = React.useMemo(() => computePlan(draft), [draft]);
    const before = React.useMemo(() => computePlan(plan), [plan]);
    const dirty = React.useMemo(() => JSON.stringify(draft) !== JSON.stringify(plan), [draft, plan]);
    const edit = (fn: (p: MarketingPlan) => void) => setDraft((d) => { const n = structuredClone(d); fn(n); return n; });

    // Avvisa se si chiude la pagina con modifiche non salvate
    React.useEffect(() => {
        if (!dirty) return;
        const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', h);
        return () => window.removeEventListener('beforeunload', h);
    }, [dirty]);

    const save = async () => {
        setSaving(true);
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: draft, baseVersion: version }) });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
            onSaved(draft, body.version);
            toast.success('Piano salvato: i budget sono ricalcolati');
        } catch (e: any) { toast.error(e.message || 'Salvataggio non riuscito'); } finally { setSaving(false); }
    };

    const vociSum = draft.voci.reduce((s, v) => s + v.online + v.offline, 0);
    const weights = draft.periods.filter((p) => p.kind === 'month').reduce((s, p) => s + (p.weight ?? 0), 0);
    const delta = comp.total - before.total;

    if (plan.fixedBudgets) {
        return (
            <PaperSection title="Parametri" description={plan.importedFrom ? `Piano caricato dal foglio «${plan.importedFrom}»` : 'Piano caricato da un foglio Excel'}>
                <p className="max-w-3xl text-sm leading-relaxed text-[#5A5850]">
                    Questo piano ha i budget del foglio Excel riga per riga, con le sue formule: qui non si ricalcola. Per cambiare un budget scrivi il
                    preventivo sulla riga in «Attività e risultati» (le altre righe dello stesso modello si ridividono il resto), oppure cambia il foglio e
                    ricaricalo.
                </p>
            </PaperSection>
        );
    }

    return (
        <div className="flex flex-col gap-5 pb-20">
            <ProponiAI clientId={clientId} plan={draft} onApply={setDraft} />

            <p className="text-[13px] text-[#5A5850]">Cambi i numeri qui e il budget di ogni attività si ricalcola. Le percentuali si scrivono intere: 15 vuol dire 15%.</p>

            <PaperSection title="1. Quanto spendere" description="Il budget di ogni azienda è una quota del fatturato, arrotondata alle migliaia" flush>
                <table className={paperTable.table}>
                    <thead><tr><th className={th}>Azienda</th><th className={thr}>Fatturato</th><th className={thr}>% sul fatturato</th><th className={thr}>Budget</th><th className={thr}>Media al mese</th></tr></thead>
                    <tbody>
                        {draft.companies.map((c, i) => (
                            <tr key={c.id} className={paperTable.tr}>
                                <td className="px-3 py-2"><TextCell label={`Nome dell'azienda ${i + 1}`} value={c.name} className="font-semibold" onCommit={(v) => edit((p) => { p.companies[i].name = v || p.companies[i].name; })} /></td>
                                <td className="w-[170px] px-3 py-2"><NumberCell label={`Fatturato ${c.name}`} value={c.revenue} onCommit={(v) => edit((p) => { p.companies[i].revenue = v ?? 0; })} /></td>
                                <td className="w-[130px] px-3 py-2"><PctCell label={`% sul fatturato ${c.name}`} value={c.pct} onChange={(v) => edit((p) => { p.companies[i].pct = v ?? 0; })} /></td>
                                <td className={cn(tdr, 'font-semibold')}>{euro(comp.companyBudget[c.id])}</td>
                                <td className={tdr}>{euro(comp.companyBudget[c.id] / 12)}</td>
                            </tr>
                        ))}
                        <tr className={cn(paperTable.tr, 'bg-[#FAF9F5]')}>
                            <td className={cn(td, 'font-semibold')}>Totale</td><td /><td />
                            <td className={cn(tdr, 'font-semibold')}>{euro(comp.total)}{delta !== 0 && <span className={cn('ml-2 text-[12px]', delta > 0 ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>{delta > 0 ? '+' : ''}{euro(delta)}</span>}</td>
                            <td className={tdr}>{euro(comp.total / 12)}</td>
                        </tr>
                    </tbody>
                </table>
            </PaperSection>

            <PaperSection title="2. Come dividerlo" description="Prima la quota degli eventi sul totale, poi il resto tra le voci, online e offline" flush>
                <table className={paperTable.table}>
                    <thead><tr><th className={th}>Voce</th><th className={thr}>Quota online</th><th className={thr}>Quota offline</th><th className={thr}>Online</th><th className={thr}>Offline</th><th className={thr}>Totale</th></tr></thead>
                    <tbody>
                        {draft.voci.map((v, i) => (
                            <tr key={v.id} className={paperTable.tr}>
                                <td className={cn(td, 'font-semibold')}>{v.label}</td>
                                <td className="w-[130px] px-3 py-2"><PctCell label={`Quota online ${v.label}`} value={v.online} onChange={(x) => edit((p) => { p.voci[i].online = x ?? 0; })} /></td>
                                <td className="w-[130px] px-3 py-2"><PctCell label={`Quota offline ${v.label}`} value={v.offline} onChange={(x) => edit((p) => { p.voci[i].offline = x ?? 0; })} /></td>
                                <td className={tdr}>{euro(comp.voci[v.id].online)}</td>
                                <td className={tdr}>{euro(comp.voci[v.id].offline)}</td>
                                <td className={cn(tdr, 'font-semibold')}>{euro(comp.voci[v.id].total)}</td>
                            </tr>
                        ))}
                        <tr className={paperTable.tr}>
                            <td className={cn(td, 'font-semibold')}>Eventi sul territorio <span className="font-normal text-[#77746B]">(quota del totale, tutta offline)</span></td>
                            <td />
                            <td className="w-[130px] px-3 py-2"><PctCell label="Quota eventi sul totale" value={draft.eventsShare} onChange={(x) => edit((p) => { p.eventsShare = x ?? 0; })} /></td>
                            <td className={tdr}>—</td>
                            <td className={tdr}>{euro(comp.eventsTotal)}</td>
                            <td className={cn(tdr, 'font-semibold')}>{euro(comp.eventsTotal)}</td>
                        </tr>
                    </tbody>
                </table>
                {!near1(vociSum) && <Warn>Le quote delle voci fanno {pct(vociSum, 2)}: devono fare 100%, altrimenti una parte del budget resta fuori.</Warn>}
            </PaperSection>

            <PaperSection title="3. Per modello" description="Quanta parte della sua voce (Auto nuove, Usato, Service) va a ogni modello. Parti dalla quota del foglio; se ne scrivi una tua, gli altri modelli della voce si riproporzionano da soli per tornare al 100%" flush>
                <div className="overflow-x-auto">
                    <table className={cn(paperTable.table, 'min-w-[900px]')}>
                        <thead><tr><th className={th}>Modello</th><th className={thr} title="La percentuale della voce che il foglio Excel dava al modello"><span className="block">Quota dal foglio</span><span className="block text-[11px] font-normal normal-case text-[#77746B]">proposta di partenza</span></th><th className={thr} title="Scrivi una percentuale per decidere tu la quota del modello; lascia vuoto per usare quella del foglio"><span className="block">La tua quota</span><span className="block text-[11px] font-normal normal-case text-[#77746B]">vuoto = quella del foglio</span></th><th className={thr} title="La percentuale con cui si calcola il budget: la tua, oppure quella del foglio riproporzionata"><span className="block">Quota usata</span><span className="block text-[11px] font-normal normal-case text-[#77746B]">quella che conta</span></th><th className={th}>Canali</th><th className={thr}>Budget</th>{draft.companies.map((c) => <th key={c.id} className={thr}>{c.name}</th>)}</tr></thead>
                        <tbody>
                            {draft.voci.map((v) => {
                                const its = draft.items.filter((i) => i.voce === v.id);
                                if (its.length === 0) return null;
                                return (
                                    <React.Fragment key={v.id}>
                                        <tr className={cn(paperTable.tr, 'bg-[#FAF9F5]')}><td colSpan={6 + draft.companies.length} className="px-5 py-2 text-[12px] font-semibold text-[#77746B]">{v.label} · somma {pct(comp.pctSum[v.id], 2)}{!near1(comp.pctSum[v.id] ?? 0) && <span className="ml-2 text-[#C4442A]">non fa 100%</span>}</td></tr>
                                        {its.map((it) => {
                                            const idx = draft.items.indexOf(it);
                                            return (
                                                <tr key={it.id} className={paperTable.tr}>
                                                    <td className={td}>
                                                        <span className="flex items-center gap-3">
                                                            <label className="group relative shrink-0 cursor-pointer" title="Cambia la foto">
                                                                <ModelPhoto src={it.image} label={it.label} className="h-9 w-16" />
                                                                <span className="absolute inset-0 flex items-center justify-center rounded-md bg-[#0F0F0D]/60 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">{uploading === it.id ? '…' : 'Foto'}</span>
                                                                <input type="file" accept="image/*" className="sr-only" aria-label={`Foto di ${it.label}`} onChange={(e) => { uploadPhoto(idx, e.target.files?.[0]); e.target.value = ''; }} />
                                                            </label>
                                                            <span className="flex min-w-[180px] flex-1 flex-col gap-1">
                                                                <TextCell label={`Nome del modello: ${it.label}`} value={it.label} onCommit={(v) => edit((p) => { p.items[idx].label = v || p.items[idx].label; })} />
                                                                <span className="flex items-center gap-2 text-[12px] text-[#77746B]">
                                                                    <TextCell label={`Categoria di ${it.label}`} value={it.category} className="h-7 text-[12px]" onCommit={(v) => edit((p) => { p.items[idx].category = v || p.items[idx].category; })} />
                                                                    <button type="button" className="shrink-0 text-[#C4442A] hover:underline" onClick={() => {
                                                                        const n = draft.activities.filter((a) => a.itemId === it.id).length;
                                                                        edit((p) => { p.items = p.items.filter((x) => x.id !== it.id); p.activities = p.activities.filter((a) => a.itemId !== it.id); });
                                                                        toast(`${it.label} tolto${n ? ` con le sue ${n} attività` : ''}: premi «Annulla» in basso per tornare indietro`);
                                                                    }}>Togli</button>
                                                                </span>
                                                            </span>
                                                        </span>
                                                    </td>
                                                    <td className={cn(tdr, 'text-[#77746B]')}>{pct(it.basePct, 2)}</td>
                                                    <td className="w-[120px] px-3 py-2"><PctCell nullable label={`% scritta a mano ${it.label}`} placeholder="dal foglio" value={it.pct} onChange={(x) => edit((p) => { p.items[idx].pct = x; })} /></td>
                                                    <td className={cn(tdr, typeof it.pct === 'number' && 'font-semibold')}>{pct(comp.items[it.id]?.pct, 2)}</td>
                                                    <td className="px-3 py-2">
                                                        <ChannelPicker groups={draft.channelGroups} value={it.channelGroup} label={it.label} onChange={(g) => edit((p) => { p.items[idx].channelGroup = g; })} />
                                                    </td>
                                                    <td className={cn(tdr, 'font-semibold')}>{euro(comp.items[it.id]?.total)}</td>
                                                    {draft.companies.map((c) => <td key={c.id} className={cn(tdr, 'text-[#5A5850]')}>{euro(comp.items[it.id]?.companies[c.id] ?? 0)}</td>)}
                                                </tr>
                                            );
                                        })}
                                        <tr className={paperTable.tr}>
                                            <td colSpan={6 + draft.companies.length} className="px-5 py-2">
                                                <button type="button" className={paperBtn.secondary} onClick={() => edit((p) => {
                                                    const last = p.items.filter((i) => i.voce === v.id).at(-1);
                                                    const at = last ? p.items.indexOf(last) + 1 : p.items.length;
                                                    p.items.splice(at, 0, { id: `modello-${Date.now().toString(36)}`, label: 'Nuovo modello', voce: v.id, category: last?.category ?? v.label, pct: null, basePct: 0, channelGroup: last?.channelGroup ?? p.channelGroups[0]?.id ?? '', companies: last?.companies ? [...last.companies] : [], persona: [] });
                                                })}><Plus className="h-4 w-4" />Aggiungi modello a {v.label}</button>
                                                <span className="ml-3 text-[12px] text-[#77746B]">Poi dagli una % e, in «Attività e risultati», le sue attività.</span>
                                            </td>
                                        </tr>
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </PaperSection>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <PaperSection title="4. Quando spenderlo" description="Il peso di ogni mese e la quota fissa dei PUSH, divisa in parti uguali" flush>
                    <div className="flex flex-wrap gap-4 px-5 py-3">
                        <label className="flex items-center gap-2 text-[13px]">Ai PUSH, online <PctCell className="w-[100px]" label="Quota PUSH online" value={draft.pushOnline} onChange={(x) => edit((p) => { p.pushOnline = x ?? 0; })} /></label>
                        <label className="flex items-center gap-2 text-[13px]">offline <PctCell className="w-[100px]" label="Quota PUSH offline" value={draft.pushOffline} onChange={(x) => edit((p) => { p.pushOffline = x ?? 0; })} /></label>
                    </div>
                    <table className={paperTable.table}>
                        <thead><tr><th className={th}>Periodo</th><th className={thr}>Peso del mese</th><th className={thr}>% online</th><th className={thr}>% offline</th></tr></thead>
                        <tbody>
                            {draft.periods.map((per, i) => (
                                <tr key={per.id} className={cn(paperTable.tr, per.kind === 'push' && 'bg-[#FFFBEA]')}>
                                    <td className={cn(td, per.kind === 'push' && 'font-semibold')}>{per.label}</td>
                                    <td className="w-[120px] px-3 py-1.5">{per.kind === 'month' ? <PctCell label={`Peso ${per.label}`} value={per.weight ?? 0} onChange={(x) => edit((p) => { p.periods[i].weight = x ?? 0; })} /> : <span className="block text-right text-[12px] text-[#77746B]">quota fissa</span>}</td>
                                    <td className={tdr}>{pct(comp.periodShare[per.id]?.online, 1)}</td>
                                    <td className={tdr}>{pct(comp.periodShare[per.id]?.offline, 1)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {!near1(weights) && <Warn>I pesi dei mesi fanno {pct(weights, 2)}: devono fare 100%.</Warn>}
                </PaperSection>

                <div className="flex flex-col gap-5">
                    <PaperSection title="5. Canali online" description="Come si divide l'online di ogni gruppo di modelli" flush>
                        <div className="overflow-x-auto">
                            <table className={paperTable.table}>
                                <thead><tr><th className={th}>Gruppo</th>{CHANNELS.map((c) => <th key={c.id} className={thr}>{c.label.replace(' (con YouTube)', '')}</th>)}</tr></thead>
                                <tbody>
                                    {draft.channelGroups.map((g, i) => {
                                        const sum = CHANNELS.reduce((s, c) => s + (g.shares[c.id] ?? 0), 0);
                                        return (
                                            <tr key={g.id} className={paperTable.tr}>
                                                <td className={cn(td, 'text-[13px]')}>{g.label}{!near1(sum) && <span className="block text-[12px] text-[#C4442A]">fa {pct(sum, 1)}</span>}</td>
                                                {CHANNELS.map((c) => (
                                                    <td key={c.id} className="w-[92px] px-2 py-1.5"><PctCell label={`${g.label} ${c.label}`} value={g.shares[c.id]} onChange={(x) => edit((p) => { p.channelGroups[i].shares[c.id] = x ?? 0; })} /></td>
                                                ))}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </PaperSection>

                    <PaperSection title="6. Presentazioni" description="Quota del budget del mese che va alla presentazione di un modello nuovo">
                        <PctCell className="w-[120px]" label="Quota presentazione" value={draft.presentationShare} onChange={(x) => edit((p) => { p.presentationShare = x ?? 0; })} />
                    </PaperSection>
                </div>
            </div>

            <PaperSection title="7. Service mese per mese" description={`Come si divide il budget service di ogni mese. ${draft.serviceTypes.find((s) => s.rest)?.label ?? 'L\'ultima voce'} prende il resto. I PUSH non sono divisi.`} flush>
                <div className="overflow-x-auto">
                    <table className={cn(paperTable.table, 'min-w-[760px]')}>
                        <thead><tr><th className={th}>Mese</th>{draft.serviceTypes.map((s) => <th key={s.id} className={thr}>{s.label}</th>)}</tr></thead>
                        <tbody>
                            {draft.periods.filter((p) => p.kind === 'month').map((per) => (
                                <tr key={per.id} className={paperTable.tr}>
                                    <td className={td}>{per.label}</td>
                                    {draft.serviceTypes.map((s) => {
                                        if (s.rest) {
                                            const r = serviceShare(draft, per.month, s.id);
                                            return <td key={s.id} className={cn(tdr, r < 0 && 'text-[#C4442A]')}>{pct(r, 1)}</td>;
                                        }
                                        return (
                                            <td key={s.id} className="w-[110px] px-2 py-1.5">
                                                <PctCell label={`${s.label} ${per.label}`} value={draft.serviceMix[String(per.month)]?.[s.id] ?? 0}
                                                    onChange={(x) => edit((p) => { p.serviceMix[String(per.month)] = { ...(p.serviceMix[String(per.month)] ?? {}), [s.id]: x ?? 0 }; })} />
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </PaperSection>

            <PaperSection title="8. Eventi" description="La quota pesa l'evento tra quelli della stessa azienda; il definitivo, quando lo sai, si divide tra le sue attività" flush>
                <div className="overflow-x-auto">
                    <table className={cn(paperTable.table, 'min-w-[760px]')}>
                        <thead><tr><th className={th}>Evento</th><th className={th}>Azienda</th><th className={thr}>Quota</th><th className={thr}>Preventivo</th><th className={thr}>Definitivo</th></tr></thead>
                        <tbody>
                            {draft.events.map((e, i) => (
                                <tr key={e.id} className={paperTable.tr}>
                                    <td className={cn(td, 'text-[13px]')}>{e.name}</td>
                                    <td className={cn(td, 'text-[13px]')}>{draft.companies.find((c) => c.id === e.company)?.name ?? e.company}</td>
                                    <td className="w-[110px] px-3 py-1.5"><PctCell label={`Quota ${e.name}`} value={e.quota} onChange={(x) => edit((p) => { p.events[i].quota = x ?? 0; })} /></td>
                                    <td className={cn(tdr, 'font-semibold')}>{euro(comp.eventBudget[e.id])}</td>
                                    <td className="w-[140px] px-3 py-1.5"><NumberCell label={`Definitivo ${e.name}`} value={e.definitivo} placeholder="—" onCommit={(x) => edit((p) => { p.events[i].definitivo = x; })} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </PaperSection>

            {draft.campaignTypes && draft.campaignTypes.length > 0 && (
                <PaperSection title="9. Online per tipo di campagna" description="Quote di ogni canale tra i tipi di campagna: se non fanno 100% si riproporzionano" flush>
                    <div className="overflow-x-auto">
                        <table className={cn(paperTable.table, 'min-w-[640px]')}>
                            <thead><tr><th className={th}>Canale</th>{draft.campaignTypes.map((t) => <th key={t.id} className={thr}>{t.label}</th>)}<th className={thr}>Somma</th></tr></thead>
                            <tbody>
                                {CHANNELS.map((c) => {
                                    const mix = draft.campaignMix?.[c.id] ?? {};
                                    const sum = draft.campaignTypes!.reduce((s2, t) => s2 + (mix[t.id] ?? 0), 0);
                                    return (
                                        <tr key={c.id} className={paperTable.tr}>
                                            <td className={td}>{c.label}</td>
                                            {draft.campaignTypes!.map((t) => (
                                                <td key={t.id} className="w-[120px] px-2 py-1.5">
                                                    <PctCell label={`${c.label} ${t.label}`} value={mix[t.id] ?? 0}
                                                        onChange={(x) => edit((p) => { p.campaignMix = { ...(p.campaignMix ?? {}), [c.id]: { ...(p.campaignMix?.[c.id] ?? {}), [t.id]: x ?? 0 } }; })} />
                                                </td>
                                            ))}
                                            <td className={cn(tdr, !near1(sum) && sum > 0 && 'text-[#8A6A00]')}>{pct(sum, 1)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </PaperSection>
            )}

            {draft.offlineMedia && draft.offlineGroups && draft.offlineMedia.length > 0 && (
                <PaperSection title="10. Offline per mezzo" description="Quote sull'offline di ogni gruppo, eventi esclusi: se non fanno 100% si riproporzionano" flush>
                    <div className="overflow-x-auto">
                        <table className={cn(paperTable.table, 'min-w-[640px]')}>
                            <thead><tr><th className={th}>Mezzo</th>{draft.offlineGroups.map((g) => <th key={g.id} className={thr}>{g.label}</th>)}</tr></thead>
                            <tbody>
                                {draft.offlineMedia.map((m) => (
                                    <tr key={m.id} className={paperTable.tr}>
                                        <td className={td}>{m.label}</td>
                                        {draft.offlineGroups!.map((g) => (
                                            <td key={g.id} className="w-[130px] px-2 py-1.5">
                                                <PctCell label={`${m.label} ${g.label}`} value={draft.offlineMix?.[g.id]?.[m.id] ?? 0}
                                                    onChange={(x) => edit((p) => { p.offlineMix = { ...(p.offlineMix ?? {}), [g.id]: { ...(p.offlineMix?.[g.id] ?? {}), [m.id]: x ?? 0 } }; })} />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                                <tr className={cn(paperTable.tr, 'bg-[#FAF9F5]')}>
                                    <td className={cn(td, 'font-semibold')}>Somma</td>
                                    {draft.offlineGroups.map((g) => {
                                        const sum = draft.offlineMedia!.reduce((s2, m) => s2 + (draft.offlineMix?.[g.id]?.[m.id] ?? 0), 0);
                                        return <td key={g.id} className={cn(tdr, !near1(sum) && sum > 0 && 'text-[#8A6A00]')}>{pct(sum, 1)}</td>;
                                    })}
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </PaperSection>
            )}

            {(draft.pushMediaShare || draft.pushMediaOrder) && draft.offlineMedia && draft.offlineGroups && (() => {
                const auto = !!draft.pushMediaOrder?.length;
                const shares = comp.pushMediaShare;
                const mediaIds = auto ? draft.pushMediaOrder! : draft.offlineMedia!.filter((m) => draft.activities.some((a) => a.type === 'mezzo' && a.medium === m.id)).map((m) => m.id);
                const label = (id: string) => draft.offlineMedia!.find((m) => m.id === id)?.label ?? id;
                const has = (g: string, m: string) => draft.activities.some((a) => a.type === 'mezzo' && a.medium === m && draft.offlineGroups!.find((x) => x.id === g)?.categories.includes(draft.items.find((i) => i.id === a.itemId)?.category ?? ''));
                return (
                    <PaperSection title="11. Quota dei PUSH per mezzo"
                        description={auto
                            ? 'Si ricalcolano da sole dalla sezione 10: per ogni mezzo, la parte dei PUSH che serve a raggiungere la sua quota, tolto quello che le attività del mese di quel mezzo spendono già. I PUSH tengono il resto.'
                            : 'Quanto dell\'offline dei PUSH di ogni gruppo va alle attività di quel mezzo; i PUSH tengono il resto.'} flush>
                        <div className="overflow-x-auto">
                            <table className={cn(paperTable.table, 'min-w-[640px]')}>
                                <thead><tr><th className={th}>Mezzo</th>{draft.offlineGroups!.map((g) => <th key={g.id} className={thr}>{g.label}</th>)}</tr></thead>
                                <tbody>
                                    {mediaIds.map((m) => (
                                        <tr key={m} className={paperTable.tr}>
                                            <td className={td}>{label(m)}</td>
                                            {draft.offlineGroups!.map((g) => (
                                                <td key={g.id} className={auto ? tdr : 'w-[130px] px-2 py-1.5'}>
                                                    {auto
                                                        ? (has(g.id, m) ? pct(shares[g.id]?.[m] ?? 0, 1) : <span className="text-[#B8B5AC]">—</span>)
                                                        : <PctCell label={`Quota PUSH ${label(m)} ${g.label}`} value={draft.pushMediaShare?.[g.id]?.[m] ?? 0}
                                                            onChange={(x) => edit((p) => { p.pushMediaShare = { ...(p.pushMediaShare ?? {}), [g.id]: { ...(p.pushMediaShare?.[g.id] ?? {}), [m]: x ?? 0 } }; })} />}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                    <tr className={cn(paperTable.tr, 'bg-[#FAF9F5]')}>
                                        <td className={cn(td, 'font-semibold')}>Ai PUSH resta</td>
                                        {draft.offlineGroups!.map((g) => {
                                            const used = Object.values(shares[g.id] ?? {}).reduce((s2, v) => s2 + v, 0);
                                            return <td key={g.id} className={cn(tdr, used > 1 && 'text-[#C4442A]')}>{pct(1 - used, 1)}</td>;
                                        })}
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        {auto && <p className="px-5 pb-3 pt-2 text-[12px] text-[#77746B]">Cambia le quote della sezione 10 e qui vedi subito il nuovo valore; il budget delle attività si aggiorna con «Salva».</p>}
                    </PaperSection>
                );
            })()}

            {dirty && (
                <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#0F0F0D] bg-white px-5 py-3 shadow-lg">
                    <span className="text-sm">Modifiche non salvate · budget {euro(comp.total)}{delta !== 0 ? ` (${delta > 0 ? '+' : ''}${euro(delta)})` : ''}</span>
                    <div className="flex gap-2">
                        <button type="button" className={paperBtn.secondary} onClick={() => setDraft(plan)} disabled={saving}>Annulla</button>
                        <button type="button" className={paperBtn.primary} onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Salva</button>
                    </div>
                </div>
            )}
        </div>
    );
}

/** Colori dei canali, uguali ovunque nel piano. */
const CHANNEL_COLOR: Record<string, string> = { meta: '#2F5DA8', google: '#1F8A5B', tiktok: '#0F0F0D', linkedin: '#0A66C2' };
const CHANNEL_SHORT: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', linkedin: 'LinkedIn' };

/** I canali del gruppo come pillole colorate con la quota: «Meta 40% · Google 45% · TikTok 15%». */
function ChannelChips({ g }: { g: ChannelGroup }) {
    const on = CHANNELS.filter((c) => (g.shares[c.id] ?? 0) > 0);
    return (
        <span className="flex flex-wrap gap-1">
            {on.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white [font-variant-numeric:tabular-nums]" style={{ background: CHANNEL_COLOR[c.id] }}>
                    {CHANNEL_SHORT[c.id]} {Math.round((g.shares[c.id] ?? 0) * 100)}%
                </span>
            ))}
        </span>
    );
}

/** Sceglie su quali canali va l'online del modello: si vedono subito i canali e le quote, non solo il nome del gruppo. */
function ChannelPicker({ groups, value, label, onChange }: { groups: ChannelGroup[]; value: string; label: string; onChange: (id: string) => void }) {
    const [open, setOpen] = React.useState(false);
    const cur = groups.find((g) => g.id === value);
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button type="button" aria-label={`Canali di ${label}: ${cur?.label ?? 'nessuno'}`} className="flex w-full min-w-[220px] items-center gap-2 rounded-lg border border-[#DEDAD0] bg-white px-2.5 py-1.5 text-left hover:border-[#0F0F0D]">
                    {cur ? <ChannelChips g={cur} /> : <span className="text-[13px] text-[#77746B]">Scegli i canali</span>}
                    <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[#77746B]" />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[340px] p-1.5">
                <p className="px-2 pb-1.5 pt-1 text-[12px] text-[#77746B]">Su quali canali va l&apos;online di {label}</p>
                {groups.map((g) => (
                    <button key={g.id} type="button" onClick={() => { onChange(g.id); setOpen(false); }}
                        className={cn('flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#FAF9F5]', g.id === value && 'bg-[#FFF6D1]')}>
                        <Check className={cn('mt-0.5 h-4 w-4 shrink-0', g.id === value ? 'text-[#0F0F0D]' : 'text-transparent')} />
                        <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-[13px] font-semibold">{g.label}</span>
                            <ChannelChips g={g} />
                        </span>
                    </button>
                ))}
                <p className="px-2 pb-1 pt-1.5 text-[11px] text-[#77746B]">Le quote di ogni gruppo si cambiano nella sezione 5, Canali.</p>
            </PopoverContent>
        </Popover>
    );
}
