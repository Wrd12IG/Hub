'use client';

import React from 'react';
import { AlertTriangle, Copy, Download, Loader2, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperEmpty, PaperSection, StatRow, StatTile, paperBtn, paperTable } from '@/components/paper';
import { Segmented } from '@/components/filter-bar';
import { cn } from '@/lib/utils';
import { campaignBreakdown, computePlan, offlineBreakdown, rowDefinitivo, totalsOf, unassigned, type PlanComputation, type Totals } from '@/lib/marketing-plan/engine';
import { CHANNELS, RESULT_FIELDS, RESULT_LABEL, type ActivityResult, type MarketingPlan, type PlanActivity, type PlanEvent, type PlanPeriod, type ResultField } from '@/lib/marketing-plan/types';
import { Bar, DateCell, ModelPhoto, NumberCell, PctCell, Pill, TextCell, euro, int, pct, rangeLabel, selectCls } from './ui';
import { ProponiPreventivi } from './proponi-ai';
import { ParametriPiano } from './parametri';
import { CreaPianoAI } from './crea-piano-ai';

/*
 * Il piano marketing annuale di un concessionario (lib/marketing-plan): riepilogo del budget, attività per modello o per
 * mese con i risultati da compilare, eventi e (solo staff) i parametri da cui si ricalcola tutto.
 * Lo usano la scheda cliente dello staff (sezione «Piano marketing») e l'area del concessionario.
 */

export type PianoVista = 'riepilogo' | 'piano' | 'eventi' | 'parametri';

type Payload = { years: number[]; plan: MarketingPlan | null; results: Record<string, ActivityResult>; version: string | null; updatedBy?: string | null; canEdit: boolean; visibleToClient?: boolean };

export function PianoMarketing({ clientId, vista, cliente = false }: { clientId: string; vista: PianoVista; cliente?: boolean }) {
    const [data, setData] = React.useState<Payload | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [year, setYear] = React.useState<number | null>(null);
    const [creating, setCreating] = React.useState(false);

    const load = React.useCallback(async (y?: number | null) => {
        setError(null);
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan${y ? `?year=${y}` : ''}`);
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
            setData(body);
            if (body.plan) setYear(body.plan.year);
        } catch (e: any) { setError(e.message || 'Non riesco a leggere il piano'); }
    }, [clientId]);
    React.useEffect(() => { load(); }, [load]);

    const plan = data?.plan ?? null;
    const comp = React.useMemo(() => (plan ? computePlan(plan) : null), [plan]);

    const saveResult = async (activityId: string, field: ResultField, value: number | null) => {
        if (!data?.plan) return;
        const prev = data.results[activityId];
        setData((d) => d && { ...d, results: { ...d.results, [activityId]: { ...d.results[activityId], [field]: value } } });
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan/results`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year: data.plan.year, activityId, values: { [field]: value } }),
            });
            if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || `Errore ${res.status}`);
        } catch (e: any) {
            setData((d) => d && { ...d, results: { ...d.results, [activityId]: prev } });
            toast.error(e.message || 'Non salvato');
        }
    };

    // Ogni modifica del piano fatta da qui (preventivi, testi, date, righe aggiunte o tolte) si salva subito.
    // Le modifiche vanno in coda una dopo l'altra, ognuna con la versione lasciata dalla precedente.
    const planRef = React.useRef<MarketingPlan | null>(null);
    const versionRef = React.useRef<string | null>(null);
    const queueRef = React.useRef<Promise<void>>(Promise.resolve());
    React.useEffect(() => { planRef.current = data?.plan ?? null; }, [data?.plan]);
    React.useEffect(() => { versionRef.current = data?.version ?? null; }, [data?.version]);
    const savePlan = React.useCallback((mutate: (p: MarketingPlan) => void) => {
        const base = planRef.current;
        if (!base) return;
        const next = structuredClone(base);
        mutate(next);
        planRef.current = next;
        setData((d) => d && { ...d, plan: next });
        queueRef.current = queueRef.current.then(async () => {
            try {
                const res = await authFetch(`/api/clients/${clientId}/marketing-plan`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: next, baseVersion: versionRef.current }) });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
                versionRef.current = body.version;
                setData((d) => d && { ...d, version: body.version });
            } catch (e: any) {
                toast.error(`${e.message || 'Non salvato'}: ricarico il piano`);
                load(next.year);
            }
        });
    }, [clientId, load]);

    // Preventivi scritti a mano (uno o più): le altre righe del modello si ricalcolano
    const saveBudgets = (values: Record<string, number | null>) => savePlan((p) => {
        const ab = { ...(p.activityBudget ?? {}) };
        for (const [id, v] of Object.entries(values)) { if (v === null) delete ab[id]; else ab[id] = Math.max(0, v); }
        if (Object.keys(ab).length) p.activityBudget = ab; else delete p.activityBudget;
    });

    const setVisible = async (v: boolean) => {
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visibleToClient: v }) });
            if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || `Errore ${res.status}`);
            setData((d) => d && { ...d, visibleToClient: v });
            toast.success(v ? 'Il concessionario ora vede il piano e può compilare i risultati' : 'Piano nascosto al concessionario');
        } catch (e: any) { toast.error(e.message || 'Non riuscito'); }
    };

    if (error) return <PaperSection><PaperEmpty action={<button type="button" className={paperBtn.secondary} onClick={() => load(year)}>Riprova</button>}>{error}</PaperEmpty></PaperSection>;
    if (!data) return <div className="flex items-center gap-2 py-10 text-sm text-[#5A5850]"><Loader2 className="h-4 w-4 animate-spin" />Sto aprendo il piano…</div>;
    const created = (y: number) => { setCreating(false); load(y); };
    if (!plan || !comp) {
        if (data.canEdit && !cliente) return <CreaPianoAI clientId={clientId} onCreated={created} />;
        return (
            <PaperSection>
                <PaperEmpty>Il piano marketing non è ancora pronto.</PaperEmpty>
            </PaperSection>
        );
    }

    const editable = data.canEdit && !cliente;
    if (editable && creating) return <CreaPianoAI clientId={clientId} onCreated={created} onClose={() => setCreating(false)} />;
    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-xl font-semibold tracking-[-0.4px]">{plan.title || `Piano marketing ${plan.year}`}</h2>
                    <p className="text-[13px] text-[#77746B]">{plan.activities.length} attività · {plan.items.length} modelli e voci · {plan.events.length} eventi{data.updatedBy ? ` · aggiornato da ${data.updatedBy}` : ''}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {editable && (
                        <button type="button" role="switch" aria-checked={!!data.visibleToClient} onClick={() => setVisible(!data.visibleToClient)}
                            title="Il concessionario lo vede nella sua area e compila lead, appuntamenti e vendite"
                            className={cn(paperBtn.secondary, data.visibleToClient && 'border-[#1F8A5B] text-[#1F8A5B]')}>
                            <span aria-hidden className={cn('h-2 w-2 rounded-full', data.visibleToClient ? 'bg-[#1F8A5B]' : 'bg-[#B8B5AC]')} />
                            {data.visibleToClient ? 'Visibile al concessionario' : 'Nascosto al concessionario'}
                        </button>
                    )}
                    {data.years.length > 1 && (
                        <Segmented options={data.years.map((y) => ({ value: String(y), label: String(y) }))} value={String(plan.year)} onChange={(v) => load(Number(v))} />
                    )}
                    <button type="button" className={paperBtn.secondary} onClick={() => downloadCsv(plan, comp, data.results)}><Download className="h-4 w-4" />Scarica CSV</button>
                    {editable && <button type="button" className={paperBtn.secondary} onClick={() => setCreating(true)}><Sparkles className="h-4 w-4" />Nuovo piano con l&apos;AI</button>}
                </div>
            </div>
            {vista === 'riepilogo' && editable && <DaVerificare plan={plan} />}
            {vista === 'riepilogo' && <Riepilogo plan={plan} comp={comp} results={data.results} />}
            {vista === 'piano' && <Piano clientId={clientId} plan={plan} comp={comp} results={data.results} onSave={saveResult} onBudgets={editable ? saveBudgets : undefined} onEdit={editable ? savePlan : undefined} />}
            {vista === 'eventi' && <Eventi plan={plan} comp={comp} onEdit={editable ? savePlan : undefined} />}
            {vista === 'parametri' && (editable
                ? <ParametriPiano clientId={clientId} plan={plan} version={data.version} onSaved={(p, version) => setData((d) => d && { ...d, plan: p, version })} />
                : <PaperSection><PaperEmpty>I parametri li cambia lo staff.</PaperEmpty></PaperSection>)}
        </div>
    );
}

