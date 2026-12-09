/*
 * La chat fra il cliente e il team: una conversazione per cliente (id fisso `clientchat-<id>`) nella stessa raccolta
 * della chat dello staff, così il team la ritrova nella pagina Chat. Membri: gli utenti Cliente di quel cliente, il
 * referente della scheda (socialManagerId) e chi lo gestisce (managedBy). Pura, per i test.
 */

export const clientChatId = (clientId: string) => `clientchat-${clientId}`;

export function membriChatCliente(
    client: { socialManagerId?: unknown; managedBy?: unknown },
    clientUserIds: string[],
    existing: string[] = [],
): string[] {
    const staff = [
        typeof client.socialManagerId === 'string' ? client.socialManagerId : null,
        ...(Array.isArray(client.managedBy) ? client.managedBy : []),
    ].filter((x): x is string => typeof x === 'string' && x.length > 0);
    // Chi era già nella chat resta: se un referente cambia, il nuovo si aggiunge ma lo storico non sparisce a nessuno.
    return Array.from(new Set([...existing, ...clientUserIds, ...staff]));
}

/** Il testo da salvare, o un errore da mostrare. */
export function testoMessaggio(raw: unknown): { text: string } | { error: string } {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) return { error: 'Scrivi un messaggio.' };
    if (text.length > 4000) return { error: 'Il messaggio è troppo lungo (massimo 4000 caratteri).' };
    return { text };
}
