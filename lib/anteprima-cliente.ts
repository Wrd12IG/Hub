/*
 * Anteprima «come lo vede il cliente»: un amministratore apre l'Hub con gli occhi di un utente Cliente, senza la sua
 * password. Vale solo per la scheda del browser in cui la si attiva (sessionStorage) e solo per gli amministratori:
 * per tutti gli altri non cambia niente. È una vista: le API rispondono comunque all'amministratore.
 */

const KEY = 'hub.anteprimaCliente';
export const ANTEPRIMA_EVENT = 'hub:anteprima-cliente';

export function leggiAnteprima(): string | null {
    try { return typeof window === 'undefined' ? null : window.sessionStorage.getItem(KEY); } catch { return null; }
}

export function impostaAnteprima(clientId: string | null): void {
    try {
        if (clientId) window.sessionStorage.setItem(KEY, clientId);
        else window.sessionStorage.removeItem(KEY);
    } catch { /* senza sessionStorage l'anteprima resta solo in memoria per questo caricamento */ }
    try { window.dispatchEvent(new CustomEvent(ANTEPRIMA_EVENT, { detail: clientId })); } catch { /* niente */ }
}

/** L'utente da mostrare alle pagine: in anteprima un amministratore diventa «Cliente» del cliente scelto. */
export function utenteVisto<U extends { role?: string; clientId?: string }>(user: U | null, anteprima: string | null): U | null {
    if (!user || !anteprima || user.role !== 'Amministratore') return user;
    return { ...user, role: 'Cliente', clientId: anteprima };
}
