import { getUserAvatar } from '@/lib/utils';
import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, denyUnlessClientAllowed } from '@/lib/api-auth';
import { clientChatId, membriChatCliente, testoMessaggio } from '@/lib/client-chat';

export const dynamic = 'force-dynamic';

/*
 * La chat del cliente con il team (lib/client-chat.ts).
 * GET: crea la conversazione se manca (o aggiunge i nuovi membri) e restituisce membri e ultimi messaggi.
 * POST { text }: scrive un messaggio, se chi scrive è nella chat; avvisa gli altri membri dello staff.
 * Passa dal server così il cliente non ha bisogno di permessi in più su Firestore, e l'anteprima dell'amministratore
 * può leggere senza diventare membro (ma non scrivere).
 */

const toIso = (v: unknown): string => {
    if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') return (v as { toDate: () => Date }).toDate().toISOString();
    if (typeof v === 'string') return v;
    return new Date(0).toISOString();
};

async function assicuraChat(clientId: string) {
    const client = await adminDb.collection('clients').doc(clientId).get();
    if (!client.exists) return null;
    const c = client.data() ?? {};
    const clientUsers = await adminDb.collection('users').where('clientId', '==', clientId).get();
    const clientUserIds = clientUsers.docs.filter((u) => u.data().role === 'Cliente' && u.data().status !== 'Inattivo').map((u) => u.id);
    const ref = adminDb.collection('conversations').doc(clientChatId(clientId));
    const snap = await ref.get();
    const existing = snap.exists ? ((snap.data()?.memberIds as string[]) ?? []) : [];
    const memberIds = membriChatCliente(c, clientUserIds, existing);
    if (!snap.exists) {
        await ref.set({ memberIds, type: 'group_channel', name: `Cliente · ${c.name ?? clientId}`, clientId, clientChat: true, createdAt: new Date().toISOString(), updatedAt: Timestamp.now() });
    } else if (memberIds.length !== existing.length) {
        await ref.update({ memberIds });
    }
    return { ref, memberIds, clientName: (c.name as string) ?? '' };
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessClientAllowed(user.uid, params.id);
    if (denied) return denied;
    try {
        const chat = await assicuraChat(params.id);
        if (!chat) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
        const [msgs, people] = await Promise.all([
            chat.ref.collection('messages').orderBy('timestamp', 'desc').limit(100).get(),
            Promise.all(chat.memberIds.map((id) => adminDb.collection('users').doc(id).get())),
        ]);
        const members = people.filter((p) => p.exists).map((p) => {
            const d = p.data() as { name?: string; avatar?: string; role?: string; mansione?: string };
            return { id: p.id, name: d.name ?? '', avatar: (d.role !== 'Cliente' ? getUserAvatar({ avatar: d.avatar, name: d.name }) : d.avatar) ?? null, staff: d.role !== 'Cliente', mansione: d.mansione ?? null };
        });
        const messages = msgs.docs
            .map((m) => { const d = m.data(); return { id: m.id, text: String(d.text ?? ''), senderId: String(d.senderId ?? d.userId ?? ''), timestamp: toIso(d.timestamp), deleted: !!d.deleted }; })
            .filter((m) => !m.deleted)
            .reverse();
        return NextResponse.json({ conversationId: chat.ref.id, canWrite: chat.memberIds.includes(user.uid), members, messages });
    } catch (error) {
        console.error('[client chat GET]', error);
        return NextResponse.json({ error: 'Errore nel caricamento della chat' }, { status: 500 });
    }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessClientAllowed(user.uid, params.id);
    if (denied) return denied;
    try {
        const body = await request.json().catch(() => ({}));
        const t = testoMessaggio(body?.text);
        if ('error' in t) return NextResponse.json({ error: t.error }, { status: 400 });
        const chat = await assicuraChat(params.id);
        if (!chat) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
        if (!chat.memberIds.includes(user.uid)) return NextResponse.json({ error: 'Solo chi partecipa alla chat può scrivere.' }, { status: 403 });

        const now = Timestamp.now();
        const message = { text: t.text, senderId: user.uid, userId: user.uid, attachments: [], timestamp: now, replyCount: 0, reactions: {}, replyTo: null };
        const added = await chat.ref.collection('messages').add(message);
        await chat.ref.update({ lastMessage: { ...message, id: added.id, timestamp: now.toDate().toISOString() }, updatedAt: now });

        // Avviso agli altri membri dello staff (in app), come fa la chat dello staff.
        const sender = await adminDb.collection('users').doc(user.uid).get();
        const senderName = (sender.data()?.name as string) || chat.clientName || 'Il cliente';
        const preview = t.text.length > 50 ? `${t.text.slice(0, 50)}...` : t.text;
        const others = chat.memberIds.filter((id) => id !== user.uid);
        const people = await Promise.all(others.map((id) => adminDb.collection('users').doc(id).get()));
        await Promise.all(people.filter((p) => p.exists && p.data()?.role !== 'Cliente').map((p) =>
            adminDb.collection('users').doc(p.id).collection('notifications').add({
                userId: p.id, type: 'chat_message', title: '💬 Nuovo messaggio', text: `${senderName}: ${preview}`, category: 'chat', priority: 'normal',
                link: `/chat?conversationId=${chat.ref.id}`, resourceId: chat.ref.id, resourceType: 'conversation',
                isRead: false, timestamp: new Date().toISOString(), emailSent: false, chatSent: false, metadata: { senderName, preview },
            })));
        return NextResponse.json({ ok: true, id: added.id });
    } catch (error) {
        console.error('[client chat POST]', error);
        return NextResponse.json({ error: 'Messaggio non inviato, riprova.' }, { status: 500 });
    }
}
