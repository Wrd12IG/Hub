'use client';

import React from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperSection, paperBtn, paperTable } from '@/components/paper';
import { cn } from '@/lib/utils';
import { applyProposal, type Proposal, type ProposalFocus, type ProposalRow, type RowsProposal } from '@/lib/marketing-plan/ai';
import type { MarketingPlan } from '@/lib/marketing-plan/types';
import { pct } from './ui';

/*
 * «Proponi con l'AI» nei Parametri del piano: Claude propone quote dei modelli e pesi dei mesi con il motivo; lo staff
 * spunta le proposte che vuole e le applica ai parametri (il piano si ricalcola sotto), poi salva con «Salva».
 */

export function ProponiAI({ clientId, plan, onApply }: { clientId: string; plan: MarketingPlan; onApply: (p: MarketingPlan) => void }) {
    const [open, setOpen] = React.useState(false);
    const [focus, setFocus] = React.useState<ProposalFocus[]>(['items', 'months']);
    const [notes, setNotes] = React.useState('');
    const [web, setWeb] = React.useState(false);
    const [loading, setLoading] = React.useState(false);
    const [proposal, setProposal] = React.useState<Proposal | null>(null);
    const [usedLeads, setUsedLeads] = React.useState(0);
    const [selected, setSelected] = React.useState<Set<string>>(new Set());

    const ask = async () => {
        setLoading(true);
        setProposal(null);
        try {
            const res = await authFetch(`/api/clients/${clientId}/marketing-plan/propose`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year: plan.year, focus, notes, webSearch: web, plan }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `Errore ${res.status}`);
            const p: Proposal = body.proposal;
            setProposal(p);
            setUsedLeads(body.usedLeads ?? 0);
            setSelected(new Set([...p.items.flatMap((v) => v.rows.map((r) => `item:${r.id}`)), ...p.months.map((r) => `month:${r.id}`)]));
        } catch (e: any) { toast.error(e.message || 'Proposta non riuscita'); } finally { setLoading(false); }
    };

    const toggle = (key: string) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
    const apply = () => {
        if (!proposal) return;
        onApply(applyProposal(plan, proposal, selected));
        toast.success('Proposte applicate ai parametri: controlla i numeri e premi «Salva»');
        setProposal(null);
        setOpen(false);
    };

    if (!open) {
        return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#F5C400] bg-[#FFF6D1] px-5 py-4">
                <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-[#8A6A00]" />Proponi con l&apos;AI</p>
                    <p className="text-[13px] text-[#5A5850]">Una prima divisione delle quote dei modelli e dei pesi dei mesi, con il motivo di ogni numero. Scegli tu cosa applicare.</p>
                </div>
                <button type="button" className={paperBtn.primary} onClick={() => setOpen(true)}><Sparkles className="h-4 w-4" />Chiedi una proposta</button>
            </div>
        );
    }

    return (
        <PaperSection title="Proponi con l'AI" description="L'AI guarda modelli, buyer persona, lanci, eventi, storico di lead e vendite del concessionario e le tue note. Non salva niente da sola."
            actions={<button type="button" className={paperBtn.icon} aria-label="Chiudi" onClick={() => { setOpen(false); setProposal(null); }}><X className="h-4 w-4" /></button>}>
            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-4 text-sm">
                    {([['items', 'Quote dei modelli'], ['months', 'Pesi dei mesi']] as const).map(([k, l]) => (
                        <label key={k} className="flex items-center gap-2">
                            <input type="checkbox" checked={focus.includes(k)} onChange={(e) => setFocus((f) => (e.target.checked ? [...f, k] : f.filter((x) => x !== k)))} className="h-4 w-4 accent-[#0F0F0D]" />{l}
                        </label>
                    ))}
                    <label className="flex items-center gap-2 text-[#5A5850]" title="Più lenta: cerca lanci e andamento del mercato 2027">
                        <input type="checkbox" checked={web} onChange={(e) => setWeb(e.target.checked)} className="h-4 w-4 accent-[#0F0F0D]" />Cerca anche sul web (più lenta)
                    </label>
                </div>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                    Cosa deve sapere l&apos;AI
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000}
                        placeholder="Es. obiettivi 2027, modelli su cui spingere o da tenere bassi, venduto dell'anno scorso per modello, periodi in cui il salone è chiuso…"
                        className="rounded-[10px] border border-[#DEDAD0] bg-white px-3 py-2 text-[13px] font-normal focus:border-[#0F0F0D] focus:outline-none" />
                </label>
                <div>
                    <button type="button" className={paperBtn.primary} onClick={ask} disabled={loading || focus.length === 0}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{loading ? 'Sto preparando la proposta… (fino a un minuto)' : proposal ? 'Chiedi di nuovo' : 'Proponi'}
                    </button>
                </div>

                {proposal && (
                    <div className="flex flex-col gap-4 border-t border-[#ECE9E1] pt-4">
                        {proposal.summary && <p className="max-w-4xl text-sm leading-relaxed">{proposal.summary}</p>}
                        <p className="text-[12px] text-[#77746B]">{usedLeads ? `Ha usato ${usedLeads} mesi di storico lead e vendite.` : 'Nessuno storico di lead e vendite disponibile per questo concessionario.'}</p>
                        {proposal.warnings.length > 0 && (
                            <ul className="flex flex-col gap-1 rounded-[10px] bg-[#FFF6D1] px-4 py-3 text-[13px] text-[#0F0F0D]">
                                {proposal.warnings.map((w) => <li key={w}>· {w}</li>)}
                            </ul>
                        )}
                        {proposal.items.map((v) => <Tabella key={v.voce} title={`Quote dei modelli · ${v.label}`} rows={v.rows} prefix="item" selected={selected} toggle={toggle} />)}
                        {proposal.months.length > 0 && <Tabella title="Pesi dei mesi" rows={proposal.months} prefix="month" selected={selected} toggle={toggle} />}
                        <div className="flex flex-wrap items-center gap-2">
                            <button type="button" className={paperBtn.primary} onClick={apply} disabled={selected.size === 0}>Applica {selected.size} proposte</button>
                            <button type="button" className={paperBtn.secondary} onClick={() => setProposal(null)}>Scarta</button>
                            <span className="text-[12px] text-[#77746B]">Applicare cambia i parametri qui sotto; il piano si salva solo con «Salva».</span>
                        </div>
                    </div>
                )}
            </div>
        </PaperSection>
    );
}

