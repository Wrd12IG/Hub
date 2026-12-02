import { describe, expect, it } from 'vitest';
import { noteOf, parseIcs, parseIcsDate, syncPlan } from '@/lib/ics';

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
BEGIN:VEVENT
DTSTART:20261203T080000Z
DTEND:20261203T100000Z
UID:evt1@google.com
SUMMARY:ROVI SHOOTING
DESCRIPTION:Portare il drone\\, luci\\nSeconda riga
LOCATION:Giussano
STATUS:CONFIRMED
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261204
DTEND;VALUE=DATE:20261205
UID:evt2@google.com
SUMMARY:EDILPROPOSTE SHOOTING
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=Europe/Rome:20261210T140000
DTEND;TZID=Europe/Rome:20261210T150000
UID:evt3@google.com
SUMMARY:dalma pomeriggio con un titolo lungo che va
  a capo
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=Europe/Rome:20261201T090000
DTEND;TZID=Europe/Rome:20261201T100000
RRULE:FREQ=WEEKLY;BYDAY=TU
UID:rec@google.com
SUMMARY:Riunione
END:VEVENT
BEGIN:VEVENT
DTSTART:20261220T080000Z
DTEND:20261220T090000Z
UID:gone@google.com
SUMMARY:Annullata
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR
`;

describe('parseIcs', () => {
    const evs = parseIcs(ICS);
    it('legge UTC, giorni interi (fine inclusa alle 23:59), TZID e righe piegate', () => {
        expect(evs).toHaveLength(5);
        expect(evs[0]).toMatchObject({ uid: 'evt1@google.com', title: 'ROVI SHOOTING', start: '2026-12-03T08:00:00.000Z', end: '2026-12-03T10:00:00.000Z', allDay: false, location: 'Giussano' });
        expect(evs[0].description).toBe('Portare il drone, luci\nSeconda riga');
        const d = evs[1];
        expect(d.allDay).toBe(true);
        expect(new Date(d.start).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })).toMatch(/^0?4\/12\/2026, 00:00:00$/);
        expect(new Date(d.end).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })).toMatch(/^0?4\/12\/2026, 23:59:00$/);
        expect(evs[2].title).toBe('dalma pomeriggio con un titolo lungo che va a capo');
        expect(evs[2].start).toBe('2026-12-10T13:00:00.000Z'); // 14:00 ora italiana (inverno, +1)
        expect(evs[3].recurring).toBe(true);
        expect(evs[4].cancelled).toBe(true);
    });
    it('ora legale: 10:00 di luglio a Roma sono le 08:00Z', () => {
        expect(parseIcsDate('20260715T100000', { TZID: 'Europe/Rome' })!.iso).toBe('2026-07-15T08:00:00.000Z');
        expect(parseIcsDate('20260715T100000', {})!.iso).toBe('2026-07-15T08:00:00.000Z');
    });
});

describe('syncPlan', () => {
    const evs = parseIcs(ICS);
    const since = new Date('2026-12-01T00:00:00Z');
    it('crea i nuovi, aggiorna i cambiati, toglie gli spariti e gli annullati, salta i ricorrenti', () => {
        const plan = syncPlan(evs, [
            { id: 'h1', externalId: 'evt1@google.com', title: 'ROVI SHOOTING', startTime: '2026-12-03T08:00:00.000Z', endTime: '2026-12-03T10:00:00.000Z', notes: noteOf(evs[0]) },
            { id: 'h3', externalId: 'evt3@google.com', title: 'vecchio titolo', startTime: '2026-12-10T13:00:00.000Z', endTime: '2026-12-10T14:00:00.000Z' },
            { id: 'hgone', externalId: 'gone@google.com', title: 'Annullata', startTime: '2026-12-20T08:00:00.000Z', endTime: '2026-12-20T09:00:00.000Z' },
            { id: 'hold', externalId: 'old@google.com', title: 'Storico', startTime: '2026-10-01T08:00:00.000Z', endTime: '2026-10-01T09:00:00.000Z' },
        ], since);
        expect(plan.create.map((e) => e.uid)).toEqual(['evt2@google.com']);
        expect(plan.update.map((u) => u.id)).toEqual(['h3']);
        expect(plan.remove).toEqual(['hgone']);
        expect(plan.skippedRecurring).toBe(1);
    });
    it('gli eventi finiti prima della finestra non si toccano', () => {
        const plan = syncPlan(evs, [], new Date('2027-01-01T00:00:00Z'));
        expect(plan.create).toHaveLength(0);
        expect(plan.ignoredOld).toBe(4);
    });
});
