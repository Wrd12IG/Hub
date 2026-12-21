/**
 * lib/site-monitor/reconcile.ts
 *
 * Tiene allineati i problemi del Monitor con i task e con le esclusioni. Funzioni PURE (niente database): chi chiama legge
 * problemi, task ed esclusioni, e salva quelli che cambiano.
 *
 *  - task chiuso (Approvato o archiviato) → i suoi problemi passano a «Risolto» (con data e chi l'ha approvato);
 *  - task riaperto → tornano «Task creato»;
 *  - task eliminato → tornano «Da gestire» («nuovo») e perdono il legame col task;
 *  - un problema aperto su una risorsa esclusa (pattern sull'indirizzo) → «Ignorato».
 */
import type { FindingRecord } from './store';
import type { Finding } from './types';

/** Escluse per tutti i siti se non c'è altro salvato: le icone Renew delle schede usato MotorK/StockSparK, parte del modello del fornitore. */
export const DEFAULT_GLOBAL_EXCLUSIONS = ['//cars/seals/'];
export const MAX_EXCLUSIONS = 50;

/** Il task com'è ora (null = non esiste più). */
export interface TaskSnapshot {
    status: string;
    statusChangedAt?: string;
    updatedAt?: string;
    approvals?: Array<{ userId?: string; timestamp?: string }>;
}

const CLOSED = new Set(['Approvato', 'Annullato']);
export const isClosedTask = (status: string | undefined) => !!status && CLOSED.has(status);
const OPEN = new Set(['nuovo', 'task_creato']);
export const isOpenFinding = (f: Pick<FindingRecord, 'status'>) => OPEN.has(f.status);

/** Pulisce una lista di pattern scritti a mano: righe vuote via, doppioni via, al massimo MAX_EXCLUSIONS, 200 caratteri l'uno. */
export function cleanExclusions(raw: unknown): string[] {
    const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/\r?\n/) : [];
    const out: string[] = [];
    for (const x of list) {
        if (typeof x !== 'string') continue;
        const p = x.trim().slice(0, 200);
        if (p && !out.includes(p)) out.push(p);
        if (out.length >= MAX_EXCLUSIONS) break;
    }
    return out;
}

/** Un pattern è un pezzo d'indirizzo (senza maiuscole/minuscole); `*` vale «qualunque cosa». */
export function matchesPattern(target: string, pattern: string): boolean {
    const t = target.toLowerCase();
    const p = pattern.toLowerCase();
    if (!p.includes('*')) return t.includes(p);
    const re = new RegExp(p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*'));
    return re.test(t);
}

/** La risorsa del problema: l'immagine o il link quando la chiave è un indirizzo, altrimenti la pagina. */
export function resourceOf(f: Pick<Finding, 'key' | 'url'>): string {
    return /^https?:\/\//i.test(f.key) ? f.key : f.url;
}

export function isExcluded(f: Pick<Finding, 'key' | 'url'>, patterns: string[]): boolean {
    if (!patterns.length) return false;
    const r = resourceOf(f);
    return patterns.some((p) => matchesPattern(r, p));
}

/** Il pattern proposto per «Ignora sempre»: la cartella della risorsa (per //cars/seals/200/renew.png → //cars/seals/200/). */
export function suggestPattern(f: Pick<Finding, 'key' | 'url'>): string {
    const r = resourceOf(f);
    try {
        const u = new URL(r);
        const dir = u.pathname.replace(/[^/]*$/, '');
        return dir.length > 1 ? dir : u.host + u.pathname;
    } catch {
        return r;
    }
}

/**
 * I problemi che cambiano stato. `tasks` contiene i task collegati che sono stati cercati: chiave presente con null = task eliminato,
 * chiave assente = non cercato (il problema non si tocca).
 */
export function reconcileFindings(records: FindingRecord[], tasks: Map<string, TaskSnapshot | null>, exclusions: string[], nowIso: string): FindingRecord[] {
    const out: FindingRecord[] = [];
    for (const f of records) {
        if (isOpenFinding(f) && isExcluded(f, exclusions)) {
            out.push({ ...f, status: 'ignorato', ignoredVia: 'esclusione', ignoredAt: nowIso });
            continue;
        }
        if (!f.taskId || !tasks.has(f.taskId)) continue;
        const task = tasks.get(f.taskId) ?? null;
        if (f.status === 'task_creato') {
            if (!task) out.push({ ...f, status: 'nuovo', taskId: null });
            else if (isClosedTask(task.status)) {
                const approver = task.status === 'Approvato' ? task.approvals?.[task.approvals.length - 1]?.userId : undefined;
                out.push({ ...f, status: 'risolto', resolvedVia: 'task', resolvedAt: task.statusChangedAt || task.updatedAt || nowIso, resolvedBy: approver ?? null });
            }
        } else if (f.status === 'risolto' && f.resolvedVia === 'task') {
            if (!task) out.push({ ...f, status: 'nuovo', taskId: null, resolvedVia: null, resolvedAt: null, resolvedBy: null });
            else if (!isClosedTask(task.status)) out.push({ ...f, status: 'task_creato', resolvedVia: null, resolvedAt: null, resolvedBy: null });
        }
    }
    return out;
}
