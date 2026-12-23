/**
 * lib/client-area.ts
 *
 * Le pagine che l'accesso «Cliente» può aprire: tutte del proprio cliente. Pura (nessun I/O), così si prova con un test.
 * Il layout la usa sia per rimandare chi esce dall'area, sia per NON mostrare lo spinner di caricamento sulle pagine
 * consentite (prima lo spinner compariva ovunque tranne che sui risultati, e PED e Brief restavano bloccati).
 */

/** Sezioni del cliente oltre alla home: risultati, piano editoriale (PED), brief e chat con il team. */
import { PED_VISIBILE_AI_CLIENTI } from './client-ped';

// «/consegne» è sempre nell'elenco così lo staff la prova con «Vedi come il cliente»; la pagina stessa la mostra al cliente
// solo quando CONSEGNE_VISIBILI_AI_CLIENTI (lib/brief-flow.ts) è acceso.
export const CLIENT_AREA_SECTIONS: readonly string[] = PED_VISIBILE_AI_CLIENTI ? ['/risultati', '/piano-marketing', '/editorial-plan', '/briefs', '/consegne', '/chat'] : ['/risultati', '/piano-marketing', '/briefs', '/consegne', '/chat'];

export function isClientAreaPath(pathname: string, clientId: string): boolean {
    const home = `/clients/${clientId}`;
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    return path === home || CLIENT_AREA_SECTIONS.some((p) => path === `${home}${p}` || path.startsWith(`${home}${p}/`));
}
