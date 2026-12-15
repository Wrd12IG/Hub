import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { getAppUser, isStaffUser, unauthorizedResponse, forbiddenResponse, verifyAuth } from '@/lib/api-auth';
import { canReplyFreely, sendKapsoMedia, sendKapsoText } from '@/lib/whatsapp/kapso';
import { apiKeyOf, getWaSettings, saveSentMessage } from '@/lib/whatsapp/store';

export const dynamic = 'force-dynamic';

type Kind = 'image' | 'video' | 'audio' | 'document';
const KINDS: Kind[] = ['image', 'video', 'audio', 'document'];

/**
 * POST /api/whatsapp/send { conversationId, text?, attachment? } — risponde a un cliente dall'Inbox. Solo staff.
 * L'allegato è già nel nostro archivio (il browser lo carica): qui si accettano solo link di Firebase Storage.
 * Dentro le 24 ore dall'ultimo messaggio del cliente si scrive liberamente; oltre WhatsApp accetta solo modelli approvati.
 */
export async function POST(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const user = await getAppUser(auth.uid);
    if (!isStaffUser(user)) return forbiddenResponse();

    const body = await request.json().catch(() => ({})) as { conversationId?: string; text?: string; attachment?: { url?: string; kind?: string; mimeType?: string; fileName?: string } };
    const text = String(body.text || '').trim();
    const convId = String(body.conversationId || '').replace(/[^A-Za-z0-9_]/g, '');
    const att = body.attachment;
    if (att && (!att.url || !/^https:\/\/firebasestorage\.googleapis\.com\//.test(att.url) || !KINDS.includes(att.kind as Kind))) {
        return NextResponse.json({ error: 'Allegato non valido.' }, { status: 400 });
    }
    if (!convId || (!text && !att)) return NextResponse.json({ error: 'Scrivi un messaggio o scegli un file.' }, { status: 400 });
    if (text.length > 4096) return NextResponse.json({ error: 'Il messaggio è troppo lungo (massimo 4096 caratteri).' }, { status: 400 });

    // Conversazione e chiave di Kapso insieme (una lettura in meno da aspettare)
    const [conv, settings] = await Promise.all([adminDb.collection('waConversations').doc(convId).get(), getWaSettings()]);
    if (!conv.exists) return NextResponse.json({ error: 'Conversazione non trovata.' }, { status: 404 });
    if (!canReplyFreely(conv.get('lastLiveInboundAt'))) {
        return NextResponse.json({ error: 'Da qui si risponde entro 24 ore da un messaggio del cliente arrivato dopo il collegamento all\'Hub: rispondi dal telefono.' }, { status: 409 });
    }
    const apiKey = apiKeyOf(settings);
    if (!apiKey) return NextResponse.json({ error: 'WhatsApp non è collegato (manca la chiave di Kapso).' }, { status: 503 });

    const from = String(conv.get('phoneNumberId'));
    const to = String(conv.get('contactPhone'));
    const by = { uid: auth.uid, name: String((user as { name?: string } | null)?.name || '') };
    try {
        if (att) {
            const kind = att.kind as Kind;
            // L'audio non ha didascalia: il testo, se c'è, parte come messaggio a sé
            const id = await sendKapsoMedia(apiKey, from, to, kind, att.url!, kind === 'audio' ? undefined : text, att.fileName);
            await saveSentMessage(convId, { id, text: kind === 'audio' ? '' : text, attachment: { kind, url: att.url, mimeType: att.mimeType, fileName: att.fileName } }, by);
            if (kind === 'audio' && text) {
                const tid = await sendKapsoText(apiKey, from, to, text);
                await saveSentMessage(convId, { id: tid, text }, by);
            }
            return NextResponse.json({ ok: true, id });
        }
        const id = await sendKapsoText(apiKey, from, to, text);
        await saveSentMessage(convId, { id, text }, by);
        return NextResponse.json({ ok: true, id });
    } catch (e) {
        return NextResponse.json({ error: (e as Error)?.message || 'Invio non riuscito.' }, { status: 502 });
    }
}
