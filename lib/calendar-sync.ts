/**
 * lib/calendar-sync.ts
 *
 * Sincronizza un calendario condiviso dell'Hub con un Google Calendar (o qualunque iCal): scarica il file, lo legge con
 * lib/ics.ts e applica il piano alle calendarActivities (Admin SDK, lato server). Lo chiamano la route admin
 * «Sincronizza adesso» e il cron giornaliero.
 */
import { adminDb } from './firebase-admin';
import { noteOf, parseIcs, syncPlan, type IcsEvent, type SyncExisting } from './ics';
import type { SharedCalendar } from './data';
import { riconosciEvento, type ClienteRef } from './ics-clienti';

export interface SyncResult { created: number; updated: number; removed: number; skippedRecurring: number; total: number; error?: string }

/** Solo https e solo indirizzi che somigliano a un calendario: niente URL interni o file strani. */
export function isAcceptableIcsUrl(url: string): boolean {
    try {
        const u = new URL(url.trim());
        if (u.protocol !== 'https:') return false;
        if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) return false;
        return true;
    } catch { return false; }
}

const WINDOW_DAYS_BACK = 30;

export async function syncSharedCalendar(calendarId: string, opts: { now?: Date; fetchImpl?: typeof fetch } = {}): Promise<SyncResult> {
    const now = opts.now ?? new Date();
    const f = opts.fetchImpl ?? fetch;
    const ref = adminDb.collection('calendars').doc(calendarId);
    const snap = await ref.get();
    if (!snap.exists) throw new Error('Calendario non trovato');
    const cal = { id: snap.id, ...(snap.data() as Omit<SharedCalendar, 'id'>) };
    if (!cal.icsUrl || !isAcceptableIcsUrl(cal.icsUrl)) throw new Error('Questo calendario non ha un indirizzo iCal valido');

    const finish = async (r: SyncResult) => {
        await ref.set({ lastSyncAt: now.toISOString(), lastSync: r }, { merge: true });
        return r;
    };

    let text: string;
    try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20_000);
        const res = await f(cal.icsUrl, { signal: ctrl.signal, headers: { 'User-Agent': 'WRDigital-Hub/1.0' }, cache: 'no-store' as RequestCache });
        clearTimeout(t);
        if (!res.ok) return finish({ created: 0, updated: 0, removed: 0, skippedRecurring: 0, total: 0, error: `Google ha risposto ${res.status}` });
        text = await res.text();
    } catch (e: any) {
        return finish({ created: 0, updated: 0, removed: 0, skippedRecurring: 0, total: 0, error: e?.name === 'AbortError' ? 'Google non ha risposto in tempo' : (e?.message || 'Scaricamento non riuscito') });
    }
    return finish(await applyIcsToCalendar(cal, text, { now, removeMissing: true }));
}

/**
 * Applica il testo di un iCal a un calendario condiviso: crea, aggiorna e (se `removeMissing`) toglie le attività
 * importate che nel file non ci sono più. Lo usano la sincronizzazione dall'URL e l'import di un file .ics; nel secondo
 * caso non si toglie nulla (un file esportato a mano è una fotografia, non la fonte che si aggiorna).
 */
export async function applyIcsToCalendar(cal: SharedCalendar, text: string, opts: { now?: Date; removeMissing: boolean; allHistory?: boolean }): Promise<SyncResult> {
    const now = opts.now ?? new Date();
    const calendarId = cal.id;
    const userId = cal.defaultUserId || cal.createdBy || '';
    if (!/BEGIN:VCALENDAR/.test(text)) return { created: 0, updated: 0, removed: 0, skippedRecurring: 0, total: 0, error: "Il file non è un calendario iCal" };

    // Gli eventi come li si vuole nell'Hub: cliente riconosciuto dal titolo → «Shooting» + cliente, il resto nelle note
    // (lib/ics-clienti.ts). Si fa prima del piano, così titolo e note confrontati sono quelli che si salvano davvero.
    const clientsSnap = await adminDb.collection('clients').get();
    const clients: ClienteRef[] = clientsSnap.docs.map((d) => ({ id: d.id, name: String(d.get('name') ?? '') })).filter((c) => c.name);
    const extraOf = new Map<string, { clientIds: string[]; resource: string | null }>();
    const events = parseIcs(text).map((ev) => {
        const r = riconosciEvento(ev.title, clients, cal.resources);
        extraOf.set(ev.uid, { clientIds: r.clientIds, resource: r.resource });
        if (r.clientIds.length === 0) return ev;
        const description = [r.extra ? `Da Google: «${ev.title.trim()}»` : '', ev.description ?? ''].filter(Boolean).join('\n');
        return { ...ev, title: r.title, description: description || undefined };
    });
    // Dall'URL si guardano gli ultimi 30 giorni in poi; da un file esportato a mano si prende tutto (è storico voluto)
    const since = opts.allHistory ? new Date(0) : new Date(now.getTime() - WINDOW_DAYS_BACK * 86_400_000);
    const existingSnap = await adminDb.collection('calendarActivities').where('calendarId', '==', calendarId).get();
    const existing: SyncExisting[] = existingSnap.docs
        .filter((d) => d.get('externalId'))
        .map((d) => ({ id: d.id, externalId: String(d.get('externalId')), title: String(d.get('title') ?? ''), startTime: d.get('startTime'), endTime: d.get('endTime'), notes: d.get('notes') ?? undefined }));
    const plan = syncPlan(events, existing, since);
    if (!opts.removeMissing) plan.remove = [];
    // Cliente o risorsa riconosciuti ora ma non salvati allora (es. cliente aggiunto dopo): si aggiornano anche quelli
    const byUid = new Map(events.map((ev) => [ev.uid, ev]));
    const planned = new Set(plan.update.map((u) => u.id));
    for (const d of existingSnap.docs) {
        const uid = String(d.get('externalId') ?? ''); const ev = byUid.get(uid); const want = extraOf.get(uid);
        if (!ev || !want || planned.has(d.id) || new Date(ev.end) < since) continue;
        const have: string[] = Array.isArray(d.get('clientIds')) ? d.get('clientIds') : [];
        if (have.join(',') !== want.clientIds.join(',') || (d.get('resource') ?? null) !== want.resource) plan.update.push({ id: d.id, ev });
    }

    const toDoc = (ev: IcsEvent) => ({
        title: ev.title, startTime: ev.start, endTime: ev.end, notes: noteOf(ev) || null,
        calendarId, color: cal.color || null, externalId: ev.uid, externalSource: 'google-ics',
        clientIds: extraOf.get(ev.uid)?.clientIds ?? [], resource: extraOf.get(ev.uid)?.resource ?? null,
    });
    let batch = adminDb.batch(); let n = 0;
    const flush = async () => { if (n) { await batch.commit(); batch = adminDb.batch(); n = 0; } };
    const tick = async () => { n++; if (n >= 400) await flush(); };
    for (const ev of plan.create) {
        batch.set(adminDb.collection('calendarActivities').doc(), { ...toDoc(ev), userId, userIds: userId ? [userId] : [], createdAt: now.toISOString() });
        await tick();
    }
    for (const { id, ev } of plan.update) { batch.set(adminDb.collection('calendarActivities').doc(id), toDoc(ev), { merge: true }); await tick(); }
    for (const id of plan.remove) { batch.delete(adminDb.collection('calendarActivities').doc(id)); await tick(); }
    await flush();

    return { created: plan.create.length, updated: plan.update.length, removed: plan.remove.length, skippedRecurring: plan.skippedRecurring, total: events.filter((e) => !e.recurring && !e.cancelled).length };
}
