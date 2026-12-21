/**
 * POST /api/site-monitor/sync-task  { taskId, clientId? }
 *
 * Chiamata quando un task cambia stato o viene eliminato: se è un task del Monitor sito, i suoi problemi si allineano
 * (approvato → risolti, riaperto → task creato, eliminato → da gestire). Per tutto lo staff (chi sposta il task non è per forza
 * amministratore). Un task che non è del Monitor non tocca nulla.
 */
import { NextRequest, NextResponse } from 'next/server';
import { denyUnlessStaff, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { syncClientFindings } from '@/lib/site-monitor/service';

export const dynamic = 'force-dynamic';
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export async function POST(request: NextRequest) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { taskId?: unknown; clientId?: unknown };
    const taskId = typeof body.taskId === 'string' && ID_RE.test(body.taskId) ? body.taskId : null;
    if (!taskId) return NextResponse.json({ error: 'task non valido' }, { status: 400 });

    const { adminDb } = await import('@/lib/firebase-admin');
    const task = await adminDb.collection('tasks').doc(taskId).get();
    if (task.exists && task.get('createdBy') !== 'site-monitor' && !task.get('siteMonitorKey')) return NextResponse.json({ ok: true, changed: 0 });
    const clientId = task.exists ? String(task.get('clientId') ?? '') : typeof body.clientId === 'string' ? body.clientId : '';
    if (!ID_RE.test(clientId)) return NextResponse.json({ ok: true, changed: 0 });
    const r = await syncClientFindings(clientId, { taskId });
    return NextResponse.json({ ok: true, changed: r.changed });
}
