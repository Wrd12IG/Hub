import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser, isStaffUser } from '@/lib/api-auth';
import { CONSEGNE_VISIBILI_AI_CLIENTI } from '@/lib/brief-flow';
import { consegnaEmail, filesOf } from '@/lib/consegne';
import { sendEmailServerAction } from '@/lib/email-server';
import type { Task } from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * POST: un task di un brief, non post, è stato approvato internamente ed è passato «In Approvazione Cliente»
 * (lib/actions.ts → syncBriefFlow). Manda la mail «è pronto» e segna deliverySentAt.
 * Finché CONSEGNE_VISIBILI_AI_CLIENTI è spento la mail va a chi ha approvato, come prova, e dice a chi arriverebbe.
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const me = await getAppUser(user.uid);
    if (!isStaffUser(me)) return forbiddenResponse();
    try {
        const ref = adminDb.collection('tasks').doc(params.id);
        const snap = await ref.get();
        if (!snap.exists) return NextResponse.json({ error: 'Task non trovato' }, { status: 404 });
        const task = { id: snap.id, ...(snap.data() as Omit<Task, 'id'>) } as Task;
        if (!task.briefId || task.status !== 'In Approvazione Cliente') return NextResponse.json({ ok: false, reason: 'non da consegnare' });

        const [clientSnap, briefSnap, clientUsers, meSnap] = await Promise.all([
            adminDb.collection('clients').doc(task.clientId).get(),
            adminDb.collection('briefs').doc(task.briefId).get(),
            adminDb.collection('users').where('clientId', '==', task.clientId).get(),
            adminDb.collection('users').doc(user.uid).get(),
        ]);
        const clientName = String(clientSnap.get('name') || 'il cliente');
        const briefTitle = String(briefSnap.get('title') || briefSnap.get('projectName') || '');
        const portal = clientUsers.docs.filter((d) => d.get('role') === 'Cliente' && d.get('status') !== 'Inattivo').map((d) => ({ email: String(d.get('email') || ''), name: String(d.get('name') || clientName) })).filter((u) => u.email);
        const clienti = portal.length ? portal : (clientSnap.get('email') ? [{ email: String(clientSnap.get('email')), name: clientName }] : []);
        const base = process.env.APP_BASE_URL || 'https://hub.wrdigital.it';
        const link = `${base}/clients/${task.clientId}/consegne`;
        const files = filesOf(task.attachments);

        const prova = !CONSEGNE_VISIBILI_AI_CLIENTI;
        const to = prova ? [{ email: String(meSnap.get('email') || user.email || ''), name: String(meSnap.get('name') || '') }].filter((u) => u.email) : clienti;
        const mail = consegnaEmail({ taskTitle: task.title, briefTitle, clientName, link, files, ...(prova ? { prova: { destinatari: clienti.map((c) => c.email) } } : {}) });
        const results = await Promise.all(to.map((r) => sendEmailServerAction(r.email, r.name, mail.subject, mail.html, 'W[r]Digital', 'hub@wrdigital.it')));

        await ref.update({ deliverySentAt: new Date().toISOString() });
        return NextResponse.json({ ok: true, prova, sent: results.filter((r) => r.success).length, to: to.map((r) => r.email) });
    } catch (error) {
        console.error('[task consegna]', error);
        return NextResponse.json({ error: 'Invio non riuscito' }, { status: 500 });
    }
}
