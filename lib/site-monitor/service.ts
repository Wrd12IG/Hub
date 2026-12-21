/**
 * lib/site-monitor/service.ts
 *
 * Il collante usato dalle route: legge il cliente, lancia la scansione con le dipendenze vere e crea i task.
 * Solo server. La chiave Firecrawl è `SITE_MONITOR_FIRECRAWL_KEY` (una dedicata, non quella di Sellbird).
 */
import { budgetFromEnv } from './budget';
import { createFirecrawlClient } from './firecrawl';
import { checkUrl, fetchText } from './net';
import { scanSite, type ScanResult } from './scan';
import { firestoreStore, type FindingRecord, type MonitorState } from './store';
import { reconcileFindings, type TaskSnapshot } from './reconcile';
import { createSingleTaskForFindings, createTasksForFindings, firestoreTaskPort, type CreateTasksResult } from './tasks';

export const SCAN_INTERVAL_DAYS = 30;

export class MonitorConfigError extends Error {}

export interface ClientRunResult { scan: ScanResult['scan']; tasks: CreateTasksResult | null }

async function loadClient(clientId: string) {
    const { adminDb } = await import('@/lib/firebase-admin');
    const snap = await adminDb.collection('clients').doc(clientId).get();
    if (!snap.exists) return null;
    return { name: String(snap.get('name') ?? clientId), websiteUrl: String(snap.get('websiteUrl') ?? '').trim() };
}

function normalizeSite(raw: string): string {
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export async function runClientScan(clientId: string, opts: { dryRun?: boolean; createTasks?: boolean; now?: Date } = {}): Promise<ClientRunResult> {
    const apiKey = process.env.SITE_MONITOR_FIRECRAWL_KEY;
    if (!apiKey) throw new MonitorConfigError('SITE_MONITOR_FIRECRAWL_KEY non configurata');
    const client = await loadClient(clientId);
    if (!client) throw new MonitorConfigError('cliente non trovato');
    if (!client.websiteUrl) throw new MonitorConfigError('il cliente non ha un sito registrato');

    const now = opts.now ?? new Date();
    const store = await firestoreStore();
    const result = await scanSite(clientId, normalizeSite(client.websiteUrl), {
        firecrawl: createFirecrawlClient({ apiKey }), store, checkUrl, fetchText, budget: budgetFromEnv(), now, dryRun: opts.dryRun,
    });

    let tasks: CreateTasksResult | null = null;
    if (opts.createTasks && !opts.dryRun) {
        const state = await store.getState(clientId);
        tasks = await createTasksForFindings(clientId, client.name, result.findings, state?.assigneeIds ?? [], firestoreTaskPort(), now);
        if (tasks.updated.length) await store.saveFindings(clientId, tasks.updated);
    }
    return { scan: result.scan, tasks };
}

/** I problemi scelti a mano dalla pagina diventano un solo task. */
export async function createTasksNow(clientId: string, fingerprints: string[] | undefined, now = new Date()): Promise<CreateTasksResult> {
    const client = await loadClient(clientId);
    if (!client) throw new MonitorConfigError('cliente non trovato');
    const store = await firestoreStore();
    const state = await store.getState(clientId);
    const records: FindingRecord[] = await store.getFindings(clientId);
    const res = await createSingleTaskForFindings(clientId, client.name, records, state?.assigneeIds ?? [], firestoreTaskPort(), now, { only: fingerprints ? new Set(fingerprints) : undefined });
    if (res.updated.length) await store.saveFindings(clientId, res.updated);
    return res;
}

/** Clienti da scansionare oggi: con sito, non spenti, mai scansionati o ultima scansione oltre l'intervallo. Più vecchi per primi. */
export function dueClients(rows: Array<{ id: string; websiteUrl: string; state: MonitorState | null }>, now: Date): string[] {
    const limit = now.getTime() - SCAN_INTERVAL_DAYS * 86_400_000;
    return rows
        .filter((r) => r.websiteUrl.trim() && r.state?.enabled !== false && (!r.state?.lastScanAt || Date.parse(r.state.lastScanAt) <= limit))
        .sort((a, b) => Date.parse(a.state?.lastScanAt ?? '1970-01-01') - Date.parse(b.state?.lastScanAt ?? '1970-01-01'))
        .map((r) => r.id);
}

/**
 * Allinea i problemi di un cliente con i task collegati e con le esclusioni (vedi reconcile.ts), e salva quelli che cambiano.
 * `onlyOpen`: legge solo i problemi aperti (più leggero, per l'elenco dei siti); senza, anche quelli risolti chiudendo un task
 * (per riaprirli se il task è stato riaperto). `taskId`: solo i problemi di quel task.
 */
export async function syncClientFindings(clientId: string, opts: { onlyOpen?: boolean; taskId?: string } = {}): Promise<{ changed: number; open: number }> {
    const { adminDb } = await import('@/lib/firebase-admin');
    const col = adminDb.collection('clients').doc(clientId).collection('siteFindings');
    const snap = opts.taskId
        ? await col.where('taskId', '==', opts.taskId).get()
        : opts.onlyOpen ? await col.where('status', 'in', ['nuovo', 'task_creato']).get() : await col.get();
    const records = snap.docs.map((d) => d.data() as FindingRecord);
    const store = await firestoreStore();
    const [state, global] = await Promise.all([store.getState(clientId), store.getGlobalExclusions()]);
    const exclusions = [...global, ...(state?.exclusions ?? [])];

    const ids = Array.from(new Set(records.map((r) => r.taskId).filter((x): x is string => typeof x === 'string' && x.length > 0)));
    const tasks = new Map<string, TaskSnapshot | null>();
    for (let i = 0; i < ids.length; i += 100) {
        const docs = await adminDb.getAll(...ids.slice(i, i + 100).map((id) => adminDb.collection('tasks').doc(id)));
        for (const d of docs) {
            if (!d.exists) { tasks.set(d.id, null); continue; }
            const iso = (v: any) => (typeof v === 'string' ? v : v?.toDate?.().toISOString());
            tasks.set(d.id, { status: String(d.get('status') ?? ''), statusChangedAt: iso(d.get('statusChangedAt')), updatedAt: iso(d.get('updatedAt')), approvals: d.get('approvals') ?? [] });
        }
    }
    const changed = reconcileFindings(records, tasks, exclusions, new Date().toISOString());
    if (changed.length) await store.saveFindings(clientId, changed);
    const byFp = new Map(records.map((r) => [r.fingerprint, r]));
    for (const c of changed) byFp.set(c.fingerprint, c);
    const open = Array.from(byFp.values()).filter((r) => r.status === 'nuovo' || r.status === 'task_creato').length;
    return { changed: changed.length, open };
}
