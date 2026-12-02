/**
 * lib/ics-clienti.ts
 *
 * Gli eventi di Google Calendar arrivano con titoli scritti a mano («CAZZARO», «A. SHOOTING ROVI», «DALMA H14»):
 * qui si riconosce il cliente dal titolo e si rende l'attività come quelle create nell'Hub — titolo «Shooting»,
 * cliente agganciato, il resto del titolo nelle note. Un titolo senza cliente («VACANZA GIULIA», «NO R5») resta com'è.
 * Puro: niente Firestore, lo chiama lib/calendar-sync.ts.
 */

export interface ClienteRef { id: string; name: string }

export interface EventoRiconosciuto {
    title: string;
    clientIds: string[];
    /** La risorsa del calendario che il titolo nomina (es. «A.» = Toyota Aygo), se il calendario la ha. */
    resource: string | null;
    /** Quel che del titolo originale non è il cliente («H14», «mattina», «con Andre»), da tenere nelle note. */
    extra: string | null;
}

/** Parole che nel titolo non dicono quale cliente è. */
const RUMORE = new Set(['a', 'shooting', 'shoot', 'mattina', 'pomeriggio', 'all', 'day', 'con', 'dalle', 'da', 'confermare', 'youtube', 'video', 'foto', 'bs', 'h', 'e', 'di', 'del', 'della']);
/** Parole della ragione sociale che non distinguono un cliente dall'altro. */
const GENERICHE = new Set(['srl', 'spa', 's', 'r', 'l', 'p', 'the', 'on', 'and', 'di', 'e', 'store', 'per', 'for', 'you', 'casa', 'cerco', 'vendo', 'affitto', 'ambulatorio', 'ristorante', 'bar', 'network', 'holding', 'components', 'studio']);

/** Come si pronuncia un cliente nel titolo di un evento, quando il nome non basta (minuscolo, senza accenti). */
const ALIAS: Record<string, string[]> = {
    yamaha: ['motortimes'],
    hcg: ['help computer'],
};

export function normalizza(s: string): string {
    return s
        .toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/['’`]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

const tokens = (s: string) => normalizza(s).split(' ').filter(Boolean);

/** Due parole combaciano se uguali, se una contiene l'altra (≥ 6 lettere), o se hanno un prefisso comune lungo (refusi). */
function combacia(a: string, b: string): boolean {
    if (a === b) return true;
    if (a.length >= 6 && b.includes(a)) return true;
    if (b.length >= 6 && a.includes(b)) return true;
    // refuso: stessa lunghezza (± 2) e quasi tutto il prefisso in comune («autostriattto» ~ «autostriatto»)
    const n = Math.min(a.length, b.length);
    if (n < 6 || Math.abs(a.length - b.length) > 2) return false;
    let i = 0; while (i < n && a[i] === b[i]) i++;
    return i >= Math.max(5, n - 2);
}

/** Il cliente nominato nel titolo, o null se nessuno o più d'uno alla pari. */
export function clienteDaTitolo(title: string, clients: ClienteRef[]): ClienteRef | null {
    const parole = tokens(title).filter((t) => !RUMORE.has(t) && !/^h?\d/.test(t));
    if (parole.length === 0) return null;
    let best: { c: ClienteRef; score: number }[] = [];
    for (const c of clients) {
        const nomi = tokens(c.name).filter((t) => !GENERICHE.has(t));
        const alias = Object.entries(ALIAS).filter(([, v]) => v.some((x) => normalizza(c.name).includes(x))).map(([k]) => k);
        const candidati = [...nomi, ...alias];
        let score = 0;
        for (const p of parole) {
            const hit = candidati.find((n) => combacia(p, n));
            if (hit) score += Math.max(p.length, hit.length) >= 4 ? Math.max(p.length, hit.length) : 1;
        }
        // almeno una parola «vera» (4+ lettere) deve combaciare: «auto» da solo non basta a dire quale concessionario
        if (score >= 4) best.push({ c, score });
    }
    if (best.length === 0) return null;
    best.sort((x, y) => y.score - x.score);
    if (best.length > 1 && best[0].score === best[1].score) return null; // pari merito: meglio niente che il cliente sbagliato
    return best[0].c;
}

/** La risorsa nominata nel titolo: «A.» / «AYGO» → la Toyota Aygo, «R5» → la Renault, se il calendario le ha. */
export function risorsaDaTitolo(title: string, resources: string[] | undefined): string | null {
    if (!resources?.length) return null;
    const t = normalizza(title);
    const parole = t.split(' ');
    const trova = (re: RegExp) => resources.find((r) => re.test(normalizza(r))) ?? null;
    if (/^a\s/.test(t + ' ') || /^a$/.test(t) || parole.includes('aygo') || /^a\./i.test(title.trim())) return trova(/aygo/);
    if (parole.includes('r5') && !t.startsWith('no r5')) return trova(/r5/);
    return null;
}

/** Il titolo meno il cliente e il rumore: quel che vale la pena tenere nelle note. */
function restoDelTitolo(title: string, client: ClienteRef): string | null {
    const nomi = tokens(client.name);
    const alias = Object.entries(ALIAS).filter(([, v]) => v.some((x) => normalizza(client.name).includes(x))).map(([k]) => k);
    const resto = tokens(title).filter((p) => !RUMORE.has(p) && !['aygo', 'r5'].includes(p) && ![...nomi, ...alias].some((n) => combacia(p, n)));
    return resto.length ? resto.join(' ') : null;
}

/** Come va salvato l'evento nell'Hub. */
export function riconosciEvento(title: string, clients: ClienteRef[], resources?: string[]): EventoRiconosciuto {
    const client = clienteDaTitolo(title, clients);
    const resource = risorsaDaTitolo(title, resources);
    if (!client) return { title: title.trim() || 'Attività', clientIds: [], resource, extra: null };
    return { title: 'Shooting', clientIds: [client.id], resource, extra: restoDelTitolo(title, client) };
}
