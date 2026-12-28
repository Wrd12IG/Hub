'use client';

import React from 'react';
import { CheckCircle2, CircleHelp, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ControlStatus, Severity } from '@/lib/audit/seo-geo';

/* Pezzi comuni degli audit (SEO e AI, annunci): voto grande, barra di categoria, riga di controllo. */

export function scoreTone(score: number | null): { text: string; bg: string; label: string } {
    if (score === null) return { text: 'text-[#77746B]', bg: 'bg-[#ECE9E1]', label: 'Non valutabile' };
    if (score >= 75) return { text: 'text-[#1F8A5B]', bg: 'bg-[#1F8A5B]', label: 'Buono' };
    if (score >= 50) return { text: 'text-[#8A6A00]', bg: 'bg-[#F5C400]', label: 'Da migliorare' };
    return { text: 'text-[#C4442A]', bg: 'bg-[#C4442A]', label: 'Critico' };
}

export function BigScore({ label, score, sub }: { label: string; score: number | null; sub?: React.ReactNode }) {
    const t = scoreTone(score);
    return (
        <div className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold text-[#5A5850]">{label}</span>
            <span className="flex items-baseline gap-1.5">
                <span className={cn('text-[44px] font-semibold leading-none tracking-tight', t.text)}>{score ?? '—'}</span>
                {score !== null && <span className="text-sm text-[#77746B]">/100</span>}
            </span>
            <span className={cn('text-[13px] font-semibold', t.text)}>{t.label}</span>
            {sub && <span className="text-[12px] text-[#77746B]">{sub}</span>}
        </div>
    );
}

export function CategoryBar({ label, score, why }: { label: string; score: number | null; why?: string }) {
    const t = scoreTone(score);
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-semibold text-[#0F0F0D]">{label}</span>
                <span className={cn('font-semibold [font-variant-numeric:tabular-nums]', t.text)}>{score ?? '—'}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#ECE9E1]"><div className={cn('h-full rounded-full', t.bg)} style={{ width: `${score ?? 0}%` }} /></div>
            {why && <p className="text-[12px] leading-snug text-[#5A5850]">{why}</p>}
        </div>
    );
}

const SEV: Record<Severity, { label: string; cls: string }> = {
    critical: { label: 'Critico', cls: 'bg-[#FBE7E2] text-[#C4442A]' },
    high: { label: 'Alto', cls: 'bg-[#FFF6D1] text-[#8A6A00]' },
    medium: { label: 'Medio', cls: 'bg-[#F3F1EA] text-[#5A5850]' },
};

export function SeverityChip({ severity }: { severity: Severity }) {
    return <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', SEV[severity].cls)}>{SEV[severity].label}</span>;
}

export function StatusIcon({ status }: { status: ControlStatus }) {
    if (status === 'pass') return <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1F8A5B]" aria-label="Superato" />;
    if (status === 'fail') return <XCircle className="h-4 w-4 shrink-0 text-[#C4442A]" aria-label="Da correggere" />;
    return <CircleHelp className="h-4 w-4 shrink-0 text-[#77746B]" aria-label="Non verificabile" />;
}

export function ControlRow({ status, severity, title, detail, fix }: { status: ControlStatus; severity: Severity; title: string; detail: string; fix?: string }) {
    return (
        <li className="flex gap-3 px-5 py-3">
            <span className="pt-0.5"><StatusIcon status={status} /></span>
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F0F0D]">{title}</span>
                    {status === 'fail' && <SeverityChip severity={severity} />}
                </div>
                <p className="text-[13px] text-[#5A5850]">{detail}</p>
                {status === 'fail' && fix && <p className="mt-0.5 text-[13px] text-[#0F0F0D]"><span className="font-semibold">Cosa fare: </span>{fix}</p>}
            </div>
        </li>
    );
}

const ORDER: Record<ControlStatus, number> = { fail: 0, unknown: 1, pass: 2 };
const SORD: Record<Severity, number> = { critical: 0, high: 1, medium: 2 };
export function sortControls<T extends { status: ControlStatus; severity: Severity }>(xs: T[]): T[] {
    return [...xs].sort((a, b) => ORDER[a.status] - ORDER[b.status] || SORD[a.severity] - SORD[b.severity]);
}

export function when(iso: string): string {
    return new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
