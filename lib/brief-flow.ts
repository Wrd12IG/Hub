/**
 * lib/brief-flow.ts
 *
 * Il flusso del brief, dalla richiesta del cliente al lavoro consegnato. Pura (nessun I/O), così si testa.
 *
 *   Il cliente manda il brief → lo staff crea i task (proposti uno per servizio, si confermano) → il brief segue i task
 *   → un task «post», approvato internamente, diventa un contenuto del PED
 *   → un task «non post», approvato internamente, va al cliente (area cliente «Consegne» + mail), che approva o chiede modifiche.
 *
 * Per ora la parte che vede il cliente (Consegne, mail) è spenta: CONSEGNE_VISIBILI_AI_CLIENTI. Lo staff la prova con
 * «Vedi come il cliente», e la mail arriva a chi ha approvato il task, segnata come prova.
 */
import type { ActivityType, Brief, BriefService, Task } from './data';
import { paroleDi } from './activity-suggest';

/** Accendere quando lo staff ha provato il flusso: il cliente vede «Consegne» e riceve la mail. */
export const CONSEGNE_VISIBILI_AI_CLIENTI = false;

/** L'area dei tipi di attività i cui task sono post (vanno sul PED). */
export const POST_CATEGORY = 'Social';

/** Il tipo di attività è da post? (area «Social» in Admin → Attività dei task) */
export function isPostActivity(activityType: string | null | undefined, activityTypes: readonly Pick<ActivityType, 'name' | 'category'>[]): boolean {
    if (!activityType) return false;
    const t = activityTypes.find((a) => a.name === activityType);
    return (t?.category ?? '').trim() === POST_CATEGORY;
}

/** Il task è un post? Vale la scelta fatta sul task; senza scelta decide l'area del tipo di attività. */
export function isPostTask(task: Pick<Task, 'isPost' | 'activityType'>, activityTypes: readonly Pick<ActivityType, 'name' | 'category'>[]): boolean {
    return typeof task.isPost === 'boolean' ? task.isPost : isPostActivity(task.activityType, activityTypes);
}

export interface TaskProposal {
    /** Chiave stabile della riga nella finestra (servizio o «extra-N»). */
    key: string;
    title: string;
    activityType: string;
    isPost: boolean;
    dueDate: string;
    description: string;
}

/** Parole che non dicono il tipo di lavoro («creazione», «gestione»…): non devono far scegliere un tipo a caso. */
const GENERICHE = new Set(['creazione', 'realizzazione', 'gestione', 'servizi', 'servizio', 'progettazione', 'nuovo', 'esistente', 'aziendali', 'aziendale', 'completo', 'campagne', 'campagna', 'per']);
const parole = (s: string) => paroleDi(s).filter((w) => !GENERICHE.has(w));

/** Servizi del brief → tipo di attività, quando le parole non bastano (nome del tipo come in Admin → Attività dei task). */
const INDIZI: readonly [RegExp, string[]][] = [
    [/landing/i, ['Creazione Landing Page', 'Creazione Landing  Page']],
    [/logo/i, ['Realizzazione logo']],
    [/flyer|volantin|brochure|depliant|manifest|poster|catalog|biglietti|carta intestata|packaging/i, ['Realizzazione grafica']],
    [/video|reel/i, ['Montaggio video']],
    [/foto|shooting|reportage|riprese/i, ['Shooting']],
    [/\bdem\b|newsletter|email/i, ['Creazione DEM']],
    [/\bseo\b/i, ['Ottimizzazione SEO', 'Seo']],
    [/restyling sito|manutenzione|aggiornamenti sito/i, ['Modifca sito web', 'Manutenzione Sito Web']],
    [/\bsito\b|e-?commerce/i, ['Creazione sito web']],
    [/stories|storie/i, ['Creazione IG stories']],
    [/social|post|contenuti/i, ['Programmazione post', 'Realizzazione Carosello']],
];

/** Il tipo di attività più vicino al nome di un servizio del brief; '' se non c'è niente di convincente. */
export function activityForService(serviceName: string, activityTypes: readonly Pick<ActivityType, 'name' | 'category'>[]): string {
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const byName = new Map(activityTypes.map((t) => [norm(t.name), t.name]));
    const words = new Set(parole(serviceName));
    let best = ''; let bestScore = 0;
    for (const t of activityTypes) {
        const overlap = parole(t.name).filter((w) => words.has(w)).length;
        if (overlap > bestScore || (overlap === bestScore && overlap > 0 && t.name.length < best.length)) { best = t.name; bestScore = overlap; }
    }
    if (bestScore > 0) return best;
    for (const [re, nomi] of INDIZI) {
        if (!re.test(serviceName)) continue;
        for (const n of nomi) { const hit = byName.get(norm(n)); if (hit) return hit; }
    }
    return '';
}

const riga = (label: string, v?: string | number | null) => (v === undefined || v === null || String(v).trim() === '' ? '' : `${label}: ${String(v).trim()}`);

