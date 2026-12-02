/**
 * GET /api/cron/sync-calendari — ogni mattina (05:50 UTC) riallinea i calendari condivisi collegati a un Google Calendar (icsUrl).
 */
import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessCron } from '@/lib/cron-auth';
import { adminDb } from '@/lib/firebase-admin';
import { syncSharedCalendar } from '@/lib/calendar-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(request: NextRequest) {
    const denied = denyUnlessCron(request, 'sync-calendari');
    if (denied) return denied;
    const cals = await adminDb.collection('calendars').get();
    const results: Record<string, unknown> = {};
    for (const d of cals.docs) {
        if (!d.get('icsUrl')) continue;
        try { results[d.id] = await syncSharedCalendar(d.id); }
        catch (e: any) { results[d.id] = { error: e?.message || 'errore' }; console.error('[cron sync-calendari]', d.id, e); }
    }
    return NextResponse.json({ ok: true, results });
}
