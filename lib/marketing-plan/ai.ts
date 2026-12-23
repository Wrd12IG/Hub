/**
 * lib/marketing-plan/ai.ts
 *
 * «Proponi con l'AI» del piano marketing: il prompt per Claude, la lettura della risposta e l'applicazione delle
 * proposte scelte. Puro (la chiamata a Claude sta nella route). L'AI propone, non decide: le proposte entrano nei
 * parametri solo quando lo staff le applica, e nel piano solo quando salva.
 */
import type { PlanComputation } from './engine';
import type { MarketingPlan } from './types';

export type ProposalFocus = 'items' | 'months';

export interface ProposalRow { id: string; label: string; current: number; proposed: number; reason: string }
export interface Proposal {
    summary: string;
    /** voce → righe (quote dei modelli della voce, frazioni che fanno 1) */
    items: { voce: string; label: string; rows: ProposalRow[] }[];
    /** pesi dei mesi (frazioni che fanno 1) */
    months: ProposalRow[];
    warnings: string[];
}

export interface LeadMonth { month: string; lead: number; vendite: number }

const pct1 = (f: number) => Math.round(f * 1000) / 10;

export function buildProposalPrompt(
    plan: MarketingPlan,
    comp: PlanComputation,
    opts: { clientName: string; focus: ProposalFocus[]; notes: string; leads: LeadMonth[] },
): { system: string; prompt: string } {
    const system = [
        'Sei un consulente di marketing per concessionarie auto in Italia e prepari la divisione iniziale del budget marketing annuale.',
        'Proponi numeri ragionati, con un motivo breve e concreto per ognuno (massimo 90 caratteri, in italiano, senza gergo). Risposta compatta: niente testo fuori dal JSON.',
        'Basati solo su: i modelli e le loro buyer persona, i lanci e le presentazioni nel piano, la stagionalità del mercato auto italiano, lo storico di lead e vendite se c\'è, le note dello staff.',
        'Non inventare dati di vendita o immatricolazioni: se un\'informazione manca, dillo negli avvisi invece di supporla.',
    ].join(' ');

    const lines: string[] = [];
    lines.push(`Concessionario: ${opts.clientName}. Piano ${plan.year}: ${plan.title}.`);
    lines.push(`Budget totale ${Math.round(comp.total)} €: ${plan.companies.map((c) => `${c.name} ${Math.round(comp.companyBudget[c.id])} €`).join(', ')}. Eventi sul territorio ${Math.round(comp.eventsTotal)} €.`);
    if (opts.focus.includes('items')) {
        lines.push('', 'MODELLI (la quota è la parte della sua voce di spesa; le quote di una voce fanno 100):');
        for (const v of plan.voci) {
            const its = plan.items.filter((i) => i.voce === v.id);
            if (its.length < 2) continue;
            lines.push(`Voce «${v.label}» (${Math.round(comp.voci[v.id].total)} € l'anno):`);
            for (const i of its) {
                const launch = plan.activities.filter((a) => a.itemId === i.id && a.type === 'presentazione').map((a) => (a.period ? plan.periods.find((p) => p.id === a.period)?.label : 'data da definire') + `: ${a.text}`);
                const persona = i.persona.map((p) => `${p.label}: ${p.text}`).join('; ').slice(0, 250);
                const who = i.companies.length ? ` · venduto solo da ${i.companies.map((c) => plan.companies.find((x) => x.id === c)?.name).join(', ')}` : '';
                lines.push(`- id=${i.id} · ${i.label} · ${i.category} · quota attuale ${pct1(comp.items[i.id]?.pct ?? 0)}%${who}${launch.length ? ` · lanci: ${launch.join(' | ')}` : ''}${persona ? ` · persona: ${persona}` : ''}`);
            }
        }
    }
    if (opts.focus.includes('months')) {
        lines.push('', `MESI (il peso dice quanto del budget non-PUSH va in quel mese; i pesi fanno 100). I PUSH sono weekend di spinta a quota fissa (${pct1(plan.pushOnline)}% dell'online, ${pct1(plan.pushOffline)}% dell'offline) e non si cambiano qui.`);
        for (const p of plan.periods) {
            if (p.kind === 'month') lines.push(`- id=${p.id} · ${p.label} · peso attuale ${pct1(p.weight ?? 0)}%`);
            else {
                const d = plan.activities.find((a) => a.period === p.id && a.from);
                lines.push(`  (${p.label}${d ? ` il ${d.from}` : ''})`);
            }
        }
        const ev = plan.events.filter((e) => e.from).map((e) => `${e.name} (${e.from})`);
        if (ev.length) lines.push(`Eventi già in calendario: ${ev.join('; ')}.`);
    }
    if (opts.leads.length) {
        lines.push('', 'STORICO DEL CONCESSIONARIO (lead e vendite registrati per mese, tutte le marche):');
        lines.push(opts.leads.map((l) => `${l.month}: ${l.lead} lead, ${l.vendite} vendite`).join('; '));
    } else lines.push('', 'Storico di lead e vendite: non disponibile.');
    if (opts.notes.trim()) lines.push('', `NOTE DELLO STAFF: ${opts.notes.trim().slice(0, 2000)}`);

    const want: string[] = [];
    if (opts.focus.includes('items')) want.push('"items": [{"id": "<id del modello>", "pct": <quota nella sua voce, 0-100>, "reason": "<motivo>"}] per TUTTI i modelli elencati');
    if (opts.focus.includes('months')) want.push('"months": [{"id": "<id del mese>", "weight": <0-100>, "reason": "<motivo>"}] per tutti i 12 mesi');
    lines.push('', `Rispondi con un oggetto JSON: {"summary": "<2-3 frasi sulla logica della proposta>", ${want.join(', ')}, "warnings": ["<cosa manca o va verificato, al massimo 4>"]}.`);
    return { system, prompt: lines.join('\n') };
}

