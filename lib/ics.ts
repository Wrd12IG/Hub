/**
 * lib/ics.ts
 *
 * Lettura di un calendario iCal (il formato che Google Calendar espone all'«indirizzo segreto in formato iCal») e piano
 * di sincronizzazione con le attività dell'Hub. Logica pura, senza rete: la rete sta in lib/calendar-sync.ts.
 *
 * Si importano gli eventi singoli. Gli eventi ricorrenti (RRULE) vengono contati e saltati: espanderli bene è un lavoro
 * a parte e per shooting e fiere non serve.
 */

export interface IcsEvent {
    uid: string;
    title: string;
    /** ISO in UTC. */
    start: string;
    end: string;
    allDay: boolean;
    description?: string;
    location?: string;
    status?: string;
    recurring: boolean;
    cancelled: boolean;
}

/** Le righe lunghe sono «piegate» (continuano con spazio/tab): si srotolano. */
export function unfoldIcs(text: string): string[] {
    return text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function unescape(v: string): string {
    return v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

/** L'offset (in minuti) di un fuso IANA a una certa data: serve per leggere le ore «di parete» con TZID. */
function tzOffsetMinutes(tz: string, at: Date): number {
    try {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
        const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
        const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
        return Math.round((asUtc - at.getTime()) / 60000);
    } catch { return 0; }
}

/** DTSTART/DTEND → { iso, allDay }. Senza TZID e senza «Z» si assume l'ora italiana (è un calendario dell'agenzia). */
export function parseIcsDate(value: string, params: Record<string, string>, defaultTz = 'Europe/Rome'): { iso: string; allDay: boolean } | null {
    const v = value.trim();
    if (params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
        const y = +v.slice(0, 4), m = +v.slice(4, 6), d = +v.slice(6, 8);
        // Un giorno intero: mezzanotte «di parete» nel fuso di default, così localDay() lo rimette nel giorno giusto
        const guess = Date.UTC(y, m - 1, d);
        const off = tzOffsetMinutes(defaultTz, new Date(guess));
        return { iso: new Date(guess - off * 60000).toISOString(), allDay: true };
    }
    const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
    if (!m) return null;
    const [, Y, Mo, D, h, mi, s, z] = m;
    const wall = Date.UTC(+Y, +Mo - 1, +D, +h, +mi, s ? +s : 0);
    if (z) return { iso: new Date(wall).toISOString(), allDay: false };
    const tz = params.TZID || defaultTz;
    // Due passaggi: l'offset dipende dalla data stessa (ora legale)
    let off = tzOffsetMinutes(tz, new Date(wall));
    off = tzOffsetMinutes(tz, new Date(wall - off * 60000));
    return { iso: new Date(wall - off * 60000).toISOString(), allDay: false };
}

/** Tutti i VEVENT del file. Gli eventi senza inizio o senza UID si saltano. */
export function parseIcs(text: string): IcsEvent[] {
    const out: IcsEvent[] = [];
    let cur: Record<string, { value: string; params: Record<string, string> }> | null = null;
    for (const line of unfoldIcs(text)) {
        if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
        if (line === 'END:VEVENT') {
            if (cur) {
                const ev = toEvent(cur);
                if (ev) out.push(ev);
            }
            cur = null; continue;
        }
        if (!cur) continue;
        const i = line.indexOf(':'); if (i < 0) continue;
        const head = line.slice(0, i); const value = line.slice(i + 1);
        const [name, ...rawParams] = head.split(';');
        const params: Record<string, string> = {};
        for (const p of rawParams) { const j = p.indexOf('='); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, ''); }
        // RECURRENCE-ID: istanza modificata di una ricorrenza → la trattiamo come ricorrente (saltata)
        cur[name.toUpperCase()] = { value, params };
    }
    return out;
}

function toEvent(f: Record<string, { value: string; params: Record<string, string> }>): IcsEvent | null {
    const uid = f.UID?.value?.trim(); if (!uid) return null;
    const st = f.DTSTART ? parseIcsDate(f.DTSTART.value, f.DTSTART.params) : null; if (!st) return null;
    let en = f.DTEND ? parseIcsDate(f.DTEND.value, f.DTEND.params) : null;
    if (!en) {
        // Senza fine: un giorno intero per le date, un'ora per gli orari
        const s = new Date(st.iso).getTime();
        en = { iso: new Date(s + (st.allDay ? 86_400_000 : 3_600_000)).toISOString(), allDay: st.allDay };
    }
    let endIso = en.iso;
    // Nei file iCal la fine di un giorno intero è ESCLUSA (il giorno dopo a mezzanotte): la riportiamo alle 23:59 dell'ultimo giorno
    if (st.allDay) endIso = new Date(new Date(en.iso).getTime() - 60_000).toISOString();
    const status = f.STATUS?.value?.trim().toUpperCase();
    return {
        uid, title: unescape(f.SUMMARY?.value ?? '') || '(senza titolo)',
        start: st.iso, end: endIso, allDay: st.allDay,
        description: f.DESCRIPTION ? unescape(f.DESCRIPTION.value) || undefined : undefined,
        location: f.LOCATION ? unescape(f.LOCATION.value) || undefined : undefined,
        status, recurring: !!f.RRULE || !!f['RECURRENCE-ID'], cancelled: status === 'CANCELLED',
    };
}

export interface SyncExisting { id: string; externalId: string; title: string; startTime?: string; endTime?: string; notes?: string }
export interface SyncPlan {
    create: IcsEvent[];
    update: { id: string; ev: IcsEvent }[];
    /** Attività importate in passato che nel file non ci sono più (o sono annullate). */
    remove: string[];
    skippedRecurring: number;
    /** Eventi fuori finestra (troppo vecchi): non si toccano. */
    ignoredOld: number;
}

/**
 * Confronta gli eventi del file con le attività già importate (quelle con externalId) e dice cosa creare, aggiornare,
 * togliere. Si guardano solo gli eventi da `since` in poi: lo storico lontano non serve nell'Hub.
 */
export function syncPlan(events: IcsEvent[], existing: SyncExisting[], since: Date): SyncPlan {
    const plan: SyncPlan = { create: [], update: [], remove: [], skippedRecurring: 0, ignoredOld: 0 };
    const byUid = new Map(existing.map((e) => [e.externalId, e]));
    const seen = new Set<string>();
    for (const ev of events) {
        if (ev.recurring) { plan.skippedRecurring++; continue; }
        if (new Date(ev.end) < since) { plan.ignoredOld++; continue; }
        if (ev.cancelled) continue; // se esisteva, resterà tra quelle da togliere
        seen.add(ev.uid);
        const ex = byUid.get(ev.uid);
        if (!ex) { plan.create.push(ev); continue; }
        const notes = noteOf(ev);
        if (ex.title !== ev.title || ex.startTime !== ev.start || ex.endTime !== ev.end || (ex.notes ?? '') !== notes) plan.update.push({ id: ex.id, ev });
    }
    for (const ex of existing) {
        if (seen.has(ex.externalId)) continue;
        // Si tolgono solo quelle da `since` in poi: le vecchie restano come storico
        if (ex.endTime && new Date(ex.endTime) < since) continue;
        plan.remove.push(ex.id);
    }
    return plan;
}

/** Le note dell'attività: descrizione dell'evento più il luogo. */
export function noteOf(ev: IcsEvent): string {
    return [ev.location ? `📍 ${ev.location}` : '', ev.description ?? ''].filter(Boolean).join('\n').trim();
}
