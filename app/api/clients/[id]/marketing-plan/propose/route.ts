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
import { buildProposalPrompt, normalizeProposal, type LeadMonth, type ProposalFocus } from '@/lib/marketing-plan/ai';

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
    const focus = (Array.isArray(body?.focus) ? body.focus : []).filter((f: unknown): f is ProposalFocus => f === 'items' || f === 'months');
    if (!Number.isInteger(year) || focus.length === 0) return NextResponse.json({ error: 'Scegli cosa far proporre all\'AI' }, { status: 400 });
    const notes = typeof body?.notes === 'string' ? body.notes.slice(0, 2000) : '';

    const client = adminDb.collection('clients').doc(params.id);
    const [clientSnap, planSnap] = await Promise.all([client.get(), client.collection('marketingPlans').doc(String(year)).get()]);
    if (!planSnap.exists) return NextResponse.json({ error: 'Piano non trovato' }, { status: 404 });
    let plan;
    try { plan = sanitizePlan(planSnap.data()?.plan); } catch { return NextResponse.json({ error: 'Piano non leggibile' }, { status: 500 }); }
    // Se la pagina ha parametri non ancora salvati, l'AI parte da quelli
    if (body?.plan) { try { plan = sanitizePlan(body.plan); } catch { /* resta quello salvato */ } }
    const comp = computePlan(plan);

    let leads: LeadMonth[] = [];
    try {
        const months = await loadMonthTotals(params.id);
        leads = months.slice(-24).map((m: any) => ({ month: String(m.month), lead: Number(m.byType?.lead) || 0, vendite: Number(m.byType?.vendita) || 0 }));
    } catch { /* storico non disponibile */ }

    const { system, prompt } = buildProposalPrompt(plan, comp, { clientName: clientSnap.data()?.name || 'Concessionario', focus, notes, leads });
    try {
        const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 4500, timeoutMs: 55_000, ...(body?.webSearch ? { webSearch: { maxUses: 2 } } : {}) });
        const proposal = normalizeProposal(raw, plan, comp, focus);
        if (proposal.items.length === 0 && proposal.months.length === 0) {
            // Per capire la forma della risposta senza scrivere i contenuti nel log
            const shape = raw && typeof raw === 'object' ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? `array(${v.length}) ${JSON.stringify(v[0] ?? null).slice(0, 160)}` : typeof v])) : typeof raw;
            console.error('[marketing-plan propose] risposta senza proposte', JSON.stringify(shape));
            return NextResponse.json({ error: 'L\'AI non ha restituito una proposta utilizzabile: riprova.' }, { status: 502 });
        }
        return NextResponse.json({ proposal, usedLeads: leads.length });
    } catch (e) {
        console.error('[marketing-plan propose]', (e as Error)?.message);
        return NextResponse.json({ error: 'La proposta non è arrivata in tempo: riprova (senza ricerca web è più veloce).' }, { status: 502 });
    }
}
