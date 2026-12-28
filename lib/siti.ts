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
    { href: '/siti/audit', label: 'Audit SEO e AI' },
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

/** Che rapporto abbiamo con il sito del cliente (campo `siteManaged` del cliente). Senza valore = da decidere. */
export type SitoGestione = 'realizzato' | 'gestito' | 'no';
export const GESTIONE_LABEL: Record<SitoGestione, string> = { realizzato: 'Fatto da noi', gestito: 'Gestito da noi', no: 'Non nostro' };
export const GESTIONI: SitoGestione[] = ['realizzato', 'gestito', 'no'];

export function leggiGestione(v: unknown): SitoGestione | null {
    return v === 'realizzato' || v === 'gestito' || v === 'no' ? v : null;
}

/** Un sito è «nostro» se l'abbiamo fatto o lo gestiamo. */
export const sitoNostro = (g: SitoGestione | null) => g === 'realizzato' || g === 'gestito';

/** Il controllo automatico salta i siti segnati come non nostri (crediti e task sprecati); quelli da decidere restano. */
export const daControllare = (g: SitoGestione | null) => g !== 'no';
