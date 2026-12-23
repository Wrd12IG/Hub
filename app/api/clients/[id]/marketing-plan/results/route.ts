/**
 * PATCH /api/clients/[id]/marketing-plan/results  { year, activityId, values: { definitivo?, lead?, appuntamenti?, daOffline?, vendite? } }
 *
 * Compila i risultati di una riga del piano. Staff e utente del cliente. Scrive solo i campi mandati (null cancella),
 * così due persone che compilano righe o campi diversi non si sovrascrivono.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessClientAllowed, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { sanitizeResult } from '@/lib/marketing-plan/sanitize';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessClientAllowed(user.uid, params.id);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    const year = Number(body?.year);
    const activityId = typeof body?.activityId === 'string' ? body.activityId : '';
    if (!Number.isInteger(year) || !/^[a-zA-Z0-9_-]{1,80}$/.test(activityId)) return NextResponse.json({ error: 'Riga non valida' }, { status: 400 });
    const values = sanitizeResult(body?.values);
    if (Object.keys(values).length === 0) return NextResponse.json({ error: 'Nessun valore da salvare' }, { status: 400 });
    try {
        const client = adminDb.collection('clients').doc(params.id);
        const plan = await client.collection('marketingPlans').doc(String(year)).get();
        const acts: { id: string }[] = plan.data()?.plan?.activities ?? [];
        if (!acts.some((a) => a.id === activityId)) return NextResponse.json({ error: 'Questa riga non è nel piano' }, { status: 404 });
        const name = ((await getAppUser(user.uid)) as any)?.name || '';
        const update: Record<string, unknown> = {
            [`rows.${activityId}.updatedAt`]: new Date().toISOString(),
            [`rows.${activityId}.updatedBy`]: name,
        };
        for (const [k, v] of Object.entries(values)) update[`rows.${activityId}.${k}`] = v === null ? FieldValue.delete() : v;
        const ref = client.collection('marketingPlanResults').doc(String(year));
        await ref.set({ year }, { merge: true });
        await ref.update(update);
        return NextResponse.json({ ok: true, values });
    } catch (e) {
        console.error('[marketing-plan results PATCH]', e);
        return NextResponse.json({ error: 'Salvataggio non riuscito' }, { status: 500 });
    }
}
