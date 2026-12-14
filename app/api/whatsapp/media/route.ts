import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, isStaffUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { apiKeyOf, copyAttachment, getWaSettings } from '@/lib/whatsapp/store';
import type { WaAttachment } from '@/lib/whatsapp/kapso';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * POST /api/whatsapp/media { conversationId, messageId, index } — un allegato che si vede solo col link di Kapso (es.
 * dallo storico) e il link non si apre più: lo copia nel nostro archivio e aggiorna il messaggio. Solo staff.
 */
export async function POST(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    if (!isStaffUser(await getAppUser(auth.uid))) return forbiddenResponse();
    const body = await request.json().catch(() => ({})) as { conversationId?: string; messageId?: string; index?: number };
    const convId = String(body.conversationId || '').replace(/[^A-Za-z0-9_]/g, '');
    const msgId = String(body.messageId || '').replace(/\//g, '_');
    const i = Number(body.index);
    if (!convId || !msgId || !Number.isInteger(i) || i < 0) return NextResponse.json({ error: 'Richiesta non valida.' }, { status: 400 });

    const ref = adminDb.collection('waConversations').doc(convId).collection('messages').doc(msgId);
    const snap = await ref.get();
    const atts = (snap.get('attachments') || []) as WaAttachment[];
    const a = atts[i];
    if (!a) return NextResponse.json({ error: 'Allegato non trovato.' }, { status: 404 });
    if (a.url) return NextResponse.json({ url: a.url });
    const copied = await copyAttachment(a, `whatsapp/${convId}/${msgId}-${i}`, Date.now() + 25_000, apiKeyOf(await getWaSettings()));
    if (!copied.url) return NextResponse.json({ error: 'Il file non si scarica più da WhatsApp.' }, { status: 404 });
    atts[i] = copied;
    await ref.update({ attachments: JSON.parse(JSON.stringify(atts)) });
    return NextResponse.json({ url: copied.url });
}
