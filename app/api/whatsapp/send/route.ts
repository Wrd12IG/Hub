import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getAppUser, isStaffUser, unauthorizedResponse, forbiddenResponse, verifyAuth } from '@/lib/api-auth';
import { canReplyFreely, sendKapsoText } from '@/lib/whatsapp/kapso';
import { apiKeyOf, getWaSettings, saveSentMessage } from '@/lib/whatsapp/store';

export const dynamic = 'force-dynamic';

/**
 * POST /api/whatsapp/send { conversationId, text } — risponde a un cliente dall'Inbox. Solo staff (per ora solo chi
 * amministra vede l'Inbox). Dentro le 24 ore dall'ultimo messaggio del cliente si scrive liberamente; oltre WhatsApp
 * accetta solo modelli approvati da Meta, e qui si blocca prima di provarci.
 */
export async function POST(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const user = await getAppUser(auth.uid);
    if (!isStaffUser(user)) return forbiddenResponse();

    const body = await request.json().catch(() => ({})) as { conversationId?: string; text?: string };
    const text = String(body.text || '').trim();
    const convId = String(body.conversationId || '').replace(/[^A-Za-z0-9_]/g, '');
    if (!convId || !text) return NextResponse.json({ error: 'Manca il testo del messaggio.' }, { status: 400 });
    if (text.length > 4096) return NextResponse.json({ error: 'Il messaggio è troppo lungo (massimo 4096 caratteri).' }, { status: 400 });

    const conv = await adminDb.collection('waConversations').doc(convId).get();
    if (!conv.exists) return NextResponse.json({ error: 'Conversazione non trovata.' }, { status: 404 });
    if (!canReplyFreely(conv.get('lastInboundAt'))) {
        return NextResponse.json({ error: 'Sono passate più di 24 ore dall\'ultimo messaggio del cliente: WhatsApp accetta solo un modello approvato.' }, { status: 409 });
    }
    const apiKey = apiKeyOf(await getWaSettings());
    if (!apiKey) return NextResponse.json({ error: 'WhatsApp non è collegato (manca la chiave di Kapso).' }, { status: 503 });

    try {
        const id = await sendKapsoText(apiKey, String(conv.get('phoneNumberId')), String(conv.get('contactPhone')), text);
        await saveSentMessage(convId, { id, text }, { uid: auth.uid, name: String((user as { name?: string } | null)?.name || '') });
        return NextResponse.json({ ok: true, id });
    } catch (e) {
        return NextResponse.json({ error: (e as Error)?.message || 'Invio non riuscito.' }, { status: 502 });
    }
}
