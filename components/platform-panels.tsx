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

function Bars({ p, k }: { p: PlatformReport; k: string }) {
    const days = (p.daily ?? []).map((r) => ({ date: String(r.date), v: Number(r[k]) || 0 })).slice(-30);
    if (days.length < 5 || days.every((d) => d.v === 0)) return null;
    const max = Math.max(...days.map((d) => d.v), 1);
    return (
        <div className="mt-3 flex h-14 items-end gap-[2px]" aria-hidden="true">
            {days.map((d) => <span key={d.date} title={`${d.date}: ${d.v.toLocaleString('it-IT')}`} className="flex-1 rounded-t-[2px] bg-[#FFD21F]" style={{ height: `${Math.max(2, (d.v / max) * 100)}%`, opacity: 0.85 }} />)}
        </div>
    );
}

function Panel({ p, days, forClient }: { p: PlatformReport; days: number; forClient?: boolean }) {
    const def = PLATFORM_DEFS[p.platform];
    const cur = p.rows?.[0] ?? {};
    const prev = p.previousRows?.[0];
    // Al cliente non si mostrano voci sempre a zero (es. «Revenue 0 €» per chi non vende online).
    const metrics = def.metrics.filter((m) => typeof cur[m.key] === 'number' && !(forClient && cur[m.key] === 0 && !prev?.[m.key])).slice(0, 4);
    const chartKey = def.chart?.find((c) => !c.stock && (p.daily ?? []).some((r) => Number(r[c.key]) > 0))?.key;
    const chartLabel = def.chart?.find((c) => c.key === chartKey)?.label;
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
            {chartKey && <><Bars p={p} k={chartKey} /><span className="mt-1 text-[11px] text-[#77746B]">{chartLabel}, giorno per giorno</span></>}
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
    const ordered = platforms.flatMap((k) => shown.filter((p) => p.platform === k));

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
