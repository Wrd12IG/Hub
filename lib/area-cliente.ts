/*
 * L'area che vede il cliente (accesso «Cliente»): i numeri principali per canale, scritti in modo che si capiscano
 * da soli. Ogni canale ha la sua spesa e il suo risultato: prima la spesa era Meta + Google ma i lead solo di Meta,
 * e il costo per lead sembrava calcolato su una spesa diversa da quella mostrata.
 */

import type { PlatformReport } from './reporting';

export interface Numero {
    label: string;
    value: number | null;
    previous: number | null;
    unit?: 'euro' | 'pct';
    /** true per i costi: scendere è un bene. */
    costo?: boolean;
}

export interface Canale {
    id: 'meta' | 'google' | 'sito';
    titolo: string;
    descrizione: string;
    numeri: Numero[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ratio = (a: number | null, b: number | null): number | null => (a !== null && b !== null && b > 0 ? Math.round((a / b) * 100) / 100 : null);
const sumRows = (ps: PlatformReport[], which: 'rows' | 'previousRows', key: string): number | null => {
    let tot = 0;
    let seen = false;
    for (const p of ps) {
        const v = num(p[which]?.[0]?.[key]);
        if (v !== null) { tot += v; seen = true; }
    }
    return seen ? tot : null;
};

/** I canali da mostrare in alto, con i loro tre numeri. Solo quelli collegati e con dati. */
export function canaliCliente(platforms: PlatformReport[] | null | undefined): Canale[] {
    const ps = (platforms ?? []).filter((p) => p.connected && (p.rows?.length ?? 0) > 0);
    const out: Canale[] = [];

    const meta = ps.filter((p) => p.platform === 'facebook');
    if (meta.length) {
        const spesa = sumRows(meta, 'rows', 'spend'), spesaPrima = sumRows(meta, 'previousRows', 'spend');
        const lead = sumRows(meta, 'rows', 'leads'), leadPrima = sumRows(meta, 'previousRows', 'leads');
        out.push({
            id: 'meta', titolo: 'Pubblicità su Facebook e Instagram', descrizione: 'Campagne Meta Ads',
            numeri: [
                { label: 'Spesa', value: spesa, previous: spesaPrima, unit: 'euro', costo: true },
                { label: 'Lead', value: lead, previous: leadPrima },
                { label: 'Costo per lead', value: ratio(spesa, lead), previous: ratio(spesaPrima, leadPrima), unit: 'euro', costo: true },
            ],
        });
    }

    const google = ps.filter((p) => p.platform === 'google_ads');
    if (google.length) {
        const spesa = sumRows(google, 'rows', 'cost'), spesaPrima = sumRows(google, 'previousRows', 'cost');
        const conv = sumRows(google, 'rows', 'conversions'), convPrima = sumRows(google, 'previousRows', 'conversions');
        out.push({
            id: 'google', titolo: 'Pubblicità su Google', descrizione: 'Campagne Google Ads',
            numeri: [
                { label: 'Spesa', value: spesa, previous: spesaPrima, unit: 'euro', costo: true },
                { label: 'Conversioni', value: conv === null ? null : Math.round(conv), previous: convPrima === null ? null : Math.round(convPrima) },
                { label: 'Costo per conversione', value: ratio(spesa, conv), previous: ratio(spesaPrima, convPrima), unit: 'euro', costo: true },
            ],
        });
    }

    const ga4 = ps.filter((p) => p.platform === 'ga4');
    if (ga4.length) {
        out.push({
            id: 'sito', titolo: 'Il sito', descrizione: 'Google Analytics',
            numeri: [
                { label: 'Visite', value: sumRows(ga4, 'rows', 'sessions'), previous: sumRows(ga4, 'previousRows', 'sessions') },
                { label: 'Utenti', value: sumRows(ga4, 'rows', 'active_users'), previous: sumRows(ga4, 'previousRows', 'active_users') },
                { label: 'Conversioni', value: sumRows(ga4, 'rows', 'conversions'), previous: sumRows(ga4, 'previousRows', 'conversions') },
            ],
        });
    }
    return out;
}

/** La variazione in percentuale, o null se non ha senso (manca il prima o era zero). */
export function variazione(n: Numero): number | null {
    if (n.value === null || n.previous === null || n.previous === 0) return null;
    return ((n.value - n.previous) / n.previous) * 100;
}

const nf = (d: number) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });

