import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { resolveSender } from '@/lib/monthly-mail-settings';
import { buildResetEmail, extractOobCode, hubResetLink, isEmail } from '@/lib/password-reset';

/**
 * POST /api/auth/password-reset  { email }
 *
 * Manda la mail per reimpostare la password con un link alla pagina del Hub (vedi lib/password-reset.ts), non a quella di Firebase.
 * Risponde sempre { ok: true } quando l'indirizzo è valido, che l'account esista o no: non si rivela chi ha un account.
 * Se l'invio non si può fare (SMTP mancante o in errore) risponde 503 e la pagina ripiega sulla mail standard di Firebase.
 */
export async function POST(request: NextRequest) {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!isEmail(email)) return NextResponse.json({ error: 'Email non valida' }, { status: 400 });

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS || process.env.BREVO_API_KEY;
    if (!host || !user || !pass) return NextResponse.json({ error: 'Invio non disponibile' }, { status: 503 });

    let firebaseLink: string;
    let name: string | undefined;
    try {
        firebaseLink = await adminAuth.generatePasswordResetLink(email);
        const u = await adminAuth.getUserByEmail(email).catch(() => null);
        name = u?.displayName || undefined;
    } catch (e: any) {
        const code = String(e?.code ?? e?.errorInfo?.code ?? '');
        if (code.includes('user-not-found') || code.includes('email-not-found')) return NextResponse.json({ ok: true });
        console.error('[password-reset] link non generato:', code || e?.message);
        return NextResponse.json({ error: 'Invio non disponibile' }, { status: 503 });
    }
    const oobCode = extractOobCode(firebaseLink);
    if (!oobCode) return NextResponse.json({ error: 'Invio non disponibile' }, { status: 503 });

    const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const mail = buildResetEmail(hubResetLink(origin, oobCode), name);
    try {
        const notif = await adminDb.collection('settings').doc('notifications').get().then((s) => (s.exists ? s.data() : undefined)).catch(() => undefined);
        const sender = resolveSender(undefined, notif);
        const transporter = nodemailer.createTransport({ host, port: parseInt(process.env.SMTP_PORT || '587'), secure: false, auth: { user, pass } });
        const info = await transporter.sendMail({ from: `"${sender.name}" <${sender.address}>`, to: email, subject: mail.subject, html: mail.html, text: mail.text });
        if ((info.rejected ?? []).length) {
            console.error('[password-reset] destinatario rifiutato');
            return NextResponse.json({ error: 'Invio non disponibile' }, { status: 503 });
        }
        console.log(`[password-reset] mail inviata id=${info.messageId}`);
        return NextResponse.json({ ok: true });
    } catch (e: any) {
        console.error('[password-reset] invio fallito:', e?.message);
        return NextResponse.json({ error: 'Invio non disponibile' }, { status: 503 });
    }
}
