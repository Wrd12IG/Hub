import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/lib/firebase';

/**
 * Chiede la mail per reimpostare la password: prima quella del Hub (link alla pagina del Hub, che gli antivirus non
 * «consumano»), e se quella non si può mandare, la mail standard di Firebase. Lancia gli errori di Firebase come prima.
 */
export async function requestPasswordReset(email: string): Promise<void> {
    try {
        const r = await fetch('/api/auth/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
        if (r.ok) return;
        if (r.status === 400) {
            const err: any = new Error('invalid-email');
            err.code = 'auth/invalid-email';
            throw err;
        }
    } catch (e: any) {
        if (e?.code === 'auth/invalid-email') throw e;
    }
    await sendPasswordResetEmail(auth, email);
}