/** Un numero 0-100 anche se arriva come testo («12,5», «12.5%»). */
const clampPct = (x: unknown) => {
    const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x.replace('%', '').replace(',', '.').trim()) : NaN;
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};
/** L'id come lo scrive il modello: «id=toyota-yaris», «toyota-yaris», o il nome del modello. */
function resolveId(raw: unknown, known: { id: string; label: string }[]): string | null {
    if (typeof raw !== 'string') return null;
    const v = raw.trim().replace(/^id\s*=\s*/i, '');
    const hit = known.find((k) => k.id === v) ?? known.find((k) => k.label.toLowerCase() === v.toLowerCase());
    return hit ? hit.id : null;
}
/** Le righe di una lista: array, oppure oggetto { id: valore } o { id: { pct, reason } }. */
function rowsOf(x: unknown): any[] {
    if (Array.isArray(x)) return x;
    if (x && typeof x === 'object') return Object.entries(x as Record<string, unknown>).map(([k, v]) => (v && typeof v === 'object' ? { id: k, ...(v as object) } : { id: k, value: v }));
    return [];
}
const reasonOf = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, 240) : '');

/** Legge la risposta: solo id noti, numeri tra 0 e 100, riproporzionati a 100 per voce e per i mesi. */
export function normalizeProposal(raw: any, plan: MarketingPlan, comp: PlanComputation, focus: ProposalFocus[]): Proposal {
    const out: Proposal = { summary: typeof raw?.summary === 'string' ? raw.summary.trim().slice(0, 1200) : '', items: [], months: [], warnings: [] };
    if (Array.isArray(raw?.warnings)) out.warnings = raw.warnings.filter((w: unknown) => typeof w === 'string').map((w: string) => w.trim().slice(0, 300)).filter(Boolean).slice(0, 8);

    const itemRows = rowsOf(raw?.items ?? raw?.models ?? raw?.modelli);
    if (focus.includes('items') && itemRows.length) {
        const byId = new Map<string, { pct: number; reason: string }>();
        for (const r of itemRows) {
            const id = resolveId(r?.id ?? r?.model ?? r?.modello ?? r?.label, plan.items);
            const p = clampPct(r?.pct ?? r?.quota ?? r?.percent ?? r?.percentage ?? r?.share ?? r?.value);
            if (id && p !== null) byId.set(id, { pct: p, reason: reasonOf(r?.reason ?? r?.motivo ?? r?.why) });
        }
        for (const v of plan.voci) {
            const its = plan.items.filter((i) => i.voce === v.id);
            if (its.length < 2 || !its.some((i) => byId.has(i.id))) continue;
            // I modelli senza proposta tengono la quota attuale
            const vals = its.map((i) => (byId.has(i.id) ? byId.get(i.id)!.pct / 100 : comp.items[i.id]?.pct ?? 0));
            const sum = vals.reduce((s, x) => s + x, 0);
            if (sum <= 0) continue;
            out.items.push({
                voce: v.id, label: v.label,
                rows: its.map((i, k) => ({ id: i.id, label: i.label, current: comp.items[i.id]?.pct ?? 0, proposed: vals[k] / sum, reason: byId.get(i.id)?.reason || (byId.has(i.id) ? '' : 'Nessuna proposta: resta com\'è') })),
            });
        }
    }
    const monthRows = rowsOf(raw?.months ?? raw?.mesi);
    if (focus.includes('months') && monthRows.length) {
        const months = plan.periods.filter((p) => p.kind === 'month');
        const byId = new Map<string, { w: number; reason: string }>();
        for (const r of monthRows) {
            const id = resolveId(r?.id ?? r?.month ?? r?.mese ?? r?.label, months);
            const w = clampPct(r?.weight ?? r?.peso ?? r?.pct ?? r?.value);
            if (id && w !== null) byId.set(id, { w, reason: reasonOf(r?.reason ?? r?.motivo ?? r?.why) });
        }
        if (months.some((m) => byId.has(m.id))) {
            const vals = months.map((m) => (byId.has(m.id) ? byId.get(m.id)!.w / 100 : m.weight ?? 0));
            const sum = vals.reduce((s, x) => s + x, 0);
            if (sum > 0) out.months = months.map((m, k) => ({ id: m.id, label: m.label, current: m.weight ?? 0, proposed: vals[k] / sum, reason: byId.get(m.id)?.reason || (byId.has(m.id) ? '' : 'Nessuna proposta: resta com\'è') }));
        }
    }
    return out;
}

