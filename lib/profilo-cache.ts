/**
 * Copia locale del profilo di chi è entrato (più permessi di ruolo e priorità dei task), per aprire l'Hub subito:
 * al caricamento la si usa e intanto si rilegge da Firestore. Niente dati finanziari: il profilo non li contiene
 * (stipendio e costo orario stanno nell'area riservata). Scade dopo 14 giorni.
 */
const KEY = 'hub:profilo:';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export type ProfiloCache<P, R, S> = { profile: P; perms: R; prio: S; at: number };

export function leggiProfilo<P, R, S>(uid: string, now = Date.now(), storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): ProfiloCache<P, R, S> | null {
    try {
        const raw = storage?.getItem(KEY + uid);
        if (!raw) return null;
        const c = JSON.parse(raw) as ProfiloCache<P, R, S>;
        if (!c?.profile || typeof c.at !== 'number' || now - c.at > MAX_AGE_MS) return null;
        if ((c.profile as any).status === 'Inattivo') return null;
        return c;
    } catch { return null; }
}

export function scriviProfilo<P, R, S>(uid: string, profile: P, perms: R, prio: S, now = Date.now(), storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): void {
    try { storage?.setItem(KEY + uid, JSON.stringify({ profile, perms, prio, at: now })); } catch { /* spazio pieno o privato: pazienza */ }
}

export function cancellaProfili(storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null): void {
    try {
        if (!storage) return;
        for (let i = storage.length - 1; i >= 0; i--) { const k = storage.key(i); if (k?.startsWith(KEY)) storage.removeItem(k); }
    } catch { /* niente */ }
}
