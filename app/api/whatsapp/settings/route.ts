import { NextRequest, NextResponse } from 'next/server';
import { encryptToken, forbiddenResponse, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { createKapsoWebhook, deleteKapsoWebhook, historyMessageToEvent, listKapsoMessages, listKapsoNumbers } from '@/lib/whatsapp/kapso';
import { apiKeyOf, getWaSettings, newSecret, recentConversations, saveWaEvent, saveWaSettings, sealSecret, type WaNumberSetting } from '@/lib/whatsapp/store';
import { FieldValue } from 'firebase-admin/firestore';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET/POST /api/whatsapp/settings — collegamento a Kapso, solo amministratori.
 * La chiave API e i segreti non tornano mai al browser: si vede solo se ci sono. L'unica eccezione è il segreto del
 * collegamento «a mano», mostrato una volta sola a chi lo crea perché va incollato nella dashboard di Kapso.
 */
async function denyUnlessAdmin(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const user = await getAppUser(auth.uid);
    if (user?.role !== 'Amministratore' || (user as any)?.status === 'Inattivo') return forbiddenResponse('Solo gli amministratori gestiscono il collegamento WhatsApp.');
    return null;
}

const webhookUrlFor = (request: NextRequest) => `${new URL(request.url).origin}/api/whatsapp/webhook`;

async function state(request: NextRequest) {
    const s = await getWaSettings();
    return {
        hasApiKey: !!s.apiKeyEnc,
        apiKeySetAt: s.apiKeySetAt || null,
        numbers: Object.values(s.numbers || {}).map((n) => ({ phoneNumberId: n.phoneNumberId, display: n.display, name: n.name, connectedAt: n.connectedAt })),
        manual: s.manualSecretEnc ? { createdAt: s.manualSecretAt || null } : null,
        webhookUrl: webhookUrlFor(request),
        recent: await recentConversations(10).catch(() => []),
    };
}

export async function GET(request: NextRequest) {
    const denied = await denyUnlessAdmin(request);
    if (denied) return denied;
    return NextResponse.json(await state(request));
}

export async function POST(request: NextRequest) {
    const denied = await denyUnlessAdmin(request);
    if (denied) return denied;
    const body = await request.json().catch(() => ({})) as { action?: string; apiKey?: string; cursor?: { number: number; after: string | null } | null };

    try {
        if (body.action === 'saveKey') {
            const key = String(body.apiKey || '').trim();
            if (key.length < 10 || /\s/.test(key)) return NextResponse.json({ error: 'La chiave API non sembra completa.' }, { status: 400 });
            await listKapsoNumbers(key); // prova subito che Kapso la accetta, prima di salvarla
            await saveWaSettings({ apiKeyEnc: encryptToken(key), apiKeySetAt: new Date().toISOString() });
            return NextResponse.json(await state(request));
        }

        if (body.action === 'connect') {
            const s = await getWaSettings();
            const apiKey = apiKeyOf(s);
            if (!apiKey) return NextResponse.json({ error: 'Prima salva la chiave API di Kapso.' }, { status: 400 });
            // Il numero di prova (Sandbox) di Kapso non si collega: serve solo per le prove nella dashboard di Kapso
            const all = await listKapsoNumbers(apiKey);
            const found = all.filter((n) => !/sandbox/i.test(n.name));
            for (const n of all.filter((x) => /sandbox/i.test(x.name))) {
                const old = s.numbers?.[n.phoneNumberId];
                if (old?.webhookId) await deleteKapsoWebhook(apiKey, n.phoneNumberId, old.webhookId);
            }
            if (found.length === 0) return NextResponse.json({ error: 'Su Kapso non c\'è ancora nessun numero collegato. Per il numero di prova usa «Collega a mano».' }, { status: 400 });
            const numbers: Record<string, WaNumberSetting> = {};
            for (const n of found) {
                const old = s.numbers?.[n.phoneNumberId];
                if (old?.webhookId) await deleteKapsoWebhook(apiKey, n.phoneNumberId, old.webhookId);
                const secret = newSecret();
                const webhookId = await createKapsoWebhook(apiKey, n.phoneNumberId, webhookUrlFor(request), secret);
                numbers[n.phoneNumberId] = { ...n, webhookId, secretEnc: sealSecret(secret), connectedAt: new Date().toISOString() };
            }
            await saveWaSettings({ numbers: FieldValue.delete() });
            await saveWaSettings({ numbers });
            return NextResponse.json(await state(request));
        }

        if (body.action === 'importHistory') {
            // Storico da Kapso (le chat sincronizzate col collegamento, fino a 6 mesi): a pezzi da ~40 secondi.
            // Il browser richiama con il cursore finché `done`. I messaggi già salvati si saltano.
            const s = await getWaSettings();
            const apiKey = apiKeyOf(s);
            if (!apiKey) return NextResponse.json({ error: 'Prima salva la chiave API di Kapso.' }, { status: 400 });
            const numbers = Object.values(s.numbers || {}).map((n) => n.phoneNumberId);
            // Le chat tra i nostri numeri (es. col numero di prova di Kapso) non sono clienti: si saltano
            const own = new Set(Object.values(s.numbers || {}).map((n) => n.display.replace(/\D/g, '')).concat(['56920403095']));
            const stop = Date.now() + 40_000;
            let i = body.cursor?.number ?? 0;
            let after = body.cursor?.after ?? null;
            let saved = 0, seen = 0;
            while (i < numbers.length && Date.now() < stop) {
                const page = await listKapsoMessages(apiKey, numbers[i], after || undefined);
                for (const raw of page.data) {
                    const ev = historyMessageToEvent(raw, numbers[i]);
                    if (!ev || own.has(ev.contactPhone)) continue;
                    seen++;
                    if ((await saveWaEvent(ev, 0, { history: true })) === 'saved') saved++;
                }
                if (page.after) after = page.after; else { i++; after = null; }
            }
            const done = i >= numbers.length;
            return NextResponse.json({ done, cursor: done ? null : { number: i, after }, saved, seen });
        }

        if (body.action === 'manualSecret') {
            const secret = newSecret();
            await saveWaSettings({ manualSecretEnc: sealSecret(secret), manualSecretAt: new Date().toISOString() });
            return NextResponse.json({ ...(await state(request)), manualSecret: secret });
        }

        if (body.action === 'removeManual') {
            await saveWaSettings({ manualSecretEnc: FieldValue.delete(), manualSecretAt: FieldValue.delete() });
            return NextResponse.json(await state(request));
        }

        if (body.action === 'disconnect') {
            const s = await getWaSettings();
            const apiKey = apiKeyOf(s);
            if (apiKey) for (const n of Object.values(s.numbers || {})) if (n.webhookId) await deleteKapsoWebhook(apiKey, n.phoneNumberId, n.webhookId);
            await saveWaSettings({ apiKeyEnc: FieldValue.delete(), apiKeySetAt: FieldValue.delete(), numbers: FieldValue.delete(), manualSecretEnc: FieldValue.delete(), manualSecretAt: FieldValue.delete() });
            return NextResponse.json(await state(request));
        }

        return NextResponse.json({ error: 'Azione sconosciuta' }, { status: 400 });
    } catch (e) {
        return NextResponse.json({ error: (e as Error)?.message || 'Errore con Kapso' }, { status: 502 });
    }
}
