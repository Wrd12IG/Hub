import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessCron } from '@/lib/cron-auth';
import { adminDb } from '@/lib/firebase-admin';
import { isKpiProfile } from '@/lib/kpi-profiles';
import { computeClientMonth } from '@/lib/kpi-monthly';
import { readSnapshots } from '@/lib/monthly-mail-store';
import { currentMonthKey, planKpiRefresh } from '@/lib/kpi-refresh';
import { previousMonthKey } from '@/lib/manual-kpis';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Un cliente costa 10-45 s di lettura: si lavora in due alla volta. */
const CONCURRENCY = 2;
/** Non si avvia un nuovo cliente oltre questo tempo (limite 300 s). */
const START_BUDGET_MS = 220_000;

/**
 * GET /api/cron/kpi-month — ogni notte rifà le fotografie mensili dei KPI dei clienti nella mail (Andamento clienti,
 * KPI per profilo): il mese in corso sempre, quello appena chiuso nei primi giorni o se manca (lib/kpi-refresh.ts).
 * Più corse a notte (vercel.json): ognuna riprende dalle fotografie più vecchie.
 */
export async function GET(request: NextRequest) {
    const denied = denyUnlessCron(request, 'cron/kpi-month');
    if (denied) return denied;
    const started = Date.now();
    const now = new Date();

    const snap = await adminDb.collection('clients').where('monthlyKpiMail', '==', true).select('kpiProfile', 'archived').get();
    const ids = snap.docs.filter((d) => isKpiProfile(d.get('kpiProfile')) && d.get('archived') !== true).map((d) => d.id);
    const months = [currentMonthKey(now), previousMonthKey(now)];
    const snapshots: Record<string, Record<string, string | undefined>> = {};
    for (const m of months) {
        const s = await readSnapshots(m, ids);
        snapshots[m] = Object.fromEntries(Object.entries(s).map(([id, v]) => [id, v.computedAt]));
    }
    const jobs = planKpiRefresh(ids, snapshots, now);

    let next = 0;
    const done: string[] = [];
    const failed: Array<{ clientId: string; month: string; message: string }> = [];
    const worker = async () => {
        while (Date.now() - started < START_BUDGET_MS) {
            const job = jobs[next++];
            if (!job) return;
            try {
                const out = await computeClientMonth(job.clientId, job.month);
                if (out.ok) done.push(`${job.month}/${job.clientId}`);
                else failed.push({ clientId: job.clientId, month: job.month, message: out.message });
            } catch (e: any) {
                console.error('[cron kpi-month]', job.clientId, job.month, e?.message);
                failed.push({ clientId: job.clientId, month: job.month, message: 'errore imprevisto' });
            }
        }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return NextResponse.json({ success: true, planned: jobs.length, done: done.length, failed, remaining: Math.max(0, jobs.length - next) });
}
