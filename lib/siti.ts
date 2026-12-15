/**
 * lib/siti.ts
 *
 * La sezione «Siti» della barra laterale (/siti): tutto quello che riguarda i siti dei clienti in un posto solo
 * (panoramica, controllo/monitor, Search Console e Analytics di ogni cliente). Per ora solo per chi è in elenco:
 * è una sezione di prova, voluta da Giada per sé. Pura.
 */

/** Chi vede la sezione Siti: Giada Morena. */
export const SITI_USER_IDS: readonly string[] = ['qqZVLiwTHTVFjzr2DwNYjN39aXh1'];

export function canSeeSiti(user: { id?: string } | null | undefined): boolean {
    return !!user?.id && SITI_USER_IDS.includes(user.id);
}

/** Le schede della sezione. */
export const SITI_TABS = [
    { href: '/siti', label: 'Panoramica' },
    { href: '/site-monitor', label: 'Controllo siti' },
] as const;

/** Da quanti giorni non si controlla il sito (null = mai). */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return null;
    return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}

/** Oltre questi giorni senza controllo il sito va riguardato. */
export const SITO_STALE_DAYS = 14;
