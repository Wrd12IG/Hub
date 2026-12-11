/**
 * Aggiornamento incrementale di una lista da onSnapshot: si convertono solo i documenti cambiati (docChanges) e gli altri
 * restano lo stesso oggetto. Prima ogni modifica a un task riconvertiva tutti i ~5.500 task (e ogni consumer si ridisegnava
 * con oggetti nuovi); ora si tocca solo quello cambiato. Puro sul modello di snapshot, così si testa.
 */
export type DocChangeLike = { type: 'added' | 'modified' | 'removed'; doc: { id: string; data: () => any } };

export function creaListaIncrementale<T extends { id: string }>(convert: (id: string, data: any) => T) {
    const map = new Map<string, T>();
    let list: T[] = [];
    return {
        /** Applica i cambiamenti e restituisce la lista nuova (o la stessa se non è cambiato niente). */
        applica(changes: readonly DocChangeLike[]): T[] {
            if (!changes.length) return list;
            for (const c of changes) {
                if (c.type === 'removed') map.delete(c.doc.id);
                else map.set(c.doc.id, convert(c.doc.id, c.doc.data()));
            }
            list = Array.from(map.values());
            return list;
        },
        reset() { map.clear(); list = []; },
    };
}
