'use client';

import React from 'react';
import { Spiega } from '@/components/spiega';
import { formatDelta, formatValue, type ClientMonthly, type KpiResult } from '@/lib/kpi-compute';
import type { WeekResult } from '@/lib/kpi-weekly';
import { cn } from '@/lib/utils';

/*
 * I KPI di un cliente come piccoli grafici affiancati (Andamento clienti e scheda cliente): per ogni KPI il valore del
 * mese, il confronto col mese prima e con l'anno prima, e una barra per settimana. Gialla = questa settimana,
 * grigia = la stessa settimana del mese prima. I dati inseriti a mano sono solo mensili: lì niente barre.
 */

const toneCls = (tone: string | undefined) => (tone === 'good' ? 'text-[#1F8A5B]' : tone === 'bad' ? 'text-[#C4442A]' : 'text-[#5F626B]');

export const weekDays = (w: Pick<WeekResult, 'dateFrom' | 'dateTo'>) => `${Number(w.dateFrom.slice(8, 10))}–${Number(w.dateTo.slice(8, 10))}`;

/** Le barre di un KPI: settimane con almeno un numero, altrimenti null (niente grafico). */
export function weeklySeries(weeks: WeekResult[] | undefined, kpiId: string): { label: string; cur: number | null; prev: number | null }[] | null {
    if (!weeks?.length) return null;
    const rows = weeks.map((w) => {
        const k = w.unavailable ? undefined : w.kpis.find((x) => x.id === kpiId);
        return { label: weekDays(w), cur: k?.value ?? null, prev: k?.previous ?? null };
    });
    return rows.some((r) => r.cur !== null || r.prev !== null) ? rows : null;
}

function Bars({ series }: { series: NonNullable<ReturnType<typeof weeklySeries>> }) {
    const max = Math.max(1, ...series.flatMap((s) => [s.cur ?? 0, s.prev ?? 0]));
    return (
        <div className="mt-2">
            <div className="flex h-16 items-end gap-2" aria-hidden="true">
                {series.map((s) => (
                    <div key={s.label} className="flex h-full flex-1 items-end justify-center gap-[2px]">
                        <span className="w-1/2 max-w-[14px] rounded-t-[3px]" style={{ height: `${((s.prev ?? 0) / max) * 100}%`, minHeight: s.prev ? 2 : 0, background: '#B9BBC2', opacity: 0.55 }} />
                        <span className="w-1/2 max-w-[14px] rounded-t-[3px]" style={{ height: `${((s.cur ?? 0) / max) * 100}%`, minHeight: s.cur ? 2 : 0, background: '#F5C518' }} />
                    </div>
                ))}
            </div>
            <div className="mt-1 flex gap-2 text-[10.5px] text-[#7E818A]">{series.map((s) => <span key={s.label} className="flex-1 text-center">{s.label}</span>)}</div>
        </div>
    );
}

export function KpiWeeklyCard({ k, weeks }: { k: KpiResult; weeks?: WeekResult[] }) {
    const series = weeklySeries(weeks, k.id);
    const label = k.value === null ? (k.missing ?? 'nessun dato') : null;
    const title = series ? series.map((s) => `${s.label}: ${s.cur === null ? '—' : formatValue(s.cur, k.unit)} (mese prima ${s.prev === null ? '—' : formatValue(s.prev, k.unit)})`).join('\n') : undefined;
    return (
        <div className="flex min-w-0 flex-col rounded-xl border border-[#DCD8CE] bg-white p-3.5" title={title}>
            <span className="flex min-w-0 items-center gap-1 text-[12.5px] text-[#5F626B]"><span className="truncate">{k.label}{k.kind === 'proxy' ? ' (stima)' : ''}</span><Spiega label={k.label} /></span>
            <span className="mt-1 text-[22px] font-semibold leading-none tracking-tight">{k.value === null ? '—' : formatValue(k.value, k.unit)}{k.kind === 'proxy' && <sup className="text-[#8A6A00]">*</sup>}</span>
            {label ? <span className="mt-1.5 text-xs text-[#7E818A]">{label}</span> : (
                <span className="mt-1.5 flex flex-wrap gap-x-2 text-xs">
                    <span className={cn('font-semibold', toneCls(k.vsPrev?.tone))}>{k.vsPrev ? `${formatDelta(k.vsPrev, k.unit)} sul mese prima` : 'nessun confronto'}</span>
                    {k.vsYoy && <span className={toneCls(k.vsYoy.tone)}>{formatDelta(k.vsYoy, k.unit)} sull&apos;anno</span>}
                </span>
            )}
            {series && <Bars series={series} />}
        </div>
    );
}

/** Tutti i KPI di una fotografia, con la legenda delle barre. */
export function KpiWeeklyGrid({ snap, className }: { snap: Pick<ClientMonthly, 'kpis' | 'weeks' | 'partial'>; className?: string }) {
    const hasBars = snap.kpis.some((k) => weeklySeries(snap.weeks, k.id));
    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {snap.kpis.map((k) => <KpiWeeklyCard key={k.id} k={k} weeks={snap.weeks} />)}
            </div>
            <p className="text-xs text-[#7E818A]">
                {hasBars && <><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#F5C518]" />settimane del mese · <span className="mx-1 inline-block h-2 w-2 rounded-sm bg-[#B9BBC2]" />stesse settimane del mese prima · </>}
                {snap.kpis.some((k) => k.kind === 'proxy') && '* stima di piattaforma, il dato reale non è inserito · '}
                {snap.partial ? `mese in corso: primi ${snap.partial.days} giorni · ` : ''}i dati inseriti a mano sono solo mensili.
            </p>
        </div>
    );
}
