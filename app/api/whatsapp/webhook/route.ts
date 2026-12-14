import { NextRequest, NextResponse } from 'next/server';
import { parseKapsoWebhook, signatureMatches } from '@/lib/whatsapp/kapso';
import { claimDelivery, releaseDelivery, saveWaEvent, webhookSecrets } from '@/lib/whatsapp/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * POST /api/whatsapp/webhook — i messaggi WhatsApp che arrivano da Kapso. Pubblico (lo chiama Kapso), ma accetta solo
 * corpi firmati con uno dei nostri segreti (X-Webhook-Signature, HMAC-SHA256). Kapso vuole il 200 entro 10 secondi e
 * ritenta tre volte: le consegne già lavorate si riconoscono da X-Idempotency-Key, i messaggi dal loro id WhatsApp.
 */
export async function POST(request: NextRequest) {
    const started = Date.now();
    const raw = await request.text();
    const signature = request.headers.get('x-webhook-signature');
    const secrets = await webhookSecrets().catch(() => [] as string[]);
    if (!secrets.some((s) => signatureMatches(raw, s, signature))) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }

    const deliveryKey = request.headers.get('x-idempotency-key');
    try {
        if (!(await claimDelivery(deliveryKey))) return NextResponse.json({ ok: true, duplicate: true });
    } catch (e) {
        console.error('[whatsapp webhook] idempotenza', (e as Error)?.message);
        return NextResponse.json({ error: 'Errore nel salvataggio' }, { status: 500 });
    }
    try {
        const events = parseKapsoWebhook(body, request.headers.get('x-webhook-event'));
        // Tetto a 8 secondi per tutto (copia degli allegati compresa): oltre, l'allegato resta sull'indirizzo di Kapso
        const deadline = started + 8_000;
        for (const ev of events) await saveWaEvent(ev, deadline);
    } catch (e) {
        // Errore nostro: si libera la chiave e si risponde 500, così il nuovo tentativo di Kapso viene lavorato
        console.error('[whatsapp webhook]', (e as Error)?.message);
        await releaseDelivery(deliveryKey);
        return NextResponse.json({ error: 'Errore nel salvataggio' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
}
