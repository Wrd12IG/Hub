'use client';

import React from 'react';
import { cn } from '@/lib/utils';

/* Pezzi piccoli del piano marketing: formati e campi numerici. */

const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const euro = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? eur0.format(Math.round(n)) : '—');
export const int = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('it-IT') : '—');
export const pct = (f: number | null | undefined, digits = 1) =>
    typeof f === 'number' && Number.isFinite(f) ? `${(f * 100).toLocaleString('it-IT', { maximumFractionDigits: digits })}%` : '—';
export const dayLabel = (iso: string | null | undefined) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '');
export function rangeLabel(from: string | null, to: string | null): string {
    if (!from) return '';
    if (!to || to === from) return dayLabel(from);
    return `${dayLabel(from)} – ${dayLabel(to)}`;
}

const inputCls = 'h-8 w-full rounded-lg border border-[#DEDAD0] bg-white px-2 text-right text-[13px] [font-variant-numeric:tabular-nums] text-[#0F0F0D] placeholder:text-[#B8B5AC] focus:border-[#0F0F0D] focus:outline-none disabled:bg-[#FAF9F5] disabled:text-[#77746B]';

/** Un numero che si salva quando esci dal campo. Vuoto = null. */
export function NumberCell({ value, onCommit, placeholder, disabled, label, step, className }: {
    value: number | null | undefined; onCommit: (v: number | null) => void; placeholder?: string; disabled?: boolean; label: string; step?: number; className?: string;
}) {
    const [text, setText] = React.useState(value == null ? '' : String(value));
    React.useEffect(() => { setText(value == null ? '' : String(value)); }, [value]);
    const commit = () => {
        const t = text.trim().replace(',', '.');
        const v = t === '' ? null : Number(t);
        if (v !== null && !Number.isFinite(v)) { setText(value == null ? '' : String(value)); return; }
        if (v === (value ?? null)) return;
        onCommit(v);
    };
    return (
        <input type="text" inputMode="decimal" aria-label={label} value={text} placeholder={placeholder} disabled={disabled} step={step}
            onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className={cn(inputCls, className)} />
    );
}

/** Una percentuale: si scrive 15 per il 15%, si salva 0,15. `nullable`: vuoto = calcolata dal piano. */
export function PctCell({ value, onChange, label, nullable, placeholder, className }: {
    value: number | null | undefined; onChange: (v: number | null) => void; label: string; nullable?: boolean; placeholder?: string; className?: string;
}) {
    const shown = value == null ? null : Math.round(value * 100 * 10000) / 10000;
    return (
        <div className={cn('relative', className)}>
            <NumberCell value={shown} label={label} placeholder={placeholder}
                onCommit={(v) => onChange(v === null ? (nullable ? null : 0) : v / 100)} className="pr-6" />
            <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-[#77746B]">%</span>
        </div>
    );
}

export function Pill({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'yellow' | 'green' | 'red' | 'dark' }) {
    const cls = {
        neutral: 'bg-[#F3F1EA] text-[#5A5850]',
        yellow: 'bg-[#FFF6D1] text-[#8A6A00]',
        green: 'bg-[#E3F3EA] text-[#1F8A5B]',
        red: 'bg-[#FBEFEC] text-[#C4442A]',
        dark: 'bg-[#0F0F0D] text-white',
    }[tone];
    return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', cls)}>{children}</span>;
}

/** Una barra orizzontale sottile per confrontare importi. */
export function Bar({ value, max }: { value: number; max: number }) {
    const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
    return <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[#ECE9E1]"><span className="block h-full rounded-full bg-[#0F0F0D]" style={{ width: `${w}%` }} /></span>;
}

/** La foto del modello (dal foglio o caricata), o un riquadro con le iniziali. */
export function ModelPhoto({ src, label, className }: { src?: string | null; label: string; className?: string }) {
    // eslint-disable-next-line @next/next/no-img-element -- foto piccole, già ottimizzate (webp) o da Firebase Storage
    if (src) return <img src={src} alt={label} loading="lazy" className={cn('object-contain', className)} />;
    const initials = label.replace(/^(Toyota|Lexus|Service:|Usato:)\s*/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    return <span aria-hidden className={cn('flex items-center justify-center rounded-lg bg-[#F3F1EA] text-[13px] font-semibold text-[#77746B]', className)}>{initials}</span>;
}


/** Un testo che si salva quando esci dal campo (Invio salva; su più righe Invio va a capo, Ctrl/⌘+Invio salva). */
export function TextCell({ value, onCommit, label, multiline, className, placeholder }: {
    value: string; onCommit: (v: string) => void; label: string; multiline?: boolean; className?: string; placeholder?: string;
}) {
    const [text, setText] = React.useState(value);
    React.useEffect(() => { setText(value); }, [value]);
    const commit = () => { const t = text.trim(); if (t !== value) onCommit(t); };
    const cls = cn('w-full rounded-lg border border-[#DEDAD0] bg-white px-2 py-1 text-[13px] text-[#0F0F0D] focus:border-[#0F0F0D] focus:outline-none', className);
    if (multiline) {
        return <textarea aria-label={label} value={text} rows={2} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur(); }} className={cn(cls, 'resize-y leading-snug')} />;
    }
    return <input type="text" aria-label={label} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} className={cn(cls, 'h-8')} />;
}

/** Una data (vuota = nessuna data). */
export function DateCell({ value, onCommit, label }: { value: string | null; onCommit: (v: string | null) => void; label: string }) {
    return (
        <input type="date" aria-label={label} value={value ?? ''} onChange={(e) => onCommit(e.target.value || null)}
            className="h-8 w-full rounded-lg border border-[#DEDAD0] bg-white px-1.5 text-[12px] text-[#0F0F0D] focus:border-[#0F0F0D] focus:outline-none" />
    );
}

export const selectCls = 'h-8 w-full rounded-lg border border-[#DEDAD0] bg-white px-1.5 text-[12px] text-[#0F0F0D] focus:border-[#0F0F0D] focus:outline-none';
