import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser, isStaffUser, ownsClientResource } from '@/lib/api-auth';
import { CONSEGNE_VISIBILI_AI_CLIENTI, briefStatusFromTasks } from '@/lib/brief-flow';
import { consegneDelCliente } from '@/lib/consegne';
import { notifyUsers } from '@/lib/server-notify';
import type { Brief, Task } from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * Le consegne del cliente (task dei brief, non post, approvati internamente). Il cliente le vede solo quando
 * CONSEGNE_VISIBILI_AI_CLIENTI è acceso; lo staff sempre (per provarle con «Vedi come il cliente»).
 */
async function canUse(request: NextRequest, clientId: string) {
    const user = await verifyAuth(request);
    if (!user) return { error: unauthorizedResponse() };
    const me = await getAppUser(user.uid);
    if (isStaffUser(me)) return { user, me };
    if (CONSEGNE_VISIBILI_AI_CLIENTI && ownsClientResource(me, clientId)) return { user, me };
    return { error: forbiddenResponse() };
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const auth = await canUse(request, params.id);
    if (auth.error) return auth.error;
    try {
        const [tasksSnap, briefsSnap] = await Promise.all([
            adminDb.collection('tasks').where('clientId', '==', params.id).where('isPost', '==', false).get(),
            adminDb.collection('briefs').where('clientId', '==', params.id).get(),
        ]);
        const titles = Object.fromEntries(briefsSnap.docs.map((d) => [d.id, String(d.get('title') || d.get('projectName') || '')]));
        const items = consegneDelCliente(tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }) as Task & { id: string }), titles, new Date());
        return NextResponse.json({ items });
    } catch (error) {
        console.error('[consegne GET]', error);
        return NextResponse.json({ error: 'Errore nel caricamento' }, { status: 500 });
    }
}

/** POST { taskId, action: 'approva' | 'modifiche', note? }: il cliente approva la consegna o chiede modifiche. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const auth = await canUse(request, params.id);
    if (auth.error) return auth.error;
    const body = await request.json().catch(() => null) as { taskId?: string; action?: string; note?: string } | null;
    const note = String(body?.note ?? '').trim().slice(0, 2000);
    if (!body?.taskId || (body.action !== 'approva' && body.action !== 'modifiche')) return NextResponse.json({ error: 'Richiesta non valida' }, { status: 400 });
    if (body.action === 'modifiche' && !note) return NextResponse.json({ error: 'Scrivi cosa cambiare' }, { status: 400 });
    try {
        const ref = adminDb.collection('tasks').doc(body.taskId);
        const snap = await ref.get();
        const task = snap.exists ? ({ id: snap.id, ...(snap.data() as Omit<Task, 'id'>) } as Task) : null;
        if (!task || task.clientId !== params.id || !task.briefId) return NextResponse.json({ error: 'Consegna non trovata' }, { status: 404 });
        if (task.status !== 'In Approvazione Cliente') return NextResponse.json({ error: 'Questa consegna non è più da approvare' }, { status: 409 });

        const now = new Date().toISOString();
        const approva = body.action === 'approva';
        await ref.update(approva
            ? { status: 'Approvato', statusChangedAt: now, updatedAt: now, approvals: [...(task.approvals ?? []), { userId: auth.user!.uid, timestamp: now, notes: 'Approvato dal cliente' }] }
            : { status: 'In Lavorazione', statusChangedAt: now, updatedAt: now, rejectionReason: note, reworkCount: (task.reworkCount ?? 0) + 1,
                rejections: [...(task.rejections ?? []), { reason: note, at: now, byUserId: auth.user!.uid, byClient: true }] });

        // Chi ci lavora lo sa subito
        const people = [task.assignedUserId, ...(task.assignedUserIds ?? [])].filter(Boolean) as string[];
        await notifyUsers(people, {
            title: approva ? 'Il cliente ha approvato' : 'Il cliente chiede modifiche',
            text: approva ? `«${task.title}» è approvato dal cliente.` : `«${task.title}»: ${note}`,
            type: (approva ? 'task_approved' : 'task_rejected') as any, category: 'task', priority: approva ? 'normal' : 'high',
            link: `/lavoro?taskId=${task.id}`, resourceId: task.id, resourceType: 'task',
        });

        // Il brief segue i suoi task
        const briefRef = adminDb.collection('briefs').doc(task.briefId);
        const [briefSnap, siblings] = await Promise.all([briefRef.get(), adminDb.collection('tasks').where('briefId', '==', task.briefId).get()]);
        if (briefSnap.exists) {
            const current = briefSnap.get('status') as Brief['status'];
            const next = briefStatusFromTasks(current, siblings.docs.map((d) => ({ status: (d.id === task.id ? (approva ? 'Approvato' : 'In Lavorazione') : d.get('status')) as Task['status'] })));
            if (next !== current) await briefRef.update({ status: next, updatedAt: now, ...(next === 'Consegnato' && !briefSnap.get('deliveredAt') ? { deliveredAt: now } : {}) });
        }
        return NextResponse.json({ ok: true });
    } catch (error) {
        console.error('[consegne POST]', error);
        return NextResponse.json({ error: 'Non sono riuscito a salvare' }, { status: 500 });
    }
}
