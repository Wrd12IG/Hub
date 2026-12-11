/**
 * Le aree dei tipi di attività (sottocategorie del menu «Tipo di attività» nel task). Il campo `category` sta sul
 * documento activityTypes e si cambia in Admin → Attività dei task; i tipi senza area finiscono in «Altro».
 */
export const ACTIVITY_CATEGORIES = ['Sito web', 'SEO e analisi', 'Social', 'Grafica e video', 'ADV ed email', 'Cliente e strategia'] as const;
export const ACTIVITY_CATEGORY_OTHER = 'Altro';

export function activityCategoryOf(t: { category?: string | null } | null | undefined): string {
    const c = (t?.category ?? '').trim();
    return c || ACTIVITY_CATEGORY_OTHER;
}

/** I tipi raggruppati per area, nell'ordine delle aree (poi quelle non previste, poi «Altro»), nomi in ordine alfabetico. */
export function groupByCategory<T extends { name: string; category?: string | null }>(types: readonly T[]): { category: string; items: T[] }[] {
    const map = new Map<string, T[]>();
    for (const t of types) {
        const c = activityCategoryOf(t);
        map.set(c, [...(map.get(c) ?? []), t]);
    }
    const known = ACTIVITY_CATEGORIES as readonly string[];
    const rank = (c: string) => (c === ACTIVITY_CATEGORY_OTHER ? 1e6 : known.includes(c) ? known.indexOf(c) : 1e3);
    return Array.from(map.entries())
        .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'it'))
        .map(([category, items]) => ({ category, items: items.slice().sort((a, b) => a.name.localeCompare(b.name, 'it')) }));
}