/**
 * Applica le proposte scelte (id selezionati) a una copia del piano. Modelli: la quota diventa «scritta a mano».
 * Mesi: i pesi scelti si applicano, gli altri si riproporzionano perché il totale resti 100%.
 */
export function applyProposal(plan: MarketingPlan, proposal: Proposal, selected: Set<string>): MarketingPlan {
    const next: MarketingPlan = structuredClone(plan);
    for (const v of proposal.items) for (const r of v.rows) {
        if (!selected.has(`item:${r.id}`)) continue;
        const it = next.items.find((i) => i.id === r.id);
        if (it) it.pct = Math.round(r.proposed * 1e6) / 1e6;
    }
    const chosen = proposal.months.filter((r) => selected.has(`month:${r.id}`));
    if (chosen.length) {
        const months = next.periods.filter((p) => p.kind === 'month');
        const fixed = new Map(chosen.map((r) => [r.id, r.proposed]));
        const fixedSum = Array.from(fixed.values()).reduce((s, x) => s + x, 0);
        const others = months.filter((m) => !fixed.has(m.id));
        const othersSum = others.reduce((s, m) => s + (m.weight ?? 0), 0);
        const left = Math.max(0, 1 - fixedSum);
        for (const m of months) {
            if (fixed.has(m.id)) m.weight = Math.round(fixed.get(m.id)! * 1e6) / 1e6;
            else m.weight = othersSum > 0 ? Math.round((((m.weight ?? 0) * left) / othersSum) * 1e6) / 1e6 : 0;
        }
    }
    return next;
}

/* ───────────── Preventivo riga per riga di un modello ───────────── */

export interface RowsProposal { itemId: string; budget: number; summary: string; rows: ProposalRow[]; warnings: string[] }

/** Le righe del modello che si dividono il suo budget: tutte tranne gli eventi (che hanno il budget dell'evento). */
export function budgetRows(plan: MarketingPlan, itemId: string) {
    return plan.activities.filter((a) => a.itemId === itemId && a.type !== 'evento');
}

const TYPE_IT: Record<string, string> = { mese: 'attività del mese', push: 'PUSH (weekend di spinta)', mezzo: 'mezzo pagato dai PUSH', presentazione: 'presentazione nuovo modello', servizio: 'service' };

