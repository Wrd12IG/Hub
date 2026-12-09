/**
 * lib/clienti.ts
 *
 * La lista Clienti della nuova interfaccia: per ogni cliente cosa è collegato, come va, cosa serve adesso e l'ultimo
 * lavoro fatto. Pura: la pagina porta righe (da /api/cruscotto), task e persone; qui si decide testo e ordine.
 */
import type { Task } from './data';
import type { ClientRow } from './cruscotto';
import { isClosedTask, isWaitingOnClient, CLIENT_WAIT_REMINDER_DAYS } from './task-model';
import { taskSince } from './staff-todo';

export const PROFILE_LABEL: Record<string, string> = {
    auto: 'Concessionaria', ecommerce: 'E-commerce', locale: 'Locale e servizi', b2b: 'B2B', social: 'Solo social',
};

export type NeedKind = 'source' | 'down' | 'waiting' | 'posts' | 'data' | 'none';

export interface Need {
    kind: NeedKind;
    text: string;
    /** 0 = più urgente. */
    rank: number;
}

const FAILED_PREFIX = 'Fonti che non hanno risposto: ';

/**
 * Cosa serve a questo cliente, in una riga. Una sola cosa, la più urgente: la lista serve a scegliere chi aprire,
 * i dettagli sono nella scheda. Ordine: fonte ferma, in calo, task fermo dal cliente, post fermi, dati da inserire.
 */
export function needOf(row: ClientRow, clientTasks: Task[], now: Date): Need {
    const failed = row.alerts.find((a) => a.startsWith(FAILED_PREFIX));
    if (failed) return { kind: 'source', text: `Fonte ferma: ${failed.slice(FAILED_PREFIX.length).replace(/\.$/, '')}`, rank: 0 };
    if (row.alerts.some((a) => a.startsWith('Nessuna fonte'))) return { kind: 'source', text: 'Nessuna fonte collegata: niente report né mail KPI', rank: 0 };
    if (row.state === 'down') return { kind: 'down', text: row.headline ?? 'In calo sul mese prima', rank: 1 };
    const waiting = clientTasks
        .filter((t) => isWaitingOnClient(t) && !isClosedTask(t))
        .map((t) => ({ t, days: daysSince(taskSince(t), now) }))
        .filter((x) => x.days !== null && x.days > CLIENT_WAIT_REMINDER_DAYS)
        .sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
    if (waiting.length) {
        const w = waiting[0];
        return { kind: 'waiting', text: `${waiting.length === 1 ? 'Un task fermo' : `${waiting.length} task fermi`} dal cliente da ${w.days} giorni: ${w.t.title}`, rank: 2 };
    }
    if (row.pendingPosts > 0) return { kind: 'posts', text: `${row.pendingPosts} ${row.pendingPosts === 1 ? 'post aspetta' : 'post aspettano'} il suo ok`, rank: 3 };
    const data = row.alerts.find((a) => a.startsWith('Dato reale') || a.startsWith('Dati reali'));
    if (data) return { kind: 'data', text: data.replace(/\.$/, ''), rank: 4 };
    if (row.alerts.length) return { kind: 'data', text: row.alerts[0].replace(/\.$/, ''), rank: 4 };
    return { kind: 'none', text: 'Niente in sospeso', rank: 9 };
}

export interface LastWork { title: string; at: string; userId: string | null }

/** L'ultimo task toccato per questo cliente (cambio di stato o modifica), o null. */
export function lastWorkOf(clientTasks: Task[]): LastWork | null {
    let best: LastWork | null = null;
    for (const t of clientTasks) {
        const at = t.statusChangedAt ?? t.updatedAt ?? t.createdAt;
        if (!at) continue;
        if (!best || at > best.at) best = { title: t.title, at, userId: t.assignedUserId ?? null };
    }
    return best;
}