/** La descrizione dei task: le parti del brief che servono a chi lavora, una per riga. */
export function briefSummary(brief: Partial<Brief>): string {
    return [
        riga('Obiettivo', brief.mainObjective),
        riga('Messaggi chiave', brief.keyMessages),
        riga('Slogan', brief.slogans),
        riga('Tono', brief.toneOfVoice),
        riga('Stile', brief.stylePreferences),
        riga('Formato', brief.formatDimensions),
        riga('Dove esce', brief.publishingPlatforms),
        riga('Riferimenti', brief.references),
        riga('Consegna', brief.deliveryMethods),
        riga('Note', brief.description),
    ].filter(Boolean).join('\n');
}

/**
 * I task da proporre per un brief: uno per servizio scelto dal cliente (nell'ordine del brief), col tipo di attività
 * più vicino al nome del servizio, «post» se il tipo è dell'area Social, scadenza = scadenza del brief.
 * Senza servizi propone un task solo, col titolo del brief.
 */
export function proposeBriefTasks(opts: {
    brief: Partial<Brief> & { selectedServiceIds?: string[] };
    services: readonly Pick<BriefService, 'id' | 'name'>[];
    activityTypes: readonly Pick<ActivityType, 'name' | 'category'>[];
    pastTasks?: readonly { title?: string | null; activityType?: string | null; clientId?: string | null }[];
}): TaskProposal[] {
    const { brief, services, activityTypes } = opts;
    const nomeBrief = (brief.title || brief.projectName || 'Richiesta del cliente').trim();
    const due = (brief.deadline ?? '').slice(0, 10);
    const description = briefSummary(brief);
    const scelti = (brief.selectedServiceIds ?? []).map((id) => services.find((s) => s.id === id)).filter((s): s is Pick<BriefService, 'id' | 'name'> => !!s);
    const voci = scelti.length ? scelti.map((s) => ({ key: s.id, nome: s.name })) : [{ key: 'brief', nome: '' }];
    return voci.map(({ key, nome }) => {
        const title = nome ? `${nome} · ${nomeBrief}` : nomeBrief;
        const activityType = activityForService(nome || nomeBrief, activityTypes);
        return { key, title, activityType, isPost: isPostActivity(activityType, activityTypes), dueDate: due, description };
    });
}

const CHIUSI: readonly Task['status'][] = ['Approvato'];

/**
 * Lo stato del brief che segue i suoi task (gli annullati non contano):
 *  - nessun task → resta com'è;
 *  - tutti approvati (anche dal cliente) → «Consegnato»;
 *  - altrimenti → «In Lavorazione» (anche se era già consegnato e si è aggiunto un task).
 * Una bozza resta bozza.
 */
export function briefStatusFromTasks(current: Brief['status'], tasks: readonly Pick<Task, 'status'>[]): Brief['status'] {
    if (current === 'Bozza') return current;
    const vivi = tasks.filter((t) => t.status !== 'Annullato');
    if (vivi.length === 0) return current;
    return vivi.every((t) => CHIUSI.includes(t.status)) ? 'Consegnato' : 'In Lavorazione';
}

/** Avanzamento da mostrare sul brief: quanti task chiusi su quanti (annullati esclusi). */
export function briefProgress(tasks: readonly Pick<Task, 'status'>[]): { done: number; total: number } {
    const vivi = tasks.filter((t) => t.status !== 'Annullato');
    return { done: vivi.filter((t) => CHIUSI.includes(t.status)).length, total: vivi.length };
}

/**
 * Dove va un task del brief quando lo staff lo approva:
 *  - «ped»: è un post → resta Approvato e diventa un contenuto del PED (se non lo è già);
 *  - «cliente»: non è un post → non si chiude, passa «In Approvazione Cliente» (Consegne + mail);
 *  - null: non è un task di un brief, o non è un'approvazione interna (es. l'approva il cliente da «In Approvazione Cliente").
 */
export function routeOnApproval(task: Pick<Task, 'briefId' | 'isPost' | 'status'>, nextStatus: Task['status'] | undefined): 'ped' | 'cliente' | null {
    if (!task.briefId || nextStatus !== 'Approvato') return null;
    if (task.status === 'In Approvazione Cliente') return null; // l'approvazione del cliente chiude il task
    return task.isPost ? 'ped' : 'cliente';
}

/** Un contenuto del PED nato da un task post del brief: bozza approvata internamente, nella data di uscita (o di scadenza). */
export function pedContentFromTask(task: Pick<Task, 'id' | 'title' | 'clientId' | 'description' | 'publicationDate' | 'dueDate' | 'projectId' | 'attachments'>, plainDescription: string) {
    const images = (task.attachments ?? []).map((a: any) => a?.url).filter((u: unknown): u is string => typeof u === 'string' && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(u));
    return {
        clientId: task.clientId,
        topic: task.title,
        format: 'Post Singolo',
        status: 'Approvato',
        publicationDate: (task.publicationDate || task.dueDate || '').slice(0, 10) || undefined,
        // La descrizione del task è il brief, non il testo che esce sul profilo: va in «focus»; il copy lo scrive chi pubblica
        copy: '',
        ...(plainDescription ? { focus: plainDescription.slice(0, 800) } : {}),
        facebook: false, instagram: true, linkedin: false, tiktok: false, youtube: false, gbp: false,
        taskId: task.id,
        taskIds: [task.id],
        ...(task.projectId ? { projectId: task.projectId } : {}),
        ...(images.length ? { imageUrls: images } : {}),
    };
}
