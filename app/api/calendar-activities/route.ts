import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, isStaffUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

/**
 * POST/PATCH/DELETE /api/calendar-activities — attività del calendario per tutta la squadra.
 * Le regole Firestore lasciano scrivere `calendarActivities` solo agli amministratori: un Project Manager o un
 * Collaboratore non riusciva a salvare (es. Rebecca). Qui scrive il server, per chiunque sia dello staff.
 * Modifica e cancellazione: amministratori, chi l'ha creata o chi è tra le persone dell'attività.
 */
const CAMPI = ['title', 'description', 'notes', 'startTime', 'endTime', 'start', 'end', 'color', 'presetId', 'userId', 'userIds', 'resource', 'clientId', 'clientIds', 'calendarId'] as const;

function pulisci(data: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const k of CAMPI) {
        const v = data?.[k];
        if (v === undefined) continue;
        if ((k === 'userIds' || k === 'clientIds') && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) continue;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) continue;
        out[k] = v;
    }
    if (typeof out.title === 'string') out.title = out.title.slice(0, 300);
    return out;
}

async function staff(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return { error: unauthorizedResponse() } as const;
    const user = await getAppUser(auth.uid);
    if (!isStaffUser(user) || (user as { status?: string })?.status === 'Inattivo') return { error: forbiddenResponse() } as const;
    return { uid: auth.uid, isAdmin: (user as { role?: string })?.role === 'Amministratore' } as const;
}

async function puoToccare(id: string, who: { uid: string; isAdmin: boolean }) {
    const snap = await adminDb.collection('calendarActivities').doc(id).get();
    if (!snap.exists) return { ok: false as const, status: 404 };
    if (who.isAdmin) return { ok: true as const };
    const d = snap.data() || {};
    const persone = [d.userId, ...(Array.isArray(d.userIds) ? d.userIds : [])];
    return d.createdBy === who.uid || persone.includes(who.uid) ? { ok: true as const } : { ok: false as const, status: 403 };
}

export async function POST(request: NextRequest) {
    const who = await staff(request);
    if ('error' in who) return who.error;
    const body = await request.json().catch(() => ({})) as { data?: Record<string, unknown> };
    const data = pulisci(body.data || {});
    if (!data.title || !(data.startTime || data.start)) return NextResponse.json({ error: 'Mancano titolo o orario.' }, { status: 400 });
    const ref = await adminDb.collection('calendarActivities').add({ ...data, createdBy: who.uid, createdAt: Timestamp.now() });
    return NextResponse.json({ id: ref.id });
}

export async function PATCH(request: NextRequest) {
    const who = await staff(request);
    if ('error' in who) return who.error;
    const body = await request.json().catch(() => ({})) as { id?: string; data?: Record<string, unknown> };
    const id = String(body.id || '');
    if (!id || id.includes('/')) return NextResponse.json({ error: 'Attività non valida.' }, { status: 400 });
    const can = await puoToccare(id, who);
    if (!can.ok) return NextResponse.json({ error: can.status === 404 ? 'Attività non trovata.' : 'Puoi modificare solo le attività in cui ci sei tu.' }, { status: can.status });
    const data = pulisci(body.data || {});
    await adminDb.collection('calendarActivities').doc(id).update({ ...data, updatedBy: who.uid, updatedAt: Timestamp.now() });
    return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
    const who = await staff(request);
    if ('error' in who) return who.error;
    const id = new URL(request.url).searchParams.get('id') || '';
    if (!id || id.includes('/')) return NextResponse.json({ error: 'Attività non valida.' }, { status: 400 });
    const can = await puoToccare(id, who);
    if (!can.ok) return NextResponse.json({ error: can.status === 404 ? 'Attività non trovata.' : 'Puoi cancellare solo le attività in cui ci sei tu.' }, { status: can.status });
    await adminDb.collection('calendarActivities').doc(id).delete();
    return NextResponse.json({ ok: true });
}
