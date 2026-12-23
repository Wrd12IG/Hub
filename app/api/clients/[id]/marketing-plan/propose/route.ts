/**
 * POST /api/clients/[id]/marketing-plan/propose  { year, focus: ['items'|'months'], notes?, webSearch? }  — solo staff.
 *
 * «Proponi con l'AI»: Claude propone le quote dei modelli e/o i pesi dei mesi del piano, ognuno con il motivo,
 * guardando modelli, buyer persona, lanci, eventi, storico lead/vendite del concessionario e le note dello staff.
 * Non salva niente: la proposta torna alla pagina, dove lo staff sceglie cosa applicare e poi salva.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { askClaudeJson, isClaudeConfigured } from '@/lib/claude';
import { loadMonthTotals } from '@/lib/dealer-kpi/firestore-store';
import { computePlan } from '@/lib/marketing-plan/engine';
import { sanitizePlan } from '@/lib/marketing-plan/sanitize';
import { buildProposalPrompt, buildRowsPrompt, normalizeProposal, normalizeRowsProposal, type LeadMonth, type Proposal, type ProposalFocus } from '@/lib/marketing-plan/ai';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    if (!isClaudeConfigured()) return NextResponse.json({ error: 'AI non attiva: manca ANTHROPIC_API_KEY su Vercel.' }, { status: 503 });

    const body = await request.json().catch(() => null);
    const year = Number(body?.year);
    const rowsOfItem = typeof body?.itemId === 'string' ? body.itemId : null;
    const focus = (Array.isArray(body?.focus) ? body.focus : []).filter((f: unknown): f is ProposalFocus => f === 'items' || f === 'months');
    if (!Number.isInteger(year) || (focus.length === 0 && !rowsOfItem)) return NextResponse.json({ error: 'Scegli cosa far proporre all\'AI' }, { status: 400 });
    const notes = typeof body?.notes === 'string' ? body.notes.slice(0, 2000) : '';

    const client = adminDb.collection('clients').doc(params.id);
    const [clientSnap, planSnap] = await Promise.all([client.get(), client.collection('marketingPlans').doc(String(year)).get()]);
    if (!planSnap.exists) return NextResponse.json({ error: 'Piano non trovato' }, { status: 404 });
    let plan;
    try { plan = sanitizePlan(planSnap.data()?.plan); } catch { return NextResponse.json({ error: 'Piano non leggibile' }, { status: 500 }); }
    // Se la pagina ha parametri non ancora salvati, l'AI parte da quelli
    if (body?.plan) { try { plan = sanitizePlan(body.plan); } catch { /* resta quello salvato */ } }
    const comp = computePlan(plan);

    // Preventivo riga per riga di un modello: { itemId, notes? }
    if (rowsOfItem) {
        if (!plan.items.some((i) => i.id === rowsOfItem)) return NextResponse.json({ error: 'Modello non trovato nel piano' }, { status: 404 });
        const { system, prompt } = buildRowsPrompt(plan, comp, rowsOfItem, { clientName: clientSnap.data()?.name || 'Concessionario', notes });
        try {
            const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 6000, timeoutMs: 55_000 });
            const rows = normalizeRowsProposal(raw, plan, comp, rowsOfItem);
            if (rows.rows.length === 0) {
                console.error('[marketing-plan propose righe] risposta senza righe', JSON.stringify(raw && typeof raw === 'object' ? Object.keys(raw) : typeof raw));
                return NextResponse.json({ error: 'L\'AI non ha restituito i preventivi: riprova.' }, { status: 502 });
            }
            return NextResponse.json({ rows });
        } catch (e) {
            console.error('[marketing-plan propose righe]', (e as Error)?.message);
            return NextResponse.json({ error: 'La proposta non è arrivata in tempo: riprova.' }, { status: 502 });
        }
    }

    let leads: LeadMonth[] = [];
    try {
        const months = await loadMonthTotals(params.id);
        leads = months.slice(-24).map((m: any) => ({ month: String(m.month), lead: Number(m.byType?.lead) || 0, vendite: Number(m.byType?.vendita) || 0 }));
    } catch { /* storico non disponibile */ }

    // Una richiesta per ciascuna parte, in parallelo: una sola risposta con 30 modelli e 12 mesi supera il limite e
    // arriva tagliata (visto in produzione il 23/12/2026)
    const clientName = clientSnap.data()?.name || 'Concessionario';
    const ask = async (part: ProposalFocus) => {
        const { system, prompt } = buildProposalPrompt(plan, comp, { clientName, focus: [part], notes, leads });
        const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 8000, timeoutMs: 55_000, ...(body?.webSearch ? { webSearch: { maxUses: 2 } } : {}) });
        return { raw, proposal: normalizeProposal(raw, plan, comp, [part]) };
    };
    try {
        const settled = await Promise.allSettled(focus.map(ask));
        const ok = settled.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof ask>>> => r.status === 'fulfilled').map((r) => r.value);
        for (const r of settled) if (r.status === 'rejected') console.error('[marketing-plan propose] parte non riuscita', (r.reason as Error)?.message);
        const proposal: Proposal = {
            summary: ok.map((o) => o.proposal.summary).filter(Boolean).join(' '),
            items: ok.flatMap((o) => o.proposal.items),
            months: ok.flatMap((o) => o.proposal.months),
            warnings: Array.from(new Set(ok.flatMap((o) => o.proposal.warnings))).slice(0, 8),
        };
        if (proposal.items.length === 0 && proposal.months.length === 0) {
            // Per capire la forma della risposta senza scrivere i contenuti nel log
            for (const o of ok) {
                const raw = o.raw;
                const shape = raw && typeof raw === 'object' ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? `array(${v.length})` : typeof v])) : typeof raw;
                console.error('[marketing-plan propose] risposta senza proposte', JSON.stringify(shape));
            }
            return NextResponse.json({ error: 'L\'AI non ha restituito una proposta utilizzabile: riprova.' }, { status: 502 });
        }
        if (ok.length < focus.length) proposal.warnings.unshift('Una parte della proposta non è arrivata: richiedila di nuovo per averla.');
        return NextResponse.json({ proposal, usedLeads: leads.length });
    } catch (e) {
        console.error('[marketing-plan propose]', (e as Error)?.message);
        return NextResponse.json({ error: 'La proposta non è arrivata in tempo: riprova (senza ricerca web è più veloce).' }, { status: 502 });
    }
}
