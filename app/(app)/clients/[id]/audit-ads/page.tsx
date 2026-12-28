'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { Copy, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperEmpty, PaperSection, paperBtn, paperTable } from '@/components/paper';
import { BigScore, ControlRow, sortControls, when } from '@/components/audit/ui';
import { cn } from '@/lib/utils';
import type { AdsReport } from '@/lib/audit/ads';

type Saved = AdsReport & { id: string };
const eur = (n: number) => `${Math.round(n).toLocaleString('it-IT')} €`;
const PLAT = { google: 'Google Ads', meta: 'Meta', entrambi: 'Google e Meta' } as const;

/** Campagne → «Audit annunci»: salute di Google Ads e Meta, dove si spreca budget e le prime cose da fare. Sola lettura. */
export default function AuditAdsPage() {
    const { id } = useParams() as { id: string };
    const [audits, setAudits] = React.useState<Saved[] | null>(null);
    const [sel, setSel] = React.useState(0);
    const [days, setDays] = React.useState(30);
    const [running, setRunning] = React.useState(false);

    React.useEffect(() => {
        authFetch(`/api/clients/${id}/audit-ads`).then((r) => r.json()).then((b) => setAudits(b.audits ?? [])).catch(() => setAudits([]));
    }, [id]);

    const run = async () => {
        setRunning(true);
        try {
            const res = await authFetch(`/api/clients/${id}/audit-ads`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) });
            const b = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(b?.error || `Errore ${res.status}`);
            setAudits((a) => [b.audit, ...(a ?? [])]);
            setSel(0);
            toast.success('Audit pronto');
        } catch (e: any) { toast.error(e.message || 'Audit non riuscito'); } finally { setRunning(false); }
    };

    const a = audits?.[sel];
    const spend = (a?.platforms.google?.spend ?? 0) + (a?.platforms.meta?.spend ?? 0);

    return (
        <div className="flex flex-col gap-5">
            <PaperSection title="Audit annunci" description="Controlla Google Ads e Meta del cliente: misurazione delle conversioni, spreco, costi per risultato, CTR, quote di impression, frequenza. Non cambia niente sugli account e non tocca i budget."
                actions={
                    <div className="flex items-center gap-2">
                        <select className="rounded-full border border-[#DEDAD0] bg-white px-3 py-1.5 text-[13px] font-semibold" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Periodo" disabled={running}>
                            <option value={30}>Ultimi 30 giorni</option><option value={60}>Ultimi 60 giorni</option><option value={90}>Ultimi 90 giorni</option>
                        </select>
                        <button type="button" className={paperBtn.primary} onClick={run} disabled={running}>
                            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{running ? 'Leggo le campagne…' : a ? 'Rifai l\'audit' : 'Fai l\'audit'}
                        </button>
                    </div>
                }>
                {audits === null ? <p className="text-sm text-[#77746B]">Carico…</p> : !a ? (
                    <PaperEmpty>Nessun audit ancora. Ci mette meno di un minuto.</PaperEmpty>
                ) : (
                    <div className="flex flex-col gap-6">
                        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5A5850]">
                            <span>{when(a.ranAt)} · {a.ranBy} · ultimi {a.days} giorni · {eur(spend)} di spesa</span>
                            {audits.length > 1 && (
                                <select className="ml-auto rounded-[10px] border border-[#DEDAD0] bg-white px-2 py-1 text-[13px]" value={sel} onChange={(e) => setSel(Number(e.target.value))} aria-label="Audit precedenti">
                                    {audits.map((x, i) => <option key={x.id} value={i}>{when(x.ranAt)} · {x.days} gg</option>)}
                                </select>
                            )}
                        </div>
                        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                            <BigScore label="Salute complessiva" score={a.health.overall} sub="media pesata sulla spesa" />
                            {a.health.google && <BigScore label="Google Ads" score={a.health.google.score} sub={`${eur(a.platforms.google?.spend ?? 0)} · ${Math.round(a.platforms.google?.conversions ?? 0)} conversioni · verificato ${a.health.google.coverage}%`} />}
                            {a.health.meta && <BigScore label="Meta" score={a.health.meta.score} sub={`${eur(a.platforms.meta?.spend ?? 0)} · ${Math.round(a.platforms.meta?.results ?? 0)} risultati · verificato ${a.health.meta.coverage}%`} />}
                            <div className="flex flex-col gap-1">
                                <span className="text-[13px] font-semibold text-[#5A5850]">Spesa senza risultati</span>
                                <span className={cn('text-[44px] font-semibold leading-none tracking-tight', a.wasteTotal > 0 ? 'text-[#C4442A]' : 'text-[#1F8A5B]')}>{eur(a.wasteTotal)}</span>
                                <span className="text-[12px] text-[#77746B]">{spend > 0 ? `${Math.round((a.wasteTotal / spend) * 100)}% della spesa del periodo` : ''}</span>
                            </div>
                        </div>
                        {a.ai?.summary && <p className="max-w-4xl rounded-[12px] bg-[#FAF9F5] px-4 py-3 text-sm leading-relaxed">{a.ai.summary}</p>}
                        {a.errors.length > 0 && <p className="text-[13px] text-[#8A6A00]">{a.errors.join(' · ')}</p>}
                    </div>
                )}
            </PaperSection>

            {a?.ai && a.ai.actions.length > 0 && (
                <PaperSection title="Da fare per primo">
                    <ol className="flex list-decimal flex-col gap-3 pl-5">
                        {a.ai.actions.map((x) => (
                            <li key={x.title} className="text-sm">
                                <span className="font-semibold">{x.title}</span> <span className="text-[12px] text-[#77746B]">· {PLAT[x.platform]}</span>
                                <p className="text-[13px] text-[#5A5850]">{x.why}</p>
                            </li>
                        ))}
                    </ol>
                </PaperSection>
            )}

            {a && a.waste.length > 0 && (
                <PaperSection title="Dove si spreca" description="Campagne e ricerche su Google che spendono senza conversioni nel periodo, dalla più costosa" flush>
                    <div className="overflow-x-auto">
                        <table className={cn(paperTable.table, 'min-w-[640px]')}>
                            <thead><tr><th className={paperTable.th}>Cosa</th><th className={paperTable.th}>Dove</th><th className={cn(paperTable.th, 'text-right')}>Clic</th><th className={cn(paperTable.th, 'text-right')}>Spesa</th></tr></thead>
                            <tbody>
                                {a.waste.map((w, i) => (
                                    <tr key={i} className={paperTable.tr}>
                                        <td className="px-5 py-2.5 text-sm"><span className="font-semibold">{w.name}</span>{w.kind === 'termine' && <span className="block text-[12px] text-[#77746B]">ricerca · {w.campaign}</span>}</td>
                                        <td className="px-5 py-2.5 text-[13px] text-[#5A5850]">{w.platform === 'google' ? 'Google Ads' : 'Meta'} · {w.kind}</td>
                                        <td className="px-5 py-2.5 text-right text-[13px] [font-variant-numeric:tabular-nums]">{w.clicks}</td>
                                        <td className="px-5 py-2.5 text-right text-sm font-semibold [font-variant-numeric:tabular-nums]">{eur(w.spend)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </PaperSection>
            )}

            {a?.ai && a.ai.negatives.length > 0 && (
                <PaperSection title="Parole chiave negative proposte" description="Ricerche fuori tema che hanno speso senza conversioni: controllale e aggiungile su Google Ads (l'Hub non le aggiunge da solo)"
                    actions={<button type="button" className={paperBtn.secondary} onClick={() => { navigator.clipboard.writeText(a.ai!.negatives.join('\n')); toast.success('Copiate'); }}><Copy className="h-4 w-4" />Copia</button>}>
                    <div className="flex flex-wrap gap-2">{a.ai.negatives.map((x) => <span key={x} className="rounded-full bg-[#F3F1EA] px-3 py-1 text-[13px]">{x}</span>)}</div>
                </PaperSection>
            )}

            {a && (
                <PaperSection title="Controlli" description="Prima quelli da correggere, dal più grave" flush>
                    {(['google', 'meta'] as const).map((p) => {
                        const xs = sortControls(a.controls.filter((c) => c.platform === p));
                        if (!xs.length) return null;
                        return (
                            <div key={p} className="border-t border-[#ECE9E1] first:border-t-0">
                                <div className="bg-[#FAF9F5] px-5 py-2.5"><h3 className="text-sm font-semibold">{p === 'google' ? 'Google Ads' : 'Meta'}</h3></div>
                                <ul className="divide-y divide-[#ECE9E1]">{xs.map((c) => <ControlRow key={c.id} {...c} />)}</ul>
                            </div>
                        );
                    })}
                </PaperSection>
            )}
        </div>
    );
}
