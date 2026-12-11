/** Filtro dei menu con ricerca (components/search-select.tsx). Puro, così si testa. */
export const SEARCH_SEP = '\u241F';
const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Filtro della ricerca: la voce resta solo se contiene ogni parola scritta (nome, parole chiave o titolo del gruppo),
 * non lettere sparse come il filtro predefinito di cmdk («dal» non deve trovare «Digitalitis»). L'id dopo SEARCH_SEP non conta.
 */
export function filtraVoce(value: string, search: string): number {
    const testo = fold(value.split(SEARCH_SEP)[0]);
    const parole = fold(search).split(/\s+/).filter(Boolean);
    if (!parole.length) return 1;
    if (!parole.every((p) => testo.includes(p))) return 0;
    return testo.startsWith(parole[0]) || testo.includes(` ${parole[0]}`) ? 1 : 0.5;
}