/** Solo staff: per un piano creato con l'AI, cosa confermare con il cliente e le fonti della ricerca. */
function DaVerificare({ plan }: { plan: MarketingPlan }) {
    if (!plan.toVerify?.length && !plan.sources?.length) return null;
    return (
        <div className="flex flex-col gap-2 rounded-[14px] border border-[#F5C400] bg-[#FFF6D1] px-5 py-4 text-[13px]">
            <p className="font-semibold text-[#0F0F0D]">Da verificare con il cliente</p>
            {plan.toVerify?.length ? <ul className="flex flex-col gap-1">{plan.toVerify.map((t) => <li key={t}>· {t}</li>)}</ul> : null}
            {plan.sources?.length ? (
                <details>
                    <summary className="cursor-pointer text-[#5A5850]">Fonti della ricerca ({plan.sources.length})</summary>
                    <ul className="mt-1 flex flex-col gap-0.5 pl-4">{plan.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title || s.url}</a></li>)}</ul>
                </details>
            ) : null}
            <p className="text-[12px] text-[#77746B]">Lo vede solo lo staff.</p>
        </div>
    );
}

/* ───────────── Riepilogo ───────────── */

function Riepilogo({ plan, comp, results }: { plan: MarketingPlan; comp: PlanComputation; results: Record<string, ActivityResult> }) {
    const all = totalsOf(plan.activities, comp, results);
    const revenue = plan.companies.reduce((s, c) => s + c.revenue, 0);
    const cpl = all.lead > 0 ? (all.definitivoRows > 0 ? all.definitivo : all.total) / all.lead : null;
    const warnings = [
        ...plan.voci.filter((v) => plan.items.some((i) => i.voce === v.id) && Math.abs((comp.pctSum[v.id] ?? 0) - 1) > 0.0001)
            .map((v) => `Le percentuali dei modelli di «${v.label}» fanno ${pct(comp.pctSum[v.id], 2)}, non 100%.`),
        ...unassigned(plan, comp).map((u) => `${euro(u.online + u.offline)} di «${u.label}» non sono in nessuna attività (mesi senza attività per qualche modello).`),
        ...comp.overBudget.map((o) => `I preventivi scritti a mano di «${o.kind === 'item' ? plan.items.find((i) => i.id === o.id)?.label : plan.events.find((e) => e.id === o.id)?.name}» superano il suo budget di ${euro(o.over)}.`),
    ];

    // Voci con le loro categorie
    const byVoce = plan.voci.map((v) => {
        const items = plan.items.filter((i) => i.voce === v.id);
        const cats = Array.from(new Set(items.map((i) => i.category)));
        const ids = new Set(items.map((i) => i.id));
        return {
            label: v.label,
            t: totalsOf(plan.activities.filter((a) => a.type !== 'evento' && ids.has(a.itemId)), comp, results),
            cats: cats.length > 1 ? cats.map((c) => {
                const cIds = new Set(items.filter((i) => i.category === c).map((i) => i.id));
                return { label: c, t: totalsOf(plan.activities.filter((a) => a.type !== 'evento' && cIds.has(a.itemId)), comp, results) };
            }) : [],
        };
    });
    const ev = totalsOf(plan.activities.filter((a) => a.type === 'evento'), comp, results);

    const channelMax = Math.max(...CHANNELS.map((c) => all.channels[c.id]), all.offline);
    const months = plan.periods.map((p) => ({ p, t: totalsOf(plan.activities.filter((a) => a.period === p.id), comp, results) }));
    const hasResults = all.lead > 0 || all.vendite > 0 || all.appuntamenti > 0 || all.definitivoRows > 0;
    const total = comp.total || 1;

    const vociParts = [
        ...byVoce.map((v, i) => ({ label: v.label, value: v.t.total, color: VOCE_COLORS[i % VOCE_COLORS.length] })),
        { label: 'Eventi sul territorio', value: ev.total, color: EVENT_COLOR },
    ].filter((x) => x.value > 0);
    const colorOf = new Map(vociParts.map((x) => [x.label, x.color]));

    return (
        <div className="flex flex-col gap-5">
            <section className="grid grid-cols-1 gap-6 rounded-[18px] border border-[#DEDAD0] bg-white p-6 xl:grid-cols-[minmax(260px,1fr)_2fr]">
                <div className="flex flex-col gap-4">
                    <div>
                        <p className="text-[13px] font-semibold text-[#77746B]">Budget marketing {plan.year}</p>
                        <p className="mt-1 text-[44px] font-semibold leading-none tracking-[-1.5px] [font-variant-numeric:tabular-nums]">{euro(comp.total)}</p>
                        {revenue > 0 && plan.companies.every((c) => c.pct < 1) && <p className="mt-3 text-sm text-[#5A5850]">È lo <strong className="text-[#0F0F0D]">{pct(comp.total / revenue, 2)}</strong> del fatturato ({euro(revenue)}).</p>}
                    </div>
                </div>
                <div className="flex flex-col gap-5">
                    <Composizione title="Per cosa" parts={vociParts} total={total} />
                    <Composizione title="Online o offline" parts={[{ label: 'Online', value: all.online, color: '#0F0F0D' }, { label: 'Offline', value: all.offline, color: '#F5C400', note: comp.eventsTotal ? `eventi ${euro(comp.eventsTotal)}` : undefined }]} total={total} />
                    {plan.companies.length > 1 && <Composizione title="Per azienda" parts={plan.companies.map((c, i) => ({ label: c.name, value: comp.companyBudget[c.id] ?? 0, color: COMPANY_COLORS[i % COMPANY_COLORS.length] }))} total={total} />}
                </div>
            </section>

            {hasResults ? (
                <StatRow>
                    <StatTile label="Speso (definitivo)" value={all.definitivoRows ? euro(all.definitivo) : '—'} sub={all.definitivoRows ? `${all.definitivoRows} attività compilate · ${pct(all.definitivo / total, 0)} del budget` : 'nessun definitivo ancora'} />
                    <StatTile label="Lead" value={int(all.lead)} sub={cpl !== null ? `${euro(cpl)} per lead` : undefined} />
                    <StatTile label="Appuntamenti" value={int(all.appuntamenti)} sub={all.daOffline ? `${int(all.daOffline)} da offline` : undefined} />
                    <StatTile label="Vendite" value={int(all.vendite)} sub={all.lead > 0 ? `${pct(all.vendite / all.lead, 0)} dei lead` : undefined} />
                </StatRow>
            ) : (
                <p className="rounded-[14px] border border-dashed border-[#DEDAD0] px-4 py-3 text-[13px] text-[#5A5850]">Speso, lead, appuntamenti e vendite compaiono qui appena si compilano le righe in «Attività e risultati».</p>
            )}

            {warnings.length > 0 && (
                <div className="flex flex-col gap-1 rounded-[14px] border border-[#FFD21F] bg-[#FFF6D1] px-4 py-3 text-[13px] text-[#0F0F0D]">
                    {warnings.map((w) => <p key={w} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8A6A00]" />{w}</p>)}
                </div>
            )}

            <PaperSection title="Dove va il budget" description="Ogni voce con la sua quota dell'anno, online e offline, e quanto tocca a ogni azienda" flush>
                <div className="overflow-x-auto">
                    <table className={cn(paperTable.table, 'min-w-[760px]')}>
                        <thead><tr>
                            <th className={paperTable.th}>Voce</th>
                            <th className={cn(paperTable.th, 'w-[22%]')}>Quota</th>
                            <th className={cn(paperTable.th, 'text-right')}>Totale</th>
                            <th className={cn(paperTable.th, 'text-right')}>Online</th>
                            <th className={cn(paperTable.th, 'text-right')}>Offline</th>
                            {plan.companies.length > 1 && plan.companies.map((c) => <th key={c.id} className={cn(paperTable.th, 'text-right')}>{c.name}</th>)}
                            {hasResults && <th className={cn(paperTable.th, 'text-right')}>Lead</th>}
                            {hasResults && <th className={cn(paperTable.th, 'text-right')}>Vendite</th>}
                        </tr></thead>
                        <tbody>
                            {byVoce.map((v) => (
                                <React.Fragment key={v.label}>
                                    <TotRow label={v.label} t={v.t} plan={plan} total={total} color={colorOf.get(v.label)} strong results={hasResults} />
                                    {v.cats.map((c) => <TotRow key={c.label} label={c.label} t={c.t} plan={plan} total={total} color={colorOf.get(v.label)} sub results={hasResults} />)}
                                </React.Fragment>
                            ))}
                            <TotRow label="Eventi sul territorio" t={ev} plan={plan} total={total} color={EVENT_COLOR} strong results={hasResults} />
                            <TotRow label="Totale" t={all} plan={plan} total={total} strong isTotal results={hasResults} />
                        </tbody>
                    </table>
                </div>
            </PaperSection>

            <MesePerMese months={months} hasResults={hasResults} />

            <Modelli plan={plan} comp={comp} results={results} />

            <PaperSection title="Online per canale" description="Come si divide l'online tra le piattaforme, con l'offline per confronto">
                <div className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
                    {[...CHANNELS.map((c) => ({ label: c.label, v: all.channels[c.id] })), { label: 'Offline (eventi compresi)', v: all.offline }].filter((r) => r.v > 0).map((r) => (
                        <div key={r.label} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 text-sm">
                            <span>{r.label}</span><span className="[font-variant-numeric:tabular-nums] font-semibold">{euro(r.v)}</span><span className="w-10 text-right text-[12px] [font-variant-numeric:tabular-nums] text-[#77746B]">{pct(r.v / total, 0)}</span>
                            <span className="col-span-3"><Bar value={r.v} max={channelMax} /></span>
                        </div>
                    ))}
                </div>
            </PaperSection>
            <Divisioni plan={plan} comp={comp} />
        </div>
    );
}

const VOCE_COLORS = ['#0F0F0D', '#F5C400', '#2F5DA8', '#8A6A00', '#C4442A'];
const EVENT_COLOR = '#1F8A5B';
const COMPANY_COLORS = ['#0F0F0D', '#B8B5AC', '#2F5DA8', '#F5C400'];

/** Una barra divisa in parti colorate, con la legenda sotto: importo e quota di ogni parte. */
function Composizione({ title, parts, total }: { title: string; parts: { label: string; value: number; color: string; note?: string }[]; total: number }) {
    return (
        <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-[#77746B]">{title}</p>
            <div className="flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full bg-[#ECE9E1]" role="img" aria-label={parts.map((p) => `${p.label} ${pct(p.value / total, 0)}`).join(', ')}>
                {parts.map((p) => <span key={p.label} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${euro(p.value)}`} />)}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1.5">
                {parts.map((p) => (
                    <p key={p.label} className="flex items-baseline gap-2 text-[13px]">
                        <span aria-hidden className="h-2.5 w-2.5 shrink-0 translate-y-[1px] rounded-full" style={{ background: p.color }} />
                        <span className="text-[#5A5850]">{p.label}</span>
                        <span className="font-semibold [font-variant-numeric:tabular-nums]">{euro(p.value)}</span>
                        <span className="text-[12px] [font-variant-numeric:tabular-nums] text-[#77746B]">{pct(p.value / total, 0)}{p.note ? ` · ${p.note}` : ''}</span>
                    </p>
                ))}
            </div>
        </div>
    );
}

const kEuro = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')}k` : `${Math.round(n)}`);

/** Il budget periodo per periodo, a colonne: online scuro, offline giallo; i PUSH evidenziati. */
function MesePerMese({ months, hasResults }: { months: { p: PlanPeriod; t: Totals }[]; hasResults: boolean }) {
    const max = Math.max(1, ...months.map((m) => m.t.total));
    return (
        <PaperSection title="Mese per mese" description="Online scuro, offline giallo. I PUSH (in giallo chiaro) sono i weekend di spinta con una quota fissa dell'anno">
            <div className="overflow-x-auto">
                <div className="flex min-w-[720px] items-end gap-1.5">
                    {months.map(({ p, t }) => {
                        const push = p.kind === 'push';
                        return (
                            <div key={p.id} className={cn('flex flex-1 flex-col items-center gap-1.5 rounded-[10px] px-0.5 pb-1.5 pt-2', push && 'bg-[#FFFBEA]')} title={`${p.label}: ${euro(t.total)} (online ${euro(t.online)}, offline ${euro(t.offline)})`}>
                                <span className="text-[11px] font-semibold [font-variant-numeric:tabular-nums]">{kEuro(t.total)}</span>
                                <div className="flex h-40 w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-t-[6px]">
                                    <span className="w-full bg-[#F5C400]" style={{ height: `${(t.offline / max) * 100}%` }} />
                                    <span className="w-full bg-[#0F0F0D]" style={{ height: `${(t.online / max) * 100}%` }} />
                                </div>
                                <span className={cn('whitespace-nowrap text-[11px]', push ? 'font-semibold text-[#8A6A00]' : 'text-[#5A5850]')}>{push ? p.label : p.label.slice(0, 3)}</span>
                                {hasResults && <span className="text-[10px] [font-variant-numeric:tabular-nums] text-[#77746B]">{t.lead ? `${int(t.lead)} lead` : '—'}</span>}
                            </div>
                        );
                    })}
                </div>
            </div>
        </PaperSection>
    );
}

/** Online per tipo di campagna e offline per mezzo, sull'anno (sezioni 9 e 10 del foglio). */
function Divisioni({ plan, comp }: { plan: MarketingPlan; comp: PlanComputation }) {
    const cb = campaignBreakdown(plan, comp);
    const ob = offlineBreakdown(plan, comp);
    if (!cb && !ob) return null;
    const r = 'px-5 py-2.5 text-right [font-variant-numeric:tabular-nums]';
    return (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
            {cb && (
                <PaperSection title="Online per tipo di campagna" description="L'online dell'anno di ogni canale diviso tra i tipi di campagna" flush>
                    <div className="overflow-x-auto">
                        <table className={cn(paperTable.table, 'min-w-[640px]')}>
                            <thead><tr>
                                <th className={paperTable.th}>Canale</th>
                                {plan.campaignTypes!.map((t) => <th key={t.id} className={cn(paperTable.th, 'text-right')}>{t.label}</th>)}
                                <th className={cn(paperTable.th, 'text-right')}>Totale</th>
                            </tr></thead>
                            <tbody>
                                {CHANNELS.filter((c) => cb.channelTotal[c.id] > 0).map((c) => (
                                    <tr key={c.id} className={paperTable.tr}>
                                        <td className="px-5 py-2.5">{c.label}</td>
                                        {plan.campaignTypes!.map((t) => <td key={t.id} className={r}>{cb.byChannel[c.id][t.id] ? euro(cb.byChannel[c.id][t.id]) : '—'}</td>)}
                                        <td className={cn(r, 'font-semibold')}>{euro(cb.channelTotal[c.id])}</td>
                                    </tr>
                                ))}
                                <tr className={cn(paperTable.tr, 'border-t-2 border-[#DEDAD0] bg-[#FAF9F5]')}>
                                    <td className="px-5 py-2.5 font-semibold">Totale</td>
                                    {plan.campaignTypes!.map((t) => <td key={t.id} className={cn(r, 'font-semibold')}>{euro(cb.typeTotal[t.id])}<span className="block text-[12px] font-normal text-[#77746B]">{pct(cb.total ? cb.typeTotal[t.id] / cb.total : 0, 0)}</span></td>)}
                                    <td className={cn(r, 'font-semibold')}>{euro(cb.total)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </PaperSection>
            )}
            {ob && (
                <PaperSection title="Offline per mezzo" description="L'offline dell'anno: gli eventi a parte, il resto diviso tra i mezzi" flush>
                    <div className="overflow-x-auto">
                        <table className={cn(paperTable.table, 'min-w-[640px]')}>
                            <thead><tr>
                                <th className={paperTable.th}>Mezzo</th>
                                {plan.offlineGroups!.map((g) => <th key={g.id} className={cn(paperTable.th, 'text-right')}>{g.label}</th>)}
                                <th className={cn(paperTable.th, 'text-right')}>Totale</th>
                            </tr></thead>
                            <tbody>
                                <tr className={paperTable.tr}>
                                    <td className="px-5 py-2.5 text-[#5A5850]">Eventi sul territorio</td>
                                    {plan.offlineGroups!.map((g) => <td key={g.id} className={cn(r, 'text-[#5A5850]')}>{euro(ob.byGroup[g.id].events)}</td>)}
                                    <td className={cn(r, 'text-[#5A5850]')}>{euro(ob.eventsTotal)}</td>
                                </tr>
                                {plan.offlineMedia!.map((m) => (
                                    <tr key={m.id} className={paperTable.tr}>
                                        <td className="px-5 py-2.5">{m.label}</td>
                                        {plan.offlineGroups!.map((g) => <td key={g.id} className={r}>{ob.byGroup[g.id].media[m.id] ? euro(ob.byGroup[g.id].media[m.id]) : '—'}</td>)}
                                        <td className={cn(r, 'font-semibold')}>{euro(ob.mediaTotal[m.id])}</td>
                                    </tr>
                                ))}
                                <tr className={cn(paperTable.tr, 'border-t-2 border-[#DEDAD0] bg-[#FAF9F5]')}>
                                    <td className="px-5 py-2.5 font-semibold">Totale</td>
                                    {plan.offlineGroups!.map((g) => <td key={g.id} className={cn(r, 'font-semibold')}>{euro(ob.byGroup[g.id].offline)}</td>)}
                                    <td className={cn(r, 'font-semibold')}>{euro(ob.total)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </PaperSection>
            )}
        </div>
    );
}

/** I modelli con la foto e il loro budget dell'anno, per categoria. */
function Modelli({ plan, comp, results }: { plan: MarketingPlan; comp: PlanComputation; results: Record<string, ActivityResult> }) {
    const cats = Array.from(new Set(plan.items.map((i) => i.category)));
    const tot = (id: string) => totalsOf(plan.activities.filter((a) => a.itemId === id), comp, results);
    const all = plan.items.map((i) => ({ i, t: tot(i.id) }));
    const max = Math.max(1, ...all.map((x) => x.t.total));
    return (
        <PaperSection title="Modelli" description="Budget dell'anno di ogni modello, eventi compresi">
            <div className="flex flex-col gap-5">
                {cats.map((c) => (
                    <div key={c} className="flex flex-col gap-2">
                        <h3 className="text-[13px] font-semibold text-[#77746B]">{c}</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                            {all.filter((x) => x.i.category === c).sort((a, b) => b.t.total - a.t.total).map(({ i, t }) => (
                                <div key={i.id} className="flex flex-col gap-2 rounded-[12px] border border-[#ECE9E1] p-3">
                                    <ModelPhoto src={i.image} label={i.label} className="h-20 w-full" />
                                    <div className="min-w-0">
                                        <p className="truncate text-[13px] font-semibold" title={i.label}>{i.label.replace(/^(Toyota|Lexus) /, '')}</p>
                                        <p className="flex items-baseline justify-between gap-2 [font-variant-numeric:tabular-nums]">
                                            <span className="text-[15px] font-semibold">{euro(t.total)}</span>
                                            <span className="text-[12px] text-[#77746B]">{pct(comp.items[i.id]?.pct, 1)}</span>
                                        </p>
                                    </div>
                                    <Bar value={t.total} max={max} />
                                    {(t.lead > 0 || t.vendite > 0) && <p className="text-[12px] text-[#5A5850]">{int(t.lead)} lead · {int(t.vendite)} vendite</p>}
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </PaperSection>
    );
}

function TotRow({ label, t, plan, strong, sub, isTotal, total, color, results }: { label: string; t: Totals; plan: MarketingPlan; strong?: boolean; sub?: boolean; isTotal?: boolean; total: number; color?: string; results: boolean }) {
    const share = t.total / (total || 1);
    // Tre livelli: voce (etichetta e totale in semi-grassetto, il resto normale), sotto-voce (più piccola, grigia,
    // rientrata), totale (tutto in grassetto su fondo chiaro). Così si legge prima la voce, poi il dettaglio.
    const level = isTotal ? 'total' : sub ? 'sub' : 'voce';
    const cell = 'px-5 text-right [font-variant-numeric:tabular-nums]';
    const pad = level === 'sub' ? 'py-2' : 'py-3';
    const num = level === 'total' ? 'font-semibold text-[#0F0F0D]' : level === 'sub' ? 'text-[13px] text-[#77746B]' : 'text-[#5A5850]';
    const main = level === 'total' ? 'font-bold text-[#0F0F0D]' : level === 'sub' ? 'text-[13px] text-[#5A5850]' : 'font-semibold text-[#0F0F0D]';
    void strong;
    return (
        <tr className={cn(paperTable.tr, level === 'total' && 'border-t-2 border-[#0F0F0D]/15 bg-[#FAF9F5]', level === 'voce' && 'border-t-[#DEDAD0]')}>
            <td className={cn('px-5', pad, level === 'sub' ? 'pl-[46px] text-[13px] text-[#5A5850]' : level === 'total' ? 'font-bold text-[#0F0F0D]' : 'font-semibold text-[#0F0F0D]')}>
                <span className="flex items-center gap-2.5">
                    {color && level === 'voce' && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />}
                    {level === 'sub' && <span aria-hidden className="-ml-4 mr-0.5 h-3 w-2.5 shrink-0 self-start rounded-bl-[4px] border-b border-l border-[#C9C5BA]" />}
                    {label}
                </span>
            </td>
            <td className={cn('px-5', pad)}>
                {level !== 'total' && (
                    <span className="flex items-center gap-2">
                        <span className={cn('flex-1 overflow-hidden rounded-full bg-[#ECE9E1]', level === 'sub' ? 'h-1' : 'h-1.5')}><span className="block h-full rounded-full" style={{ width: `${share * 100}%`, background: color ?? '#0F0F0D', opacity: level === 'sub' ? 0.45 : 1 }} /></span>
                        <span className={cn('w-9 text-right text-[12px] [font-variant-numeric:tabular-nums]', level === 'sub' ? 'text-[#77746B]' : 'font-semibold text-[#5A5850]')}>{pct(share, 0)}</span>
                    </span>
                )}
            </td>
            <td className={cn(cell, pad, main)}>{euro(t.total)}</td>
            <td className={cn(cell, pad, num)}>{t.online ? euro(t.online) : '—'}</td>
            <td className={cn(cell, pad, num)}>{t.offline ? euro(t.offline) : '—'}</td>
            {plan.companies.length > 1 && plan.companies.map((c) => <td key={c.id} className={cn(cell, pad, num)}>{t.companies[c.id] ? euro(t.companies[c.id]) : '—'}</td>)}
            {results && <td className={cn(cell, pad, num)}>{t.lead ? int(t.lead) : '—'}</td>}
            {results && <td className={cn(cell, pad, num)}>{t.vendite ? int(t.vendite) : '—'}</td>}
        </tr>
    );
}

/* ───────────── Piano: attività con i risultati ───────────── */

const TYPE_RANK: Record<string, number> = { mese: 0, presentazione: 1, servizio: 2, mezzo: 3, evento: 4, push: 5 };

function useOrder(plan: MarketingPlan) {
    return React.useMemo(() => {
        const idx = new Map(plan.periods.map((p, i) => [p.id, i]));
        return (a: PlanActivity) => (a.period && idx.has(a.period) ? idx.get(a.period)! : 999) * 10 + (TYPE_RANK[a.type] ?? 9);
    }, [plan]);
}


const TYPE_TONE: Record<string, { label: string; cls: string }> = {
    mese: { label: 'Attività del mese', cls: 'bg-[#F3F1EA] text-[#5A5850]' },
    push: { label: 'PUSH', cls: 'bg-[#FFD21F] text-[#0F0F0D]' },
    mezzo: { label: 'Mezzo dai PUSH', cls: 'bg-[#FFF6D1] text-[#8A6A00]' },
    evento: { label: 'Evento', cls: 'bg-[#E3F3EA] text-[#1F8A5B]' },
    servizio: { label: 'Service', cls: 'bg-[#EAF0FB] text-[#2F5DA8]' },
    presentazione: { label: 'Nuovo modello', cls: 'bg-[#0F0F0D] text-white' },
};

function typeLabel(a: PlanActivity, plan: MarketingPlan): string {
    if (a.type === 'servizio') return plan.serviceTypes.find((x) => x.id === a.serviceType)?.label ?? 'Service';
    if (a.type === 'mezzo') return plan.offlineMedia?.find((m) => m.id === a.medium)?.label ?? 'Mezzo';
    if (a.type === 'mese' && a.medium) return `Attività del mese · ${plan.offlineMedia?.find((m) => m.id === a.medium)?.label ?? a.medium}`;
    return TYPE_TONE[a.type]?.label ?? a.type;
}

/** Barra online (scuro) / offline (giallo) di una riga. */
function SplitBar({ online, offline, max }: { online: number; offline: number; max: number }) {
    const w = (v: number) => (max > 0 ? `${Math.max(0, (v / max) * 100)}%` : '0%');
    return (
        <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#ECE9E1]" aria-hidden>
            <span className="h-full bg-[#0F0F0D]" style={{ width: w(online) }} />
            <span className="h-full bg-[#F5C400]" style={{ width: w(offline) }} />
        </span>
    );
}

function Piano({ clientId, plan, comp, results, onSave, onBudgets, onEdit }: {
    clientId: string; plan: MarketingPlan; comp: PlanComputation; results: Record<string, ActivityResult>;
    onSave: (id: string, f: ResultField, v: number | null) => void;
    onBudgets?: (values: Record<string, number | null>) => void;
    onEdit?: (mutate: (p: MarketingPlan) => void) => void;
}) {
    const onBudget = onBudgets ? (id: string, v: number | null) => onBudgets({ [id]: v }) : undefined;
    const [editing, setEditing] = React.useState(false);
    const [aiOpen, setAiOpen] = React.useState(false);
    const editAct = (id: string, fn: (a: PlanActivity, p: MarketingPlan) => void) => onEdit?.((p) => { const a = p.activities.find((x) => x.id === id); if (a) fn(a, p); });
    const addActivity = (itemId: string, period: string | null, after?: string) => onEdit?.((p) => {
        const per = p.periods.find((x) => x.id === period);
        const a: PlanActivity = { id: `${itemId}-n${Date.now().toString(36)}`, itemId, period, from: null, to: null, type: per?.kind === 'push' ? 'push' : 'mese', text: 'Nuova attività' };
        const at = after ? p.activities.findIndex((x) => x.id === after) + 1 : p.activities.length;
        p.activities.splice(at > 0 ? at : p.activities.length, 0, a);
    });
    const duplicate = (id: string) => onEdit?.((p) => {
        const i = p.activities.findIndex((x) => x.id === id);
        if (i < 0) return;
        p.activities.splice(i + 1, 0, { ...structuredClone(p.activities[i]), id: `${p.activities[i].itemId}-n${Date.now().toString(36)}` });
    });
    const remove = (id: string) => {
        const snapshot = plan.activities.find((x) => x.id === id);
        const index = plan.activities.findIndex((x) => x.id === id);
        if (!snapshot) return;
        onEdit?.((p) => { p.activities = p.activities.filter((x) => x.id !== id); if (p.activityBudget) delete p.activityBudget[id]; });
        toast('Attività tolta dal piano', { action: { label: 'Annulla', onClick: () => onEdit?.((p) => { p.activities.splice(Math.min(index, p.activities.length), 0, snapshot); }) } });
    };
    const [mode, setMode] = React.useState<'modello' | 'mese'>('modello');
    const [itemId, setItemId] = React.useState(plan.items[0]?.id ?? '');
    const [month, setMonth] = React.useState(() => (new Date().getFullYear() === plan.year ? new Date().getMonth() + 1 : 1));
    const order = useOrder(plan);
    const periodsById = React.useMemo(() => new Map(plan.periods.map((p) => [p.id, p])), [plan]);
    const itemsById = React.useMemo(() => new Map(plan.items.map((i) => [i.id, i])), [plan]);
    const categories = React.useMemo(() => Array.from(new Set(plan.items.map((i) => i.category))), [plan]);
    const itemTotal = React.useMemo(() => {
        const m: Record<string, number> = {};
        for (const a of plan.activities) m[a.itemId] = (m[a.itemId] ?? 0) + (comp.activities[a.id]?.total ?? 0);
        return m;
    }, [plan, comp]);
    const MESI = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const MESI_LUNGHI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

    const rows = (mode === 'modello'
        ? plan.activities.filter((a) => a.itemId === itemId)
        : plan.activities.filter((a) => a.period && periodsById.get(a.period)?.month === month)
    ).slice().sort((a, b) => order(a) - order(b) || (mode === 'mese' ? plan.items.indexOf(itemsById.get(a.itemId)!) - plan.items.indexOf(itemsById.get(b.itemId)!) : 0));
    const t = totalsOf(rows, comp, results);
    const item = itemsById.get(itemId);
    const rowMax = Math.max(1, ...rows.map((a) => comp.activities[a.id]?.total ?? 0));
    const manual = plan.activityBudget ?? {};
    const itemOver = comp.overBudget.find((o) => o.kind === 'item' && o.id === itemId);

    // Righe raggruppate per mese (per modello) o per modello (per mese)
    const groups: { key: string; title: React.ReactNode; rows: PlanActivity[] }[] = [];
    for (const a of rows) {
        const key = mode === 'modello' ? String(a.period ? periodsById.get(a.period)?.month ?? 99 : 99) : a.itemId;
        let g = groups.find((x) => x.key === key);
        if (!g) {
            const m = Number(key);
            const it = itemsById.get(a.itemId);
            g = {
                key,
                title: mode === 'modello'
                    ? (m >= 1 && m <= 12 ? MESI_LUNGHI[m - 1] : 'Da definire')
                    : <span className="flex items-center gap-3"><ModelPhoto src={it?.image} label={it?.label ?? ''} className="h-8 w-14" />{it?.label}</span>,
                rows: [],
            };
            groups.push(g);
        }
        g.rows.push(a);
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
                <Segmented options={[{ value: 'modello', label: 'Per modello' }, { value: 'mese', label: 'Per mese' }]} value={mode} onChange={(v) => setMode(v as 'modello' | 'mese')} />
                {mode === 'mese' && (
                    <div className="flex flex-wrap gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]">
                        {MESI.map((m, i) => (
                            <button key={m} type="button" onClick={() => setMonth(i + 1)} aria-pressed={month === i + 1}
                                className={cn('rounded-full px-2.5 py-1 text-[13px] font-semibold', month === i + 1 ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>{m}</button>
                        ))}
                    </div>
                )}
                {onEdit && (
                    <button type="button" onClick={() => setEditing((e) => !e)} aria-pressed={editing}
                        className={cn(editing ? paperBtn.primary : paperBtn.secondary)}>
                        <Pencil className="h-4 w-4" />{editing ? 'Fine modifiche' : 'Modifica attività'}
                    </button>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-1.5 text-[12px] text-[#5A5850]">
                    {Object.entries(TYPE_TONE).filter(([k]) => plan.activities.some((a) => a.type === k)).map(([k, v]) => <span key={k} className={cn('rounded-full px-2 py-0.5 font-semibold', v.cls)}>{v.label}</span>)}
                </div>
            </div>
            <div className={cn('grid gap-5', mode === 'modello' && 'lg:grid-cols-[280px_1fr]')}>
                {mode === 'modello' && (
                    <nav aria-label="Modelli" className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto rounded-[14px] border border-[#DEDAD0] bg-white p-2 lg:sticky lg:top-4 lg:self-start">
                        {categories.map((c) => (
                            <div key={c} className="flex flex-col gap-0.5">
                                <span className="px-2.5 pb-1 pt-1.5 text-[12px] font-semibold text-[#77746B]">{c}</span>
                                {plan.items.filter((i) => i.category === c).map((i) => (
                                    <button key={i.id} type="button" onClick={() => setItemId(i.id)} aria-current={i.id === itemId ? 'true' : undefined}
                                        className={cn('flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left text-[13px] transition-colors',
                                            i.id === itemId ? 'bg-[#FFF6D1] ring-1 ring-[#F5C400]' : 'hover:bg-[#F3F1EA]')}>
                                        <ModelPhoto src={i.image} label={i.label} className="h-9 w-16 shrink-0" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-semibold">{i.label.replace(/^(Toyota|Lexus) /, '')}</span>
                                            <span className="block [font-variant-numeric:tabular-nums] text-[12px] text-[#77746B]">{euro(itemTotal[i.id])}</span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        ))}
                    </nav>
                )}
                <div className="flex min-w-0 flex-col gap-4">
                    {mode === 'modello' && item && (
                        <section className="overflow-hidden rounded-[14px] border border-[#DEDAD0] bg-white">
                            <div className="grid gap-5 p-5 md:grid-cols-[minmax(200px,320px)_1fr]">
                                <div className="flex items-center justify-center rounded-[12px] bg-gradient-to-b from-[#FAF9F5] to-[#F3F1EA] p-3">
                                    <ModelPhoto src={item.image} label={item.label} className="h-[150px] w-full" />
                                </div>
                                <div className="flex min-w-0 flex-col gap-4">
                                    <div>
                                        <h3 className="text-[24px] font-semibold leading-tight tracking-[-0.5px]">{item.label}</h3>
                                        <p className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
                                            <Pill>{plan.voci.find((v) => v.id === item.voce)?.label}</Pill>
                                            <Pill>{pct(comp.items[item.id]?.pct, 1)} della voce</Pill>
                                            <Pill>{plan.channelGroups.find((g) => g.id === item.channelGroup)?.label}</Pill>
                                            {item.companies.length > 0 && <Pill tone="yellow">solo {item.companies.map((c) => plan.companies.find((x) => x.id === c)?.name).join(', ')}</Pill>}
                                        </p>
                                    </div>
                                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                        {[
                                            ['Preventivo', euro(t.total)],
                                            ['Online', euro(t.online)],
                                            ['Offline', euro(t.offline)],
                                            ['Lead · vendite', `${int(t.lead)} · ${int(t.vendite)}`],
                                        ].map(([k, v]) => (
                                            <div key={k} className="rounded-[10px] border border-[#ECE9E1] px-3 py-2">
                                                <dt className="text-[12px] text-[#77746B]">{k}</dt>
                                                <dd className="text-lg font-semibold [font-variant-numeric:tabular-nums]">{v}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                    {itemOver && <p className="flex items-center gap-2 rounded-[10px] bg-[#FBEFEC] px-3 py-2 text-[13px] text-[#C4442A]"><AlertTriangle className="h-4 w-4 shrink-0" />I preventivi scritti a mano superano il budget del modello di {euro(itemOver.over)}: le altre attività sono a zero.</p>}
                                    <SplitBar online={t.online} offline={t.offline} max={t.total} />
                                    <p className="-mt-2 text-[12px] text-[#77746B]"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#0F0F0D]" />online <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-[#F5C400]" />offline{t.definitivoRows > 0 && ` · speso ${euro(t.definitivo)} su ${t.definitivoRows} attività`}</p>
                                </div>
                            </div>
                            {(item.persona.length > 0 || editing) && (
                                <dl className="grid gap-x-6 gap-y-3 border-t border-[#ECE9E1] bg-[#FAF9F5] px-5 py-4 text-[13px] sm:grid-cols-2 xl:grid-cols-3">
                                    {item.persona.map((p, k) => (
                                        <div key={k} className="min-w-0">
                                            {editing ? (
                                                <div className="flex flex-col gap-1">
                                                    <TextCell label={`Etichetta ${k + 1} della buyer persona`} value={p.label} className="font-semibold" onCommit={(v) => onEdit?.((pl) => { const it = pl.items.find((i) => i.id === item.id); if (it?.persona[k]) it.persona[k].label = v; })} />
                                                    <TextCell multiline label={`${p.label}: testo`} value={p.text} onCommit={(v) => onEdit?.((pl) => { const it = pl.items.find((i) => i.id === item.id); if (it?.persona[k]) it.persona[k].text = v; })} />
                                                    <button type="button" className="self-start text-[12px] text-[#C4442A] hover:underline" onClick={() => onEdit?.((pl) => { const it = pl.items.find((i) => i.id === item.id); it?.persona.splice(k, 1); })}>Togli</button>
                                                </div>
                                            ) : (<><dt className="font-semibold text-[#77746B]">{p.label}</dt><dd className="text-[#0F0F0D]">{p.text}</dd></>)}
                                        </div>
                                    ))}
                                    {editing && (
                                        <button type="button" className={cn(paperBtn.secondary, 'self-start')} onClick={() => onEdit?.((pl) => { pl.items.find((i) => i.id === item.id)?.persona.push({ label: 'Nuova voce', text: '' }); })}><Plus className="h-4 w-4" />Aggiungi alla buyer persona</button>
                                    )}
                                </dl>
                            )}
                            {onBudgets && (
                                <div className="border-t border-[#ECE9E1] px-5 py-3">
                                    {aiOpen
                                        ? <ProponiPreventivi clientId={clientId} plan={plan} itemId={item.id} onClose={() => setAiOpen(false)} onApply={(v) => { onBudgets(v); setAiOpen(false); }} />
                                        : <button type="button" className={paperBtn.secondary} onClick={() => setAiOpen(true)}><Sparkles className="h-4 w-4 text-[#8A6A00]" />Proponi i preventivi con l&apos;AI</button>}
                                </div>
                            )}
                        </section>
                    )}
                    {mode === 'mese' && (
                        <StatRow>
                            <StatTile label={`${MESI_LUNGHI[month - 1]} · preventivo`} value={euro(t.total)} sub={`${euro(t.online)} online · ${euro(t.offline)} offline`} />
                            <StatTile label="Definitivo" value={t.definitivoRows ? euro(t.definitivo) : '—'} sub={`${t.definitivoRows} di ${t.rows} attività`} />
                            <StatTile label="Lead · appuntamenti" value={`${int(t.lead)} · ${int(t.appuntamenti)}`} />
                            <StatTile label="Vendite" value={int(t.vendite)} />
                        </StatRow>
                    )}
                    <PaperSection flush>
                        <div className="overflow-x-auto">
                            <table className={cn(paperTable.table, 'min-w-[1000px]')}>
                                <thead><tr>
                                    <th className={cn(paperTable.th, 'w-[120px]')}>Quando</th>
                                    <th className={paperTable.th}>Attività</th>
                                    <th className={cn(paperTable.th, 'w-[130px] text-right')}>Preventivo</th>
                                    {RESULT_FIELDS.map((f) => <th key={f} className={cn(paperTable.th, 'w-[92px] text-right')}>{RESULT_LABEL[f].replace('Budget definitivo', 'Definitivo').replace('Lead ricevuti', 'Lead')}</th>)}
                                </tr></thead>
                                <tbody>
                                    {rows.length === 0 && <tr><td colSpan={8} className="px-5 py-8 text-center text-[13px] text-[#77746B]">Nessuna attività in questo periodo.</td></tr>}
                                    {groups.map((g) => {
                                        const gt = totalsOf(g.rows, comp, results);
                                        return (
                                            <React.Fragment key={g.key}>
                                                <tr className="border-t-2 border-[#DEDAD0] bg-[#FAF9F5]">
                                                    <td colSpan={2} className="px-5 py-2 text-[13px] font-semibold">
                                                        <span className="flex items-center gap-3">{g.title}
                                                            {editing && mode === 'modello' && (
                                                                <button type="button" className="inline-flex items-center gap-1 rounded-full border border-[#DEDAD0] bg-white px-2 py-0.5 text-[12px] font-semibold hover:border-[#0F0F0D]"
                                                                    onClick={() => addActivity(itemId, plan.periods.find((x) => x.kind === 'month' && x.month === Number(g.key))?.id ?? null, g.rows[g.rows.length - 1]?.id)}>
                                                                    <Plus className="h-3.5 w-3.5" />Aggiungi attività
                                                                </button>
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td className="px-5 py-2 text-right text-[13px] font-semibold [font-variant-numeric:tabular-nums]">{euro(gt.total)}</td>
                                                    <td colSpan={5} className="px-5 py-2 text-right text-[12px] text-[#77746B]">{gt.lead || gt.vendite ? `${int(gt.lead)} lead · ${int(gt.vendite)} vendite` : ''}</td>
                                                </tr>
                                                {g.rows.map((a) => {
                                                    const b = comp.activities[a.id];
                                                    const r = results[a.id] ?? {};
                                                    const p = a.period ? periodsById.get(a.period) : undefined;
                                                    const channelsTip = CHANNELS.filter((c) => b.channels[c.id] > 0).map((c) => `${c.label} ${euro(b.channels[c.id])}`).join(' · ');
                                                    const fromEvent = r.definitivo == null ? b.definitivoFromEvent : null;
                                                    const tone = TYPE_TONE[a.type] ?? TYPE_TONE.mese;
                                                    return (
                                                        <tr key={a.id} className={cn(paperTable.tr, a.type === 'push' && 'bg-[#FFFBEA]')}>
                                                            {editing ? (
                                                                <td className="w-[150px] px-3 py-2 align-top">
                                                                    <div className="flex flex-col gap-1">
                                                                        {a.type !== 'evento' && a.type !== 'mezzo' ? (
                                                                            <select aria-label={`Periodo: ${a.text}`} className={selectCls} value={a.period ?? ''}
                                                                                onChange={(e) => { const v = e.target.value || null; editAct(a.id, (x, pl) => { x.period = v; const k = pl.periods.find((q) => q.id === v)?.kind; if (k === 'push' && x.type === 'mese') x.type = 'push'; if (k === 'month' && x.type === 'push') x.type = 'mese'; }); }}>
                                                                                <option value="">Da definire</option>
                                                                                {plan.periods.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
                                                                            </select>
                                                                        ) : <span className="text-[12px] font-semibold">{p?.label ?? 'Da definire'}</span>}
                                                                        <DateCell label={`Dal: ${a.text}`} value={a.from} onCommit={(v) => editAct(a.id, (x) => { x.from = v; if (v && (!x.to || x.to < v)) x.to = v; })} />
                                                                        <DateCell label={`Al: ${a.text}`} value={a.to} onCommit={(v) => editAct(a.id, (x) => { x.to = v; })} />
                                                                    </div>
                                                                </td>
                                                            ) : (
                                                                <td className="px-5 py-2.5 align-top text-[13px]">
                                                                    <span className="block font-semibold">{a.from ? rangeLabel(a.from, a.to) : (p?.label ?? 'Da definire')}</span>
                                                                    {p?.kind === 'push' && <span className="text-[12px] text-[#8A6A00]">{p.label}</span>}
                                                                </td>
                                                            )}
                                                            <td className="px-5 py-2.5 align-top">
                                                                <span className="flex flex-wrap items-center gap-1.5">
                                                                    {editing && a.type === 'servizio' ? (
                                                                        <select aria-label={`Tipo di service: ${a.text}`} className={cn(selectCls, 'w-auto')} value={a.serviceType ?? ''} onChange={(e) => { const v = e.target.value; editAct(a.id, (x) => { x.serviceType = v; }); }}>
                                                                            {plan.serviceTypes.map((t2) => <option key={t2.id} value={t2.id}>{t2.label}</option>)}
                                                                        </select>
                                                                    ) : editing && a.type === 'mezzo' ? (
                                                                        <select aria-label={`Mezzo: ${a.text}`} className={cn(selectCls, 'w-auto')} value={a.medium ?? ''} onChange={(e) => { const v = e.target.value; editAct(a.id, (x) => { x.medium = v; }); }}>
                                                                            {(plan.offlineMedia ?? []).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                                                                        </select>
                                                                    ) : <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', tone.cls)}>{typeLabel(a, plan)}</span>}
                                                                    {mode === 'mese' && <span className="text-[12px] font-semibold text-[#77746B]">{itemsById.get(a.itemId)?.label}</span>}
                                                                    {editing && (
                                                                        <span className="ml-auto flex items-center gap-0.5">
                                                                            <button type="button" title="Duplica" aria-label={`Duplica: ${a.text}`} onClick={() => duplicate(a.id)} className="flex h-7 w-7 items-center justify-center rounded-full text-[#5A5850] hover:bg-[#F3F1EA]"><Copy className="h-3.5 w-3.5" /></button>
                                                                            <button type="button" title="Togli dal piano" aria-label={`Togli: ${a.text}`} onClick={() => remove(a.id)} className="flex h-7 w-7 items-center justify-center rounded-full text-[#C4442A] hover:bg-[#FBEFEC]"><Trash2 className="h-3.5 w-3.5" /></button>
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                {editing
                                                                    ? <div className="mt-1"><TextCell multiline label={`Testo dell'attività`} value={a.text} onCommit={(v) => editAct(a.id, (x) => { x.text = v || 'Attività'; })} /></div>
                                                                    : <span className="mt-0.5 block text-[13px] leading-snug">{a.text}</span>}
                                                            </td>
                                                            <td className="px-3 py-2 text-right align-top [font-variant-numeric:tabular-nums]" title={[`Online ${euro(b.online)}`, `Offline ${euro(b.offline)}`, channelsTip].filter(Boolean).join('\n')}>
                                                                {onBudget ? (
                                                                    <span className="flex items-center gap-1">
                                                                        <span className="relative flex-1">
                                                                            <NumberCell label={`Preventivo: ${a.text}`} value={Math.round(b.total)}
                                                                                onCommit={(v) => onBudget(a.id, v)}
                                                                                className={cn('pr-5 font-semibold', manual[a.id] !== undefined ? 'border-[#F5C400] bg-[#FFF6D1]' : '')} />
                                                                            <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-[#77746B]">€</span>
                                                                        </span>
                                                                        {manual[a.id] !== undefined && (
                                                                            <button type="button" onClick={() => onBudget(a.id, null)} title="Torna al valore calcolato"
                                                                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#8A6A00] hover:bg-[#FFF6D1]"><RotateCcw className="h-3.5 w-3.5" /></button>
                                                                        )}
                                                                    </span>
                                                                ) : <span className="block font-semibold">{euro(b.total)}</span>}
                                                                <span className="mt-1 block"><SplitBar online={b.online} offline={b.offline} max={rowMax} /></span>
                                                            </td>
                                                            {RESULT_FIELDS.map((f) => (
                                                                <td key={f} className="px-1.5 py-2 align-top">
                                                                    <NumberCell label={`${RESULT_LABEL[f]}: ${a.text}`} value={r[f] ?? null}
                                                                        placeholder={f === 'definitivo' && fromEvent != null ? String(Math.round(fromEvent)) : undefined}
                                                                        onCommit={(v) => onSave(a.id, f, v)} />
                                                                </td>
                                                            ))}
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </PaperSection>
                    {editing && mode === 'modello' && (
                        <button type="button" className={cn(paperBtn.secondary, 'self-start')} onClick={() => addActivity(itemId, null)}><Plus className="h-4 w-4" />Aggiungi attività senza data</button>
                    )}
                    <p className="text-[12px] text-[#77746B]">{editing ? 'Modifica come in un foglio: ogni campo si salva quando esci; le attività tolte si possono recuperare con «Annulla». Una nuova attività prende la sua parte del budget del modello. ' : ''}{onBudget ? 'Puoi cambiare il preventivo di ogni attività: il budget del modello resta quello dei Parametri e le altre attività si dividono il resto in proporzione (le righe scritte a mano sono gialle, ↺ le riporta al calcolo). ' : ''}I numeri si salvano quando esci dal campo. Passa sopra il preventivo per vedere la divisione tra i canali. Il definitivo degli eventi, se non lo scrivi, viene dal budget definitivo dell&apos;evento diviso tra le sue attività.</p>
                </div>
            </div>
        </div>
    );
}

/* ───────────── Eventi ───────────── */

function Eventi({ plan, comp, onEdit }: { plan: MarketingPlan; comp: PlanComputation; onEdit?: (mutate: (p: MarketingPlan) => void) => void }) {
    const [editing, setEditing] = React.useState(false);
    const rowsOf = (id: string) => plan.activities.filter((a) => a.eventId === id);
    const company = (id: string) => plan.companies.find((c) => c.id === id)?.name ?? id;
    const editEv = (id: string, fn: (e: PlanEvent) => void) => onEdit?.((p) => { const e = p.events.find((x) => x.id === id); if (e) fn(e); });
    const addEvent = () => onEdit?.((p) => {
        p.events.push({ id: `evento-${Date.now().toString(36)}`, name: 'Nuovo evento', from: null, to: null, company: p.companies[0]?.id ?? '', quota: 0, definitivo: null, dateStatus: 'Da confermare', attendance: '', source: '' });
    });
    const removeEvent = (id: string) => {
        const ev = plan.events.find((e) => e.id === id);
        const acts = plan.activities.filter((a) => a.eventId === id);
        if (!ev) return;
        onEdit?.((p) => { p.events = p.events.filter((e) => e.id !== id); p.activities = p.activities.filter((a) => a.eventId !== id); });
        toast(`Evento «${ev.name}» tolto${acts.length ? ` con le sue ${acts.length} attività` : ''}`, { action: { label: 'Annulla', onClick: () => onEdit?.((p) => { p.events.push(ev); p.activities.push(...acts); }) } });
    };
    // Mette l'evento su un modello: una riga «Evento» nel mese della sua data
    const addToModel = (eventId: string, itemId: string) => onEdit?.((p) => {
        const ev = p.events.find((e) => e.id === eventId);
        if (!ev || !itemId) return;
        const m = ev.from ? Number(ev.from.slice(5, 7)) : 0;
        const period = p.periods.find((x) => x.kind === 'month' && x.month === m)?.id ?? null;
        p.activities.push({ id: `${itemId}-n${Date.now().toString(36)}`, itemId, period, from: ev.from, to: ev.to, type: 'evento', eventId, text: `${ev.name}: presenza con ${p.items.find((i) => i.id === itemId)?.label ?? 'il modello'}` });
    });
    return (
        <PaperSection title="Eventi sul territorio" description={`${euro(comp.eventsTotal)} in tutto: ogni azienda divide la sua parte tra i suoi eventi secondo la quota, e ogni evento divide il suo budget tra le sue attività.`}
            actions={onEdit ? (
                <div className="flex gap-2">
                    {editing && <button type="button" className={paperBtn.secondary} onClick={addEvent}><Plus className="h-4 w-4" />Aggiungi evento</button>}
                    <button type="button" className={editing ? paperBtn.primary : paperBtn.secondary} onClick={() => setEditing((e) => !e)}><Pencil className="h-4 w-4" />{editing ? 'Fine modifiche' : 'Modifica eventi'}</button>
                </div>
            ) : undefined} flush>
            <div className="overflow-x-auto">
                <table className={cn(paperTable.table, 'min-w-[1000px]')}>
                    <thead><tr>
                        <th className={paperTable.th}>Evento</th>
                        <th className={paperTable.th}>Quando</th>
                        <th className={paperTable.th}>Chi partecipa</th>
                        <th className={cn(paperTable.th, 'text-right')}>Presenze</th>
                        <th className={cn(paperTable.th, 'text-right')}>Quota</th>
                        <th className={cn(paperTable.th, 'text-right')}>Preventivo</th>
                        <th className={cn(paperTable.th, 'text-right')}>Definitivo</th>
                        <th className={cn(paperTable.th, 'text-right')}>Attività</th>
                    </tr></thead>
                    <tbody>
                        {plan.events.map((e) => editing ? (
                            <tr key={e.id} className={paperTable.tr}>
                                <td className="min-w-[240px] px-3 py-2 align-top">
                                    <div className="flex flex-col gap-1">
                                        <TextCell label="Nome dell'evento" value={e.name} className="font-semibold" onCommit={(v) => editEv(e.id, (x) => { x.name = v || x.name; })} />
                                        <TextCell label="Fonte o note" value={e.source} placeholder="Fonte o note" onCommit={(v) => editEv(e.id, (x) => { x.source = v; })} />
                                        <div className="flex items-center gap-2">
                                            <select aria-label={`Aggiungi ${e.name} a un modello`} className={cn(selectCls, 'w-auto')} value="" onChange={(ev) => addToModel(e.id, ev.target.value)}>
                                                <option value="">+ Aggiungi a un modello…</option>
                                                {plan.items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                                            </select>
                                            <button type="button" className="text-[12px] text-[#C4442A] hover:underline" onClick={() => removeEvent(e.id)}>Togli evento</button>
                                        </div>
                                    </div>
                                </td>
                                <td className="w-[150px] px-3 py-2 align-top">
                                    <div className="flex flex-col gap-1">
                                        <DateCell label="Dal" value={e.from} onCommit={(v) => editEv(e.id, (x) => { x.from = v; if (v && (!x.to || x.to < v)) x.to = v; })} />
                                        <DateCell label="Al" value={e.to} onCommit={(v) => editEv(e.id, (x) => { x.to = v; })} />
                                        <TextCell label="Stato della data" value={e.dateStatus} onCommit={(v) => editEv(e.id, (x) => { x.dateStatus = v; })} />
                                    </div>
                                </td>
                                <td className="w-[150px] px-3 py-2 align-top">
                                    <select aria-label="Azienda" className={selectCls} value={e.company} onChange={(ev) => { const v = ev.target.value; editEv(e.id, (x) => { x.company = v; }); }}>
                                        {plan.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </td>
                                <td className="w-[110px] px-3 py-2 align-top"><TextCell label="Presenze" value={e.attendance} onCommit={(v) => editEv(e.id, (x) => { x.attendance = v; })} /></td>
                                <td className="w-[110px] px-3 py-2 align-top"><PctCell label={`Quota ${e.name}`} value={e.quota} onChange={(x) => editEv(e.id, (y) => { y.quota = x ?? 0; })} /></td>
                                <td className="px-5 py-2.5 text-right align-top [font-variant-numeric:tabular-nums] font-semibold">{euro(comp.eventBudget[e.id])}</td>
                                <td className="w-[130px] px-3 py-2 align-top"><NumberCell label={`Definitivo ${e.name}`} value={e.definitivo} placeholder="—" onCommit={(x) => editEv(e.id, (y) => { y.definitivo = x; })} /></td>
                                <td className="px-5 py-2.5 text-right align-top [font-variant-numeric:tabular-nums] text-[13px]">{rowsOf(e.id).length}</td>
                            </tr>
                        ) : (
                            <tr key={e.id} className={paperTable.tr}>
                                <td className="px-5 py-2.5">
                                    <span className="block font-semibold">{e.name}</span>
                                    {e.source && <span className="block max-w-[420px] truncate text-[12px] text-[#77746B]" title={e.source}>{e.source}</span>}
                                </td>
                                <td className="px-5 py-2.5 text-[13px]">
                                    <span className="block">{e.from ? rangeLabel(e.from, e.to) : 'data da trovare'}</span>
                                    <Pill tone={/conferm/i.test(e.dateStatus) && !/da conf/i.test(e.dateStatus) ? 'green' : 'yellow'}>{e.dateStatus || 'da confermare'}</Pill>
                                </td>
                                <td className="px-5 py-2.5 text-[13px]">{company(e.company)}</td>
                                <td className="px-5 py-2.5 text-right [font-variant-numeric:tabular-nums] text-[13px]">{/^\d+$/.test(e.attendance) ? int(Number(e.attendance)) : e.attendance || '—'}</td>
                                <td className="px-5 py-2.5 text-right [font-variant-numeric:tabular-nums] text-[13px]">{pct(e.quota, 1)}</td>
                                <td className="px-5 py-2.5 text-right [font-variant-numeric:tabular-nums] font-semibold">{euro(comp.eventBudget[e.id])}</td>
                                <td className="px-5 py-2.5 text-right [font-variant-numeric:tabular-nums]">{euro(e.definitivo)}</td>
                                <td className="px-5 py-2.5 text-right [font-variant-numeric:tabular-nums] text-[13px]">{rowsOf(e.id).length}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </PaperSection>
    );
}

/* ───────────── CSV ───────────── */

function downloadCsv(plan: MarketingPlan, comp: PlanComputation, results: Record<string, ActivityResult>) {
    const periods = new Map(plan.periods.map((p) => [p.id, p.label]));
    const items = new Map(plan.items.map((i) => [i.id, i]));
    const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const n2 = (v: number | null | undefined) => (typeof v === 'number' ? v.toFixed(2).replace('.', ',') : '');
    const head = ['Modello', 'Categoria', 'Periodo', 'Dal', 'Al', 'Tipo', 'Attività', 'Budget online', 'Budget offline', 'Budget preventivo', 'Budget definitivo', 'Lead', 'Appuntamenti', 'di cui da offline', 'Vendite', ...CHANNELS.map((c) => c.label), ...plan.companies.map((c) => `Budget ${c.name}`)];
    const lines = [head.map(esc).join(';')];
    for (const a of plan.activities) {
        const b = comp.activities[a.id];
        const r = results[a.id] ?? {};
        const it = items.get(a.itemId);
        lines.push([it?.label, it?.category, a.period ? periods.get(a.period) : 'Da definire', a.from, a.to, a.type, a.text,
            n2(b.online), n2(b.offline), n2(b.total), n2(rowDefinitivo(b, r)), r.lead, r.appuntamenti, r.daOffline, r.vendite,
            ...CHANNELS.map((c) => n2(b.channels[c.id])), ...plan.companies.map((c) => n2(b.companies[c.id] ?? 0))].map(esc).join(';'));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `piano-marketing-${plan.year}.csv`;
    link.click();
    URL.revokeObjectURL(url);
}
