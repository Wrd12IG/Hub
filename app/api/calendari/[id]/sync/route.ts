/**
 * POST /api/calendari/[id]/sync — collega (icsUrl, defaultUserId nel body) e/o sincronizza subito un calendario
 * condiviso con il suo Google Calendar. Solo amministratori. GET → stato dell'ultima sincronizzazione (senza l'URL).
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';
import { isAcceptableIcsUrl, syncSharedCalendar } from '@/lib/calendar-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function denyUnlessAdmin(uid: string) {
    const u = await getAppUser(uid);
    return u?.role === 'Amministratore' && u.status !== 'Inattivo' ? null : forbiddenResponse();
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const denied = await denyUnlessAdmin(auth.uid);
    if (denied) return denied;

    const body = await request.json().catch(() => ({})) as { icsUrl?: string | null; defaultUserId?: string | null; syncNow?: boolean };
    const ref = adminDb.collection('calendars').doc(params.id);
    if (!(await ref.get()).exists) return NextResponse.json({ error: 'Calendario non trovato' }, { status: 404 });

    const patch: Record<string, unknown> = {};
    if (body.icsUrl !== undefined) {
        if (body.icsUrl === null || body.icsUrl === '') { patch.icsUrl = null; patch.lastSync = null; patch.lastSyncAt = null; }
        else if (!isAcceptableIcsUrl(body.icsUrl)) return NextResponse.json({ error: "Serve un indirizzo https:// (l'«indirizzo segreto in formato iCal» di Google Calendar)" }, { status: 400 });
        else patch.icsUrl = body.icsUrl.trim();
    }
    if (body.defaultUserId !== undefined) patch.defaultUserId = body.defaultUserId || null;
    if (Object.keys(patch).length) await ref.set(patch, { merge: true });

    if (body.syncNow === false || (patch.icsUrl === null)) return NextResponse.json({ ok: true, linked: patch.icsUrl !== null && !!(await ref.get()).get('icsUrl') });
    try {
        const result = await syncSharedCalendar(params.id);
        return NextResponse.json({ ok: !result.error, result });
    } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Sincronizzazione non riuscita' }, { status: 400 });
    }
}
