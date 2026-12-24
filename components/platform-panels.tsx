'use client';

import React from 'react';
import { Spiega } from '@/components/spiega';
import { Loader2, RefreshCw } from 'lucide-react';
import { useMarketingReport, type MarketingReportState } from '@/hooks/use-marketing-report';
import { COST_KEYS, hasEnoughBase, PLATFORM_DEFS, type PlatformKey } from '@/lib/report-metrics';
import type { PlatformReport } from '@/lib/reporting';
import { cn } from '@/lib/utils';

/*
 * I numeri delle piattaforme di un cliente, disegnati dentro la scheda (sezioni Social e Sito): per ogni account
 * collegato le metriche degli ultimi 30 giorni con la variazione sui 30 prima e il grafico giorno per giorno della
 * metrica principale. Stesso report (e stessa cache) del resto della scheda: lib/reporting.ts.
 */

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';

function fmt(v: unknown, label: string, key: string): string {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    if (key === 'position' || key === 'review_average_rating_total') return v.toLocaleString('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    if (label.endsWith('%')) return `${v.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`;
    if (label.endsWith('€')) return `${v.toLocaleString('it-IT', { maximumFractionDigits: v >= 100 ? 0 : 2 })} €`;
    return v.toLocaleString('it-IT', { maximumFractionDigits: v >= 100 ? 0 : 1 });
}
const cleanLabel = (l: string) => l.replace(/ ?[€%]$/, '');

function Delta({ cur, prev, k, days = 30, neutral }: { cur: unknown; prev: Record<string, unknown> | undefined; k: string; days?: number; neutral?: boolean }) {
    const p = prev?.[k];
    if (typeof cur !== 'number' || typeof p !== 'number' || p === 0) return <span className="text-xs text-[#77746B]">—</span>;
    const d = ((cur - p) / p) * 100;
    const solid = hasEnoughBase(k, prev as any);
    const good = COST_KEYS.has(k) ? d < 0 : d > 0;
    const txt = `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toLocaleString('it-IT', { maximumFractionDigits: Math.abs(d) < 10 ? 1 : 0 })}%`;
    if (neutral) return <span className="text-xs text-[#77746B]" title={`rispetto ai ${days} giorni prima`}>{Math.abs(d) < 2 ? 'come prima' : txt} · prima {p.toLocaleString('it-IT', { maximumFractionDigits: p >= 100 ? 0 : 2 })}</span>;
    return <span className={cn('text-xs font-semibold', !solid || Math.abs(d) < 2 ? 'text-[#77746B]' : good ? 'text-[#1F8A5B]' : 'text-[#C4442A]')} title={solid ? `rispetto ai ${days} giorni prima (erano ${typeof p === 'number' ? p.toLocaleString('it-IT', { maximumFractionDigits: 2 }) : '—'})` : 'base troppo piccola per un giudizio'}>{txt}</span>;
}

type DayRow = Record<string, unknown> & { date: string };

/** Le righe per giorno del pannello: `daily` se c'è, altrimenti la serie di Meta/Google Ads (results = lead). */
function dayRows(p: PlatformReport): DayRow[] {
    if (p.daily?.length) return p.daily.map((r) => ({ ...r, date: String(r.date) }));
    return (p.series ?? []).map((d) => ({ date: d.date, spend: d.spend, leads: d.results, results: d.results, clicks: d.clicks, impressions: d.impressions }));
}

function Bars({ rows, k, unit }: { rows: DayRow[]; k: string; unit?: string }) {
    const days = rows.map((r) => ({ date: r.date, v: Number(r[k]) || 0 })).slice(-90);
    if (days.length < 5 || days.every((d) => d.v === 0)) return null;
    const max = Math.max(...days.map((d) => d.v), 1);
    const tot = days.reduce((s, d) => s + d.v, 0);
    const fmtV = (v: number) => (unit === 'euro' ? `${v.toLocaleString('it-IT', { maximumFractionDigits: v >= 100 ? 0 : 2 })} €` : v.toLocaleString('it-IT', { maximumFractionDigits: 1 }));
    const best = days.reduce((a, d) => (d.v > a.v ? d : a), days[0]);
    const dl = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    return (
        <div className="mt-3 flex flex-col gap-1">
            <div className="flex h-20 items-end gap-[2px]" role="img" aria-label={`Andamento giorno per giorno: picco ${fmtV(best.v)} il ${dl(best.date)}`}>
                {days.map((d) => <span key={d.date} title={`${dl(d.date)}: ${fmtV(d.v)}`} className="flex-1 rounded-t-[2px] bg-[#FFD21F] hover:bg-[#F5C400]" style={{ height: `${Math.max(2, (d.v / max) * 100)}%` }} />)}
            </div>
            <div className="flex justify-between text-[11px] tabular-nums text-[#77746B]">
                <span>{dl(days[0].date)}</span>
                <span>picco {fmtV(best.v)} il {dl(best.date)} · media {fmtV(tot / days.length)} al giorno</span>
                <span>{dl(days[days.length - 1].date)}</span>
            </div>
        </div>
    );
}

const eur = (v: number) => `${v.toLocaleString('it-IT', { maximumFractionDigits: v >= 100 ? 0 : 2 })} €`;

/** Meta Ads: le campagne del periodo, dalla più costosa, con spesa, lead e costo per lead. */
function Campagne({ list }: { list: NonNullable<PlatformReport['campaigns']> }) {
    const [all, setAll] = React.useState(false);
    const shown = all ? list : list.slice(0, 6);
    const max = Math.max(1, ...list.map((c) => c.spend));
    return (
        <div className="mt-4 border-t border-[#ECE9E1] pt-3">
            <p className="mb-2 text-xs font-semibold text-[#5A5850]">Campagne del periodo</p>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-[13px]">
                    <thead><tr className="text-left text-[11px] text-[#77746B]">
                        <th className="pb-1.5 font-medium">Campagna</th><th className="pb-1.5 text-right font-medium">Spesa</th><th className="pb-1.5 text-right font-medium">Lead</th><th className="pb-1.5 text-right font-medium">Costo per lead</th><th className="pb-1.5 text-right font-medium">Click</th>
                    </tr></thead>
                    <tbody>
                        {shown.map((c) => (
                            <tr key={c.name} className="border-t border-[#F3F1EA]">
                                <td className="max-w-[260px] py-1.5 pr-3">
                                    <span className="block truncate" title={c.name}>{c.name}</span>
                                    <span className="mt-1 block h-1 rounded-full bg-[#ECE9E1]"><span className="block h-full rounded-full bg-[#FFD21F]" style={{ width: `${(c.spend / max) * 100}%` }} /></span>
                                </td>
                                <td className="py-1.5 text-right tabular-nums">{eur(c.spend)}</td>
                                <td className="py-1.5 text-right tabular-nums font-semibold">{c.leads ? c.leads.toLocaleString('it-IT') : '—'}</td>
                                <td className="py-1.5 text-right tabular-nums">{c.leads ? eur(c.spend / c.leads) : '—'}</td>
                                <td className="py-1.5 text-right tabular-nums text-[#5A5850]">{c.clicks ? c.clicks.toLocaleString('it-IT') : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {list.length > 6 && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs font-semibold text-[#8A6A00] hover:underline">{all ? 'Mostra meno' : `Mostra tutte le ${list.length} campagne`}</button>}
        </div>
    );
}

function Panel({ p, days, forClient }: { p: PlatformReport; days: number; forClient?: boolean }) {
    const def = PLATFORM_DEFS[p.platform];
    const cur = p.rows?.[0] ?? {};
    const prev = p.previousRows?.[0];
    // Al cliente non si mostrano voci sempre a zero (es. «Revenue 0 €» per chi non vende online).
    const metrics = def.metrics.filter((m) => typeof cur[m.key] === 'number' && !(forClient && cur[m.key] === 0 && !prev?.[m.key])).slice(0, 8);
    const rows = dayRows(p);
    const charts = (def.chart ?? []).filter((c) => !c.stock && rows.some((r) => Number(r[c.key]) > 0));
    const [chartKey, setChartKey] = React.useState<string | undefined>(undefined);
    const chart = charts.find((c) => c.key === chartKey) ?? charts[0];
    return (
        <section aria-label={def.label} className={cn(card, 'flex flex-col p-5')}>
            <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[15px] font-semibold">{def.label.replace(/ \(.*\)$/, '')}{p.accountLabel && <span className="ml-2 text-xs font-medium text-[#77746B]">{p.accountLabel}</span>}</h3>
                <span className="text-xs text-[#77746B]">ultimi {days} giorni</span>
            </div>
            {p.error && !metrics.length ? <p className={cn('mt-3 text-sm', forClient ? 'text-[#5A5850]' : 'text-[#C4442A]')}>{forClient ? 'Dati non disponibili al momento: riprova più tardi.' : `Non risponde: ${p.error.slice(0, 120)}`}</p> : (
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                    {metrics.map((m) => (
                        <div key={m.key} className="flex min-w-0 flex-col">
                            <span className="flex min-w-0 items-center gap-1 text-xs text-[#77746B]"><span className="truncate">{cleanLabel(m.label)}</span><Spiega label={m.label} /></span>
                            <span className="text-[20px] font-semibold leading-tight tracking-tight">{fmt(cur[m.key], m.label, m.key)}</span>
                            <Delta cur={cur[m.key]} prev={prev as any} k={m.key} days={days} neutral={forClient} />
                        </div>
                    ))}
                    {metrics.length === 0 && <p className="col-span-full text-sm text-[#77746B]">Nessun dato nel periodo.</p>}
                </div>
            )}
            {chart && (
                <div className="mt-4 border-t border-[#ECE9E1] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#5A5850]">{chart.label}, giorno per giorno</span>
                        {charts.length > 1 && (
                            <div className="inline-flex flex-wrap gap-1" role="group" aria-label="Metrica del grafico">
                                {charts.map((c) => (
                                    <button key={c.key} type="button" aria-pressed={c.key === chart.key} onClick={() => setChartKey(c.key)}
                                        className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', c.key === chart.key ? 'bg-[#0F0F0D] text-white' : 'bg-[#F3F1EA] text-[#5A5850] hover:text-[#0F0F0D]')}>{c.label}</button>
                                ))}
                            </div>
                        )}
                    </div>
                    <Bars rows={rows} k={chart.key} unit={(chart as { unit?: string }).unit} />
                </div>
            )}
            {p.platform === 'facebook' && (p.campaigns?.length ?? 0) > 0 && <Campagne list={p.campaigns!} />}
        </section>
    );
}

/**
 * `report` e `days` servono quando il report è già caricato fuori (area cliente, con il suo periodo): allora qui non si
 * rilegge. `forClient`: niente elenco «Non collegati» e niente messaggi tecnici di errore.
 */
export function PlatformPanels({ clientId, platforms, notConnectedHint, report: given, days = 30, forClient }: { clientId: string; platforms: PlatformKey[]; notConnectedHint?: React.ReactNode; report?: MarketingReportState; days?: number; forClient?: boolean }) {
    const own = useMarketingReport(clientId, 30, 'prev_period', !given);
    const report = given ?? own;
    const list = (report.platforms ?? []).filter((p) => platforms.includes(p.platform));
    const shown = list.filter((p) => p.connected || (p.rows?.length ?? 0) > 0 || p.error);
    const missing = platforms.filter((k) => !list.some((p) => p.platform === k && (p.connected || p.rows?.length)));
    const ordered = platforms.flatMap((k) => shown.filter((p) => p.platform === k))
        // Al cliente non si mostra un riquadro vuoto (es. una sede senza dati nel periodo, con il codice al posto del nome)
        .filter((p) => !forClient || p.error || Object.values(p.rows?.[0] ?? {}).some((v) => typeof v === 'number' && v !== 0));

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#77746B]">
                {report.loading ? <span className="flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" />{report.progress ? `Leggo ${report.progress.label || 'le piattaforme'} (${report.progress.done}/${report.progress.total})…` : 'Leggo le piattaforme…'}</span>
                    : report.computedAt && <span>Dati aggiornati {new Date(report.computedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
                {!report.loading && !forClient && <button type="button" onClick={() => report.reload(true)} className="inline-flex items-center gap-1 font-semibold text-[#8A6A00] hover:underline"><RefreshCw className="h-3 w-3" />Aggiorna</button>}
                {report.error && <span className={forClient ? 'text-[#5A5850]' : 'text-[#C4442A]'}>{forClient ? 'Alcuni dati non sono disponibili al momento.' : report.error}</span>}
            </div>
            {!report.loading && ordered.length === 0 && <p className={cn(card, 'p-5 text-sm text-[#5A5850]')}>{forClient ? 'Nessun dato da mostrare per questo periodo.' : 'Nessuna di queste piattaforme è collegata.'}</p>}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {ordered.map((p, i) => <Panel key={`${p.platform}-${p.accountLabel ?? i}`} p={p} days={days} forClient={forClient} />)}
            </div>
            {!report.loading && !forClient && missing.length > 0 && (
                <p className="text-[13px] text-[#77746B]">Non collegati: {missing.map((k) => PLATFORM_DEFS[k].label.replace(/ \(.*\)$/, '')).join(', ')}.{notConnectedHint ? <> {notConnectedHint}</> : null}</p>
            )}
        </div>
    );
}
