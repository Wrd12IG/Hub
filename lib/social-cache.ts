/**
 * Copia dei pannelli social della scheda (Instagram, Facebook, LinkedIn) su Firestore: clients/{id}/cache/soc1_….
 *
 * Windsor impiega 8-12 s a lettura e la cache di Next dura 5 minuti, quindi chi apriva la sezione dopo un po' aspettava
 * 15 s e più. Ora: copia di meno di 30 minuti → si usa; copia più vecchia (fino a 7 giorni) → torna subito con
 * `_cache.stale = true` e la pagina rilegge in sottofondo con `fresh=1`; niente copia → si legge Windsor e la si salva.
 */
import { adminDb } from '@/lib/firebase-admin';

export const SOCIAL_FRESH_MS = 30 * 60 * 1000;
export const SOCIAL_STALE_MAX_MS = 7 * 24 * 60 * 60 * 1000;

/** Chiave del documento: piattaforma, account e periodo (solo caratteri ammessi da Firestore). */
export function socialCacheKey(platform: string, accountId: string, period: string): string {
    return `soc1_${platform}_${accountId}_${period}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 300);
}

/** Lo stato di una copia letta alle `now`: fresca, scaduta ma utilizzabile, o da buttare. */
export function socialCacheState(computedAt: string | undefined, now = Date.now()): 'fresh' | 'stale' | 'expired' {
    const t = computedAt ? Date.parse(computedAt) : NaN;
    if (!Number.isFinite(t)) return 'expired';
    const age = now - t;
    if (age < SOCIAL_FRESH_MS) return 'fresh';
    return age < SOCIAL_STALE_MAX_MS ? 'stale' : 'expired';
}

/** Legge la copia: il payload con `_cache` ({ computedAt, stale }) oppure null se manca o è troppo vecchia. */
export async function readSocialCache(clientId: string, key: string): Promise<any | null> {
    const snap = await adminDb.collection('clients').doc(clientId).collection('cache').doc(key).get().catch(() => null);
    const d = snap?.exists ? (snap.data() as any) : null;
    if (!d?.payload) return null;
    const state = socialCacheState(d.computedAt);
    if (state === 'expired') return null;
    try {
        const payload = typeof d.payload === 'string' ? JSON.parse(d.payload) : d.payload;
        return { ...payload, _cache: { computedAt: d.computedAt, stale: state === 'stale' } };
    } catch { return null; }
}

/** Salva la copia (come stringa JSON: niente limiti sugli undefined o sulle chiavi annidate). Gli errori non fermano la risposta. */
export async function writeSocialCache(clientId: string, key: string, payload: unknown): Promise<void> {
    const computedAt = new Date().toISOString();
    await adminDb.collection('clients').doc(clientId).collection('cache').doc(key)
        .set({ computedAt, payload: JSON.stringify(payload) })
        .catch((e: any) => console.error('[social-cache] copia non scritta:', e?.message));
}