/** «oggi», «ieri», «3 g fa», «2 sett. fa», «1 mese fa»: quanto tempo fa, come si dice. */
export function agoLabel(iso: string, now: Date): string {
    const ms = now.getTime() - Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const days = Math.floor(ms / 86_400_000);
    if (days <= 0) return 'oggi';
    if (days === 1) return 'ieri';
    if (days < 14) return `${days} g fa`;
    if (days < 60) return `${Math.floor(days / 7)} sett. fa`;
    const months = Math.floor(days / 30);
    return months === 1 ? '1 mese fa' : `${months} mesi fa`;
}

export interface ListEntry { row: ClientRow; need: Need; last: LastWork | null; sources: number }

/** Le righe della lista, con «cosa serve» e «ultimo lavoro», ordinate per urgenza o per nome. */
export function buildList(rows: ClientRow[], tasks: Task[], now: Date, order: 'need' | 'name'): ListEntry[] {
    const byClient: Record<string, Task[]> = {};
    for (const t of tasks) (byClient[t.clientId] ??= []).push(t);
    const entries = rows.map((row) => {
        const ct = byClient[row.id] ?? [];
        return { row, need: needOf(row, ct, now), last: lastWorkOf(ct), sources: Object.values(row.sources).filter(Boolean).length };
    });
    const byName = (a: ListEntry, b: ListEntry) => a.row.name.localeCompare(b.row.name, 'it', { sensitivity: 'base' });
    return order === 'name' ? entries.sort(byName) : entries.sort((a, b) => a.need.rank - b.need.rank || byName(a, b));
}

/** Filtra per testo (nome) e profilo. */
export function filterList(entries: ListEntry[], q: string, profile: string | null): ListEntry[] {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => (!needle || e.row.name.toLowerCase().includes(needle)) && (!profile || (e.row.kpiProfile ?? 'none') === profile));
}

function daysSince(iso: string | undefined, now: Date): number | null {
    if (!iso) return null;
    const ms = now.getTime() - Date.parse(iso);
    return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : null;
}

// ── Ordinamento per colonna (clic sull'intestazione) ──

export type SortKey = 'name' | 'sources' | 'state' | 'need' | 'referente' | 'last';
export type SortDir = 'asc' | 'desc';

/** Al primo clic su una colonna: per i numeri prima i più alti, per l'andamento prima chi cala, per il resto A→Z. */
export const FIRST_DIR: Record<SortKey, SortDir> = { name: 'asc', sources: 'desc', state: 'asc', need: 'asc', referente: 'asc', last: 'desc' };

/** Andamento dal peggio al meglio; chi non ha la fotografia sempre in fondo. */
const STATE_RANK: Record<string, number> = { down: 0, flat: 1, up: 2, unknown: 3 };

/**
 * Ordina le righe per la colonna scelta. A parità, per nome. Le righe senza valore (niente fotografia, nessun
 * referente, nessun task) restano in fondo in entrambe le direzioni: in cima non dicono niente.
 */
export function sortList(entries: ListEntry[], key: SortKey, dir: SortDir, referenteOf: (clientId: string) => string | null): ListEntry[] {
    const byName = (a: ListEntry, b: ListEntry) => a.row.name.localeCompare(b.row.name, 'it', { sensitivity: 'base' });
    const value = (e: ListEntry): string | number | null => {
        switch (key) {
            case 'name': return e.row.name.toLowerCase();
            case 'sources': return e.sources;
            case 'state': return e.row.state ? STATE_RANK[e.row.state] ?? 3 : null;
            case 'need': return e.need.rank;
            case 'referente': return referenteOf(e.row.id)?.toLowerCase() ?? null;
            case 'last': return e.last ? Date.parse(e.last.at) || 0 : null;
        }
    };
    const sign = dir === 'asc' ? 1 : -1;
    return [...entries].sort((a, b) => {
        const va = value(a), vb = value(b);
        if (va === null && vb === null) return byName(a, b);
        if (va === null) return 1;
        if (vb === null) return -1;
        const c = typeof va === 'string' ? va.localeCompare(vb as string, 'it', { sensitivity: 'base' }) : va - (vb as number);
        return c !== 0 ? c * sign : byName(a, b);
    });
}