export function buildRowsPrompt(plan: MarketingPlan, comp: PlanComputation, itemId: string, opts: { clientName: string; notes: string }): { system: string; prompt: string } {
    const item = plan.items.find((i) => i.id === itemId);
    const rows = budgetRows(plan, itemId);
    const budget = rows.reduce((s, a) => s + (comp.activities[a.id]?.total ?? 0), 0);
    const system = [
        'Sei un consulente di marketing per concessionarie auto in Italia. Dividi il budget annuale di un modello tra le sue attività.',
        'Metti più budget dove l\'attività rende di più per quel pubblico e in quel momento (lanci, PUSH, mesi forti), meno dove rende poco; anche zero se un\'attività non serve.',
        'Le attività oggi a 0 € (per esempio presentazioni con data da definire) vanno valutate: se servono, dagli un budget.',
        'Motivo breve e concreto per ogni riga (massimo 90 caratteri, italiano, senza gergo). Non inventare dati di vendita.',
    ].join(' ');
    const lines: string[] = [];
    lines.push(`Concessionario: ${opts.clientName}. Modello: ${item?.label} (${item?.category}).`);
    if (item?.persona.length) lines.push(`Buyer persona: ${item.persona.map((p) => `${p.label}: ${p.text}`).join('; ').slice(0, 600)}`);
    lines.push(`Budget del modello da dividere: ${Math.round(budget)} € (eventi esclusi). La somma delle righe deve fare ${Math.round(budget)} €.`);
    lines.push('', 'ATTIVITÀ (id · quando · tipo · cosa · preventivo di adesso):');
    for (const a of rows) {
        const p = a.period ? plan.periods.find((x) => x.id === a.period)?.label : 'data da definire';
        const when = a.from ? `${a.from}${a.to && a.to !== a.from ? ` → ${a.to}` : ''}` : p;
        const medium = a.medium ? ` (${plan.offlineMedia?.find((m) => m.id === a.medium)?.label ?? a.medium})` : '';
        lines.push(`- id=${a.id} · ${when} · ${TYPE_IT[a.type] ?? a.type}${medium} · ${a.text} · adesso ${Math.round(comp.activities[a.id]?.total ?? 0)} €`);
    }
    const ev = plan.activities.filter((a) => a.itemId === itemId && a.type === 'evento').map((a) => a.text);
    if (ev.length) lines.push('', `Eventi del modello (hanno un budget a parte, non vanno divisi): ${ev.join('; ')}.`);
    if (opts.notes.trim()) lines.push('', `NOTE DELLO STAFF: ${opts.notes.trim().slice(0, 2000)}`);
    lines.push('', 'Rispondi con un oggetto JSON: {"summary": "<2 frasi sulla logica>", "rows": [{"id": "<id attività>", "amount": <euro>, "reason": "<motivo>"}] per TUTTE le attività elencate, "warnings": ["<cosa va verificato, al massimo 3>"]}.');
    return { system, prompt: lines.join('\n') };
}

/** Legge la proposta: solo righe del modello, euro ≥ 0, riproporzionati perché la somma sia il budget del modello. */
export function normalizeRowsProposal(raw: any, plan: MarketingPlan, comp: PlanComputation, itemId: string): RowsProposal {
    const rows = budgetRows(plan, itemId);
    const budget = rows.reduce((s, a) => s + (comp.activities[a.id]?.total ?? 0), 0);
    const known = rows.map((a) => ({ id: a.id, label: a.text }));
    const byId = new Map<string, { amount: number; reason: string }>();
    for (const r of rowsOf(raw?.rows ?? raw?.attivita ?? raw?.activities)) {
        const id = resolveId(r?.id, known);
        const n = typeof r?.amount === 'number' ? r.amount : typeof r?.amount === 'string' ? Number(r.amount.replace(/[€\s.]/g, '').replace(',', '.')) : typeof r?.euro === 'number' ? r.euro : NaN;
        if (id && Number.isFinite(n) && n >= 0) byId.set(id, { amount: n, reason: reasonOf(r?.reason ?? r?.motivo) });
    }
    const vals = rows.map((a) => (byId.has(a.id) ? byId.get(a.id)!.amount : comp.activities[a.id]?.total ?? 0));
    const sum = vals.reduce((s, x) => s + x, 0);
    const k = sum > 0 ? budget / sum : 0;
    return {
        itemId, budget,
        summary: typeof raw?.summary === 'string' ? raw.summary.trim().slice(0, 800) : '',
        warnings: Array.isArray(raw?.warnings) ? raw.warnings.filter((w: unknown) => typeof w === 'string').map((w: string) => w.slice(0, 300)).slice(0, 5) : [],
        rows: byId.size === 0 ? [] : rows.map((a, i) => ({
            id: a.id, label: a.text, current: comp.activities[a.id]?.total ?? 0, proposed: Math.round(vals[i] * k),
            reason: byId.get(a.id)?.reason || (byId.has(a.id) ? '' : 'Nessuna proposta: resta com\'è'),
        })),
    };
}
