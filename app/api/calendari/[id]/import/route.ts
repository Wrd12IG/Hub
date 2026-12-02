/**
 * POST /api/calendari/[id]/import — importa in un calendario condiviso il testo di un file .ics esportato a mano
 * (body JSON: { ics: string, defaultUserId?: string }). Solo amministratori. Non toglie nulla: aggiunge e aggiorna.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';
import { applyIcsToCalendar } from '@/lib/calendar-sync';
import type { SharedCalendar } from '@/lib/data';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const u = await getAppUser(auth.uid);
    if (!(u?.role === 'Amministratore' && u.status !== 'Inattivo')) return forbiddenResponse();

    const body = await request.json().catch(() => ({})) as { ics?: string; defaultUserId?: string };
    if (!body.ics || typeof body.ics !== 'string') return NextResponse.json({ error: 'Manca il contenuto del file' }, { status: 400 });
    if (body.ics.length > 5_000_000) return NextResponse.json({ error: 'File troppo grande (max 5 MB)' }, { status: 413 });

    const ref = adminDb.collection('calendars').doc(params.id);
    const snap = await ref.get();
    if (!snap.exists) return NextResponse.json({ error: 'Calendario non trovato' }, { status: 404 });
    if (body.defaultUserId) await ref.set({ defaultUserId: body.defaultUserId }, { merge: true });
    const cal = { id: snap.id, ...(snap.data() as Omit<SharedCalendar, 'id'>), ...(body.defaultUserId ? { defaultUserId: body.defaultUserId } : {}) };

    try {
        const result = await applyIcsToCalendar(cal, body.ics, { removeMissing: false, allHistory: true });
        await ref.set({ lastImportAt: new Date().toISOString(), lastImport: result }, { merge: true });
        return NextResponse.json({ ok: !result.error, result });
    } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'Import non riuscito' }, { status: 400 });
    }
}
