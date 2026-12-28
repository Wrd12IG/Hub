/**
 * GET /api/cron/ads-automation — ogni mattina fa girare le automazioni delle campagne accese (lib/ads-automation/run.ts):
 * solo avvisi e proposte, nessuna modifica agli account pubblicitari.
 */
import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessCron } from '@/lib/cron-auth';
import { adminDb } from '@/lib/firebase-admin';
import { runClientAutomations } from '@/lib/ads-automation/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
    const denied = denyUnlessCron(request, 'ads-automation');
    if (denied) return denied;
    const started = Date.now();
    const snap = await adminDb.collection('clients').where('adsAutomationsOn', '==', true).get();
    const results: Record<string, unknown> = {};
    for (const d of snap.docs) {
        // Margine sul tempo massimo: quello che resta gira domani
        if (Date.now() - started > 240_000) { results[d.id] = 'rimandato'; continue; }
        try { results[d.id] = await runClientAutomations(d.id); } catch (e) { console.error('[cron ads-automation]', d.id, e); results[d.id] = 'errore'; }
    }
    return NextResponse.json({ success: true, clients: snap.size, results });
}
