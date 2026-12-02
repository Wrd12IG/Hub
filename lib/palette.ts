/**
 * lib/palette.ts
 *
 * I colori con cui ognuno dipinge le proprie attività in calendario. C'è una tavolozza di base senza doppioni, e ogni
 * persona può sostituirla con la sua (users/<id>.colorPalette): la si vede nel form dell'attività, dove «Modifica palette»
 * la cambia per le volte successive.
 */

/** Otto colori distinguibili fra loro sulla carta (#F3F1EB) e sul bianco. */
export const DEFAULT_PALETTE = ['#F5C518', '#2E63E8', '#0E8A7E', '#7B4FE0', '#C4442A', '#F97316', '#D63384', '#64748B'];

export const MAX_PALETTE = 10;

const HEX = /^#[0-9a-f]{6}$/i;

/** Tiene solo esadecimali validi, senza doppioni, al massimo MAX_PALETTE; vuoto se non resta niente. */
export function normalizePalette(colors: unknown): string[] {
    if (!Array.isArray(colors)) return [];
    const out: string[] = [];
    for (const c of colors) {
        if (typeof c !== 'string') continue;
        const hex = c.trim().toLowerCase();
        if (!HEX.test(hex) || out.includes(hex)) continue;
        out.push(hex);
        if (out.length >= MAX_PALETTE) break;
    }
    return out;
}

/** La tavolozza di questa persona, o quella di base se non ne ha impostata una. */
export function userPalette(user: { colorPalette?: string[] } | null | undefined): string[] {
    const own = normalizePalette(user?.colorPalette);
    return own.length > 0 ? own : DEFAULT_PALETTE.map((c) => c.toLowerCase());
}

/** È la tavolozza di base (niente da salvare / «Ripristina» disattivo)? */
export function isDefaultPalette(colors: string[]): boolean {
    const a = normalizePalette(colors); const b = DEFAULT_PALETTE.map((c) => c.toLowerCase());
    return a.length === b.length && a.every((c, i) => c === b[i]);
}