function Tabella({ title, rows, prefix, selected, toggle }: { title: string; rows: ProposalRow[]; prefix: string; selected: Set<string>; toggle: (k: string) => void }) {
    const all = rows.every((r) => selected.has(`${prefix}:${r.id}`));
    return (
        <div className="overflow-x-auto rounded-[12px] border border-[#ECE9E1]">
            <table className={cn(paperTable.table, 'min-w-[720px]')}>
                <thead><tr>
                    <th className={cn(paperTable.th, 'w-10')}>
                        <input type="checkbox" aria-label={`Tutte: ${title}`} checked={all} onChange={() => rows.forEach((r) => { const k = `${prefix}:${r.id}`; if (all === selected.has(k)) toggle(k); })} className="h-4 w-4 accent-[#0F0F0D]" />
                    </th>
                    <th className={paperTable.th}>{title}</th>
                    <th className={cn(paperTable.th, 'text-right')}>Ora</th>
                    <th className={cn(paperTable.th, 'text-right')}>Proposta</th>
                    <th className={paperTable.th}>Perché</th>
                </tr></thead>
                <tbody>
                    {rows.map((r) => {
                        const k = `${prefix}:${r.id}`;
                        const d = r.proposed - r.current;
                        return (
                            <tr key={r.id} className={paperTable.tr}>
                                <td className="px-5 py-2"><input type="checkbox" aria-label={r.label} checked={selected.has(k)} onChange={() => toggle(k)} className="h-4 w-4 accent-[#0F0F0D]" /></td>
                                <td className="px-5 py-2 text-[13px] font-semibold">{r.label}</td>
                                <td className="px-5 py-2 text-right [font-variant-numeric:tabular-nums] text-[13px] text-[#77746B]">{pct(r.current, 1)}</td>
                                <td className="px-5 py-2 text-right [font-variant-numeric:tabular-nums] text-[13px]">
                                    <span className="font-semibold">{pct(r.proposed, 1)}</span>
                                    {Math.abs(d) >= 0.0005 && <span className={cn('ml-1.5 text-[12px]', d > 0 ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>{d > 0 ? '+' : ''}{(d * 100).toFixed(1).replace('.', ',')}</span>}
                                </td>
                                <td className="px-5 py-2 text-[13px] text-[#5A5850]">{r.reason}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

/** «Proponi i preventivi con l'AI» di un modello: righe Ora → Proposta con il motivo, si applicano come preventivi scritti. */
export function ProponiPreventivi({ clientId, plan, itemId, onApply, onClose }: {
    clientId: string; plan: MarketingPlan; itemId: string; onApply: (values: Record<string, number>) => void; onClose: () => void;
}) {
    const [notes, setNotes] = React.useState('');
    const [loading, setLoading] = React.useState(false);
    const [res, setRes] = React.useState<RowsProposal | null>(null);
    const [selected, setSelected] = React.useState<Set<string>>(new Set());
    const ask = async () => {
        setLoading(true);
        setRes(null);
        try {
            const r = await authFetch(`/api/clients/${clientId}/marketing-plan/propose`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year: plan.year, itemId, notes, plan }),
            });
            const body = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(body?.error || `Errore ${r.status}`);
            setRes(body.rows);
            setSelected(new Set((body.rows as RowsProposal).rows.map((x) => x.id)));
        } catch (e: any) { toast.error(e.message || 'Proposta non riuscita'); } finally { setLoading(false); }
    };
    const euro = (n: number) => `${Math.round(n).toLocaleString('it-IT')} €`;
    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
                <p className="text-[13px] text-[#5A5850]">L&apos;AI ridivide il budget del modello tra le sue attività (eventi esclusi), anche quelle oggi a 0 €. Il totale non cambia.</p>
                <button type="button" className={paperBtn.icon} aria-label="Chiudi" onClick={onClose}><X className="h-4 w-4" /></button>
            </div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000}
                placeholder="Facoltativo: cosa deve sapere (es. spingere marzo, la presentazione si fa a giugno, niente radio…)"
                className="rounded-[10px] border border-[#DEDAD0] bg-white px-3 py-2 text-[13px] focus:border-[#0F0F0D] focus:outline-none" />
            <div>
                <button type="button" className={paperBtn.primary} onClick={ask} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{loading ? 'Sto preparando i preventivi…' : res ? 'Chiedi di nuovo' : 'Proponi'}
                </button>
            </div>
            {res && (
                <div className="flex flex-col gap-3">
                    {res.summary && <p className="text-sm">{res.summary}</p>}
                    {res.warnings.length > 0 && <ul className="rounded-[10px] bg-[#FFF6D1] px-4 py-2 text-[13px]">{res.warnings.map((w) => <li key={w}>· {w}</li>)}</ul>}
                    <div className="overflow-x-auto rounded-[12px] border border-[#ECE9E1]">
                        <table className={cn(paperTable.table, 'min-w-[720px]')}>
                            <thead><tr>
                                <th className={cn(paperTable.th, 'w-10')}><span className="sr-only">Scegli</span></th>
                                <th className={paperTable.th}>Attività</th>
                                <th className={cn(paperTable.th, 'text-right')}>Ora</th>
                                <th className={cn(paperTable.th, 'text-right')}>Proposta</th>
                                <th className={paperTable.th}>Perché</th>
                            </tr></thead>
                            <tbody>
                                {res.rows.map((r) => {
                                    const d = r.proposed - r.current;
                                    return (
                                        <tr key={r.id} className={paperTable.tr}>
                                            <td className="px-5 py-2"><input type="checkbox" aria-label={r.label} checked={selected.has(r.id)} onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} className="h-4 w-4 accent-[#0F0F0D]" /></td>
                                            <td className="px-5 py-2 text-[13px]">{r.label}</td>
                                            <td className="px-5 py-2 text-right [font-variant-numeric:tabular-nums] text-[13px] text-[#77746B]">{euro(r.current)}</td>
                                            <td className="px-5 py-2 text-right [font-variant-numeric:tabular-nums] text-[13px]"><span className="font-semibold">{euro(r.proposed)}</span>{Math.abs(d) >= 1 && <span className={cn('ml-1.5 text-[12px]', d > 0 ? 'text-[#1F8A5B]' : 'text-[#C4442A]')}>{d > 0 ? '+' : ''}{Math.round(d).toLocaleString('it-IT')}</span>}</td>
                                            <td className="px-5 py-2 text-[13px] text-[#5A5850]">{r.reason}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className={paperBtn.primary} disabled={selected.size === 0}
                            onClick={() => { onApply(Object.fromEntries(res.rows.filter((r) => selected.has(r.id)).map((r) => [r.id, r.proposed]))); toast.success('Preventivi applicati: le altre attività del modello si sono ricalcolate'); }}>
                            Applica {selected.size} preventivi
                        </button>
                        <button type="button" className={paperBtn.secondary} onClick={() => setRes(null)}>Scarta</button>
                        <span className="text-[12px] text-[#77746B]">Si salvano subito come preventivi scritti a mano (↺ su una riga la riporta al calcolo).</span>
                    </div>
                </div>
            )}
        </div>
    );
}
