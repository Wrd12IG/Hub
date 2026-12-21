import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { verifyAuth, getAppUser, forbiddenResponse, unauthorizedResponse } from '@/lib/api-auth';
import { isAdminUser } from '@/lib/roles';
import { extractOobCode, hubResetLink } from '@/lib/password-reset';

export const dynamic = 'force-dynamic';

/**
 * POST /api/users/[id]/reset-link  (solo amministratori)
 *
 * Il link per scegliere una nuova password, da mandare alla persona su un altro canale (WhatsApp, a voce): porta alla pagina
 * del Hub /login/nuova-password, che gli antivirus delle caselle aziendali non consumano. Vale un'ora e una volta sola.
 * La password la sceglie la persona: chi genera il link non la vede mai.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
    const me = await verifyAuth(request);
    if (!me) return unauthorizedResponse();
    if (!isAdminUser(await getAppUser(me.uid))) return forbiddenResponse('Solo gli amministratori.');

    const snap = await adminDb.collection('users').doc(params.id).get();
    const email = String(snap.get('email') ?? '').trim();
    if (!snap.exists || !email) return NextResponse.json({ error: 'Utente senza email.' }, { status: 404 });

    try {
        const oobCode = extractOobCode(await adminAuth.generatePasswordResetLink(email));
        if (!oobCode) throw new Error('codice mancante');
        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
        console.log(`[reset-link] generato da ${me.uid} per ${params.id}`);
        return NextResponse.json({ link: hubResetLink(origin, oobCode), email });
    } catch (e: any) {
        const code = String(e?.code ?? e?.errorInfo?.code ?? '');
        if (code.includes('not-found')) return NextResponse.json({ error: 'Questa email non ha un account di accesso.' }, { status: 404 });
        console.error('[reset-link] errore:', code || e?.message);
        return NextResponse.json({ error: 'Link non generato. Riprova.' }, { status: 500 });
    }
}
