/**
 * /api/clients/[id]/marketing-plan?year=2027
 *
 * GET: il piano marketing dell'anno (parametri e attività) con i risultati compilati e gli anni che esistono.
 *      Staff e utente del cliente (il concessionario vede il suo piano e compila i risultati).
 * PATCH { visibleToClient }: mostra o nasconde il piano al concessionario (solo staff). Finché è nascosto, il concessionario
 *      non lo vede né nel menu né dall'API.
 * PUT { plan, baseVersion }: salva il piano (solo staff). baseVersion è la versione letta: se nel frattempo qualcuno l'ha
 *      cambiato, risponde 409 invece di sovrascrivere.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessClientAllowed, denyUnlessStaff, getAppUser, isStaffUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { PlanError, sanitizePlan } from '@/lib/marketing-plan/sanitize';
import { deriveFixedParams } from '@/lib/marketing-plan/engine';

export const dynamic = 'force-dynamic';

const plansOf = (clientId: string) => adminDb.collection('clients').doc(clientId).collection('marketingPlans');
const resultsOf = (clientId: string) => adminDb.collection('clients').doc(clientId).collection('marketingPlanResults');

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessClientAllowed(user.uid, params.id);
    if (denied) return denied;
    try {
        const staff = isStaffUser(await getAppUser(user.uid));
        const visibleToClient = (await adminDb.collection('clients').doc(params.id).get()).data()?.marketingPlanVisible === true;
        if (!staff && !visibleToClient) return NextResponse.json({ years: [], plan: null, results: {}, version: null, canEdit: false, visibleToClient });
        const all = await plansOf(params.id).select('year', 'title', 'updatedAt').get();
        const years = all.docs.map((d) => Number(d.id)).filter(Number.isFinite).sort((a, b) => b - a);
        const asked = Number(request.nextUrl.searchParams.get('year'));
        const year = Number.isFinite(asked) && asked > 0 ? asked : years[0];
        if (!year) return NextResponse.json({ years, plan: null, results: {}, version: null, canEdit: staff, visibleToClient });
        const [planSnap, resSnap] = await Promise.all([plansOf(params.id).doc(String(year)).get(), resultsOf(params.id).doc(String(year)).get()]);
        const data = planSnap.data();
        return NextResponse.json({
            years,
            // Un piano caricato da Excel arriva con i parametri ricavati dalle sue righe, così si possono cambiare
            plan: data?.plan?.fixedBudgets && !data.plan.fixedBase ? deriveFixedParams(data.plan) : data?.plan ?? null,
            version: data?.updatedAt ?? null,
            updatedBy: data?.updatedByName ?? null,
            results: resSnap.data()?.rows ?? {},
            canEdit: staff,
            visibleToClient,
        });
    } catch (e) {
        console.error('[marketing-plan GET]', e);
        return NextResponse.json({ error: 'Non riesco a leggere il piano' }, { status: 500 });
    }
}

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    let plan;
    try {
        plan = sanitizePlan(body?.plan);
    } catch (e) {
        return NextResponse.json({ error: e instanceof PlanError ? e.message : 'Piano non valido' }, { status: 400 });
    }
    const ref = plansOf(params.id).doc(String(plan.year));
    const name = ((await getAppUser(user.uid)) as any)?.name || 'Staff';
    try {
        const version = await adminDb.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const current = snap.data()?.updatedAt ?? null;
            if (snap.exists && body?.baseVersion !== current) return { conflict: true as const, current };
            const updatedAt = new Date().toISOString();
            tx.set(ref, { year: plan.year, title: plan.title, plan, updatedAt, updatedBy: user.uid, updatedByName: name });
            tx.set(adminDb.collection('clients').doc(params.id), { marketingPlanYears: FieldValue.arrayUnion(plan.year) }, { merge: true });
            return { conflict: false as const, updatedAt };
        });
        if (version.conflict) return NextResponse.json({ error: 'Il piano è stato cambiato da qualcun altro: ricarica la pagina prima di salvare', version: version.current }, { status: 409 });
        return NextResponse.json({ ok: true, version: version.updatedAt });
    } catch (e) {
        console.error('[marketing-plan PUT]', e);
        return NextResponse.json({ error: 'Salvataggio non riuscito' }, { status: 500 });
    }
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (typeof body?.visibleToClient !== 'boolean') return NextResponse.json({ error: 'Manca visibleToClient' }, { status: 400 });
    await adminDb.collection('clients').doc(params.id).set({ marketingPlanVisible: body.visibleToClient }, { merge: true });
    return NextResponse.json({ ok: true, visibleToClient: body.visibleToClient });
}
