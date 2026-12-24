/**
 * POST /api/clients/[id]/marketing-plan/create — solo staff. «Crea il piano con l'AI» (lib/marketing-plan/create.ts).
 *
 * { step: 'research', input }  → cerca sul web e risponde { research } (dati con le fonti, budget proposto, domande).
 *                                 Non salva niente.
 * { step: 'build', input, research, confirm } → scrive buyer persona e calendario, monta il piano e lo SALVA, solo se
 *                                 per quell'anno non c'è già un piano (non sovrascrive mai). Risponde { plan }.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { askClaudeJson, isClaudeConfigured } from '@/lib/claude';
import { sanitizePlan } from '@/lib/marketing-plan/sanitize';
import {
    assemblePlan, buildCalendarPrompt, buildPersonaPrompt, buildResearchPrompt, normalizeCalendar, normalizePersonas, normalizeResearch,
    slug, type CreateConfirm, type CreateInput, type Research,
} from '@/lib/marketing-plan/create';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const s = (x: unknown, max = 300) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

function readInput(raw: any, client: any): CreateInput | null {
    const year = Number(raw?.year);
    if (!Number.isInteger(year) || year < 2024 || year > 2100) return null;
    const budget = Number(raw?.budget);
    return {
        year,
        clientName: s(raw?.clientName, 120) || s(client?.name, 120) || 'Cliente',
        city: s(raw?.city, 120),
        site: s(raw?.site, 200) || s(client?.websiteUrl, 200),
        kind: raw?.kind === 'altro' ? 'altro' : 'concessionaria',
        include: s(raw?.include, 1000),
        exclude: s(raw?.exclude, 1000),
        budget: Number.isFinite(budget) && budget > 0 ? Math.round(budget) : null,
        notes: s(raw?.notes, 2000),
    };
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    if (!isClaudeConfigured()) return NextResponse.json({ error: 'AI non attiva: manca ANTHROPIC_API_KEY su Vercel.' }, { status: 503 });

    const body = await request.json().catch(() => null);
    const clientRef = adminDb.collection('clients').doc(params.id);
    const clientSnap = await clientRef.get();
    if (!clientSnap.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    const input = readInput(body?.input, clientSnap.data());
    if (!input) return NextResponse.json({ error: 'Anno non valido' }, { status: 400 });
    const planRef = clientRef.collection('marketingPlans').doc(String(input.year));
    if ((await planRef.get()).exists) return NextResponse.json({ error: `C'è già un piano ${input.year}: non lo sovrascrivo. Scegli un altro anno.` }, { status: 409 });

    if (body?.step === 'research') {
        const { system, prompt } = buildResearchPrompt(input);
        try {
            const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 8000, timeoutMs: 240_000, webSearch: { maxUses: 8 } });
            return NextResponse.json({ research: normalizeResearch(raw, input) });
        } catch (e) {
            console.error('[marketing-plan create ricerca]', (e as Error)?.message);
            return NextResponse.json({ error: 'La ricerca non è riuscita: riprova.' }, { status: 502 });
        }
    }

    if (body?.step !== 'build') return NextResponse.json({ error: 'Passo sconosciuto' }, { status: 400 });
    let research: Research;
    try { research = normalizeResearch(body?.research, input); } catch { return NextResponse.json({ error: 'Ricerca mancante' }, { status: 400 }); }
    // La ricerca torna dal browser: i nomi delle società la normalizzazione li tiene, i numeri li rilegge
    const c = body?.confirm ?? {};
    const confirm: CreateConfirm = {
        budget: Math.round(Number(c.budget)),
        products: (Array.isArray(c.products) ? c.products : []).slice(0, 40)
            .map((p: any) => ({ name: s(p?.name, 100), group: s(p?.group, 80) || 'Prodotti', launch: s(p?.launch, 200) || null }))
            .filter((p: any) => p.name),
        events: normalizeResearch({ events: c.events }, input).events,
        answers: s(c.answers, 3000),
    };
    if (!Number.isFinite(confirm.budget) || confirm.budget < 1000) return NextResponse.json({ error: 'Scrivi il budget annuo (almeno 1.000 €)' }, { status: 400 });
    if (confirm.products.length === 0) return NextResponse.json({ error: 'Serve almeno un prodotto' }, { status: 400 });

    const companyIds = new Map<string, string>();
    const usedCo = new Set<string>();
    for (const co of research.companies) {
        let id = slug(co.name);
        for (let n = 2; usedCo.has(id); n++) id = `${slug(co.name)}-${n}`;
        usedCo.add(id);
        companyIds.set(co.name.toLowerCase(), id);
    }
    try {
        // Due richieste in parallelo: una sola con persone e calendario sarebbe troppo lunga
        const p1 = buildPersonaPrompt(input, research, confirm);
        const p2 = buildCalendarPrompt(input, research, confirm);
        const [rawPersonas, rawCal] = await Promise.all([
            askClaudeJson<any>({ ...p1, maxTokens: 12000, timeoutMs: 240_000 }),
            askClaudeJson<any>({ ...p2, maxTokens: 10000, timeoutMs: 240_000 }),
        ]);
        const plan = sanitizePlan(assemblePlan(input, research, confirm, normalizePersonas(rawPersonas, confirm, companyIds), normalizeCalendar(rawCal, input.kind, confirm)));
        const name = ((await getAppUser(user.uid)) as any)?.name || 'Staff';
        const updatedAt = new Date().toISOString();
        const saved = await adminDb.runTransaction(async (tx) => {
            if ((await tx.get(planRef)).exists) return false;
            tx.set(planRef, { year: plan.year, title: plan.title, plan, updatedAt, updatedBy: user.uid, updatedByName: name, createdWithAi: true });
            tx.set(clientRef, { marketingPlanYears: FieldValue.arrayUnion(plan.year) }, { merge: true });
            return true;
        });
        if (!saved) return NextResponse.json({ error: `Nel frattempo qualcuno ha creato il piano ${input.year}: non lo sovrascrivo.` }, { status: 409 });
        return NextResponse.json({ ok: true, year: plan.year, activities: plan.activities.length, items: plan.items.length });
    } catch (e) {
        console.error('[marketing-plan create costruzione]', (e as Error)?.message);
        return NextResponse.json({ error: 'Il piano non è stato creato: riprova.' }, { status: 502 });
    }
}