export function formatNumero(v: number | null, unit?: Numero['unit']): string {
    if (v === null) return '—';
    if (unit === 'euro') return `${nf(v < 100 ? 2 : 0).format(v)} €`;
    if (unit === 'pct') return `${nf(1).format(v)}%`;
    return nf(0).format(Math.round(v));
}

/** Il mese del commento da mostrare: quello in corso, oppure quello prima se del mese in corso non c'è ancora niente. */
export function mesiCommento(oggi: Date = new Date()): [string, string] {
    const y = oggi.getFullYear(), m = oggi.getMonth();
    const fmt = (yy: number, mm: number) => `${yy}-${String(mm + 1).padStart(2, '0')}`;
    return [fmt(y, m), m === 0 ? fmt(y - 1, 11) : fmt(y, m - 1)];
}

// ── Home dell'area cliente ──

export interface NumeroChiave {
    canale: Canale['id'];
    titolo: string;
    numero: Numero;
    /** Il costo per risultato del canale, sotto il numero (solo pubblicità). */
    costo: Numero | null;
}

/** Un numero per canale: il risultato (lead, conversioni, visite), con il suo costo se è pubblicità. Massimo tre. */
export function numeriChiave(canali: Canale[]): NumeroChiave[] {
    // Un canale senza il suo risultato (es. Meta collegato ma senza campagne lead) non va in home: un trattino non dice niente.
    const conRisultato = canali.filter((c) => (c.id === 'sito' ? c.numeri[0] : c.numeri[1]).value !== null);
    return conRisultato.slice(0, 3).map((c) => {
        if (c.id === 'sito') return { canale: c.id, titolo: 'Visite al sito', numero: c.numeri[0], costo: null };
        return {
            canale: c.id,
            titolo: c.id === 'meta' ? 'Lead da Facebook e Instagram' : 'Conversioni da Google',
            numero: c.numeri[1],
            costo: c.numeri[2],
        };
    });
}

/** I contenuti in uscita nei prossimi giorni (da oggi compreso), dal più vicino. Esclusi quelli già pubblicati. */
export function prossimiContenuti<T extends { publicationDate: string | null; status: string }>(items: T[], oggi: Date = new Date(), giorni = 14, max = 5): T[] {
    const from = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate()).getTime();
    const to = from + giorni * 86_400_000;
    return items
        .filter((i) => {
            if (!i.publicationDate || i.status === 'Pubblicato') return false;
            const t = new Date(i.publicationDate.slice(0, 10) + 'T12:00:00').getTime();
            return t >= from && t < to;
        })
        .sort((a, b) => (a.publicationDate as string).localeCompare(b.publicationDate as string))
        .slice(0, max);
}

/** «Buongiorno», «Buon pomeriggio» o «Buonasera» secondo l'ora. */
export function saluto(ora: number = new Date().getHours()): string {
    return ora < 13 ? 'Buongiorno' : ora < 18 ? 'Buon pomeriggio' : 'Buonasera';
}

/** I valori giorno per giorno del risultato di un canale (lead, conversioni, visite), sommati fra gli account. */
export function serieCanale(platforms: PlatformReport[] | null | undefined, canale: Canale['id'], giorni = 30): number[] {
    const conf = { meta: ['facebook', 'leads'], google: ['google_ads', 'conversions'], sito: ['ga4', 'sessions'] } as const;
    const [platform, key] = conf[canale];
    const byDay = new Map<string, number>();
    for (const p of platforms ?? []) {
        if (p.platform !== platform || !p.connected) continue;
        for (const r of p.daily ?? []) {
            const d = String(r.date ?? '').slice(0, 10);
            if (!d) continue;
            byDay.set(d, (byDay.get(d) ?? 0) + (Number(r[key]) || 0));
        }
    }
    return Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-giorni).map(([, v]) => v);
}

/** La frase di riepilogo in alto nella home: «Negli ultimi 30 giorni: 69 lead da Facebook e Instagram, …». */
export function fraseRiepilogo(numeri: NumeroChiave[]): string | null {
    const parti = numeri.filter((n) => n.numero.value !== null).map((n) => {
        const v = formatNumero(n.numero.value, n.numero.unit);
        return n.canale === 'meta' ? `${v} lead da Facebook e Instagram` : n.canale === 'google' ? `${v} conversioni da Google` : `${v} visite al sito`;
    });
    if (!parti.length) return null;
    const elenco = parti.length === 1 ? parti[0] : `${parti.slice(0, -1).join(', ')} e ${parti[parti.length - 1]}`;
    return `Negli ultimi 30 giorni: ${elenco}.`;
}
