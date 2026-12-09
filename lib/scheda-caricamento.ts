/*
 * La nota «Sto caricando…» delle sotto-schede della scheda cliente: le pagine dentro mostrano solo blocchi grigi mentre
 * caricano, e da soli sembrano un errore.
 */

/** Dopo quanti secondi di attesa diciamo che ci sta mettendo più del solito. */
export const SLOW_AFTER_S = 20;

/** Gli scheletri grigi delle pagine (Skeleton usa animate-shimmer, alcune pagine animate-pulse). */
export const SKELETON_SELECTOR = '.animate-shimmer, .animate-pulse';

/** Testo della nota di caricamento: normale, poi «più del solito» dopo SLOW_AFTER_S secondi. */
export function loadingMessage(label: string, seconds: number): { title: string; detail: string; slow: boolean } {
    const slow = seconds >= SLOW_AFTER_S;
    return slow
        ? { title: `Sto ancora caricando ${label}`, detail: 'Ci sta mettendo più del solito: la piattaforma risponde lentamente. Puoi aspettare o riprovare.', slow }
        : { title: `Sto caricando ${label}…`, detail: seconds >= 3 ? `Di solito bastano pochi secondi · ${seconds} s` : 'Di solito bastano pochi secondi', slow };
}

