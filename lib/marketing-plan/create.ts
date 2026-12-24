/**
 * lib/marketing-plan/create.ts
 *
 * «Crea il piano con l'AI»: lo stesso lavoro che si faceva a mano per il foglio Excel di Sarco 2027, in due passi.
 *  1. RICERCA (con il web): ragione sociale, fatturato, sedi, prodotti, promozioni ed eventi della zona con le fonti, una
 *     proposta di budget e le domande da fare in una volta sola. Non salva niente.
 *  2. COSTRUZIONE: con le risposte dello staff, l'AI scrive le buyer persona e il calendario delle attività; il piano
 *     (parametri, mesi, PUSH, canali, mezzi offline, service) si monta qui con le stesse regole del piano di Sarco, così
 *     le formule del motore (engine.ts) restano quelle e i totali tornano.
 * Puro: le chiamate a Claude e il salvataggio stanno nella route.
 */
import type { ChannelId, MarketingPlan, PlanActivity, PlanEvent, PlanItem, PlanPeriod } from './types';

export type BusinessKind = 'concessionaria' | 'altro';

export interface CreateInput {
    year: number;
    clientName: string;
    city: string;
    site: string;
    kind: BusinessKind;
    /** Marchi o prodotti da includere; vuoto = «ricavali dal sito». */
    include: string;
    /** Da escludere; vuoto = niente. */
    exclude: string;
    /** Budget annuo in euro; null = «proponilo tu». */
    budget: number | null;
    notes: string;
}

export interface Source { title: string; url: string }
export interface ResearchProduct { name: string; group: string; launch: string | null }
export interface ResearchEvent { name: string; place: string; from: string | null; to: string | null; attendance: string; dateStatus: string; source: string }
export interface ResearchCompany { name: string; revenue: number | null; revenueYear: number | null; source: string }

export interface Research {
    legalName: string;
    companies: ResearchCompany[];
    sites: string[];
    brands: string[];
    products: ResearchProduct[];
    promotions: string[];
    events: ResearchEvent[];
    budget: { amount: number; reason: string };
    questions: string[];
    sources: Source[];
}

const str = (x: unknown, max = 300): string => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const num = (x: unknown): number | null => {
    if (typeof x === 'number' && Number.isFinite(x)) return x;
    if (typeof x === 'string') { const v = Number(x.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) && x.trim() ? v : null; }
    return null;
};
const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const day = (x: unknown): string | null => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.trim()) ? x.trim() : null);
const url = (x: unknown): string => { const s = str(x, 600); return /^https?:\/\//.test(s) ? s : ''; };

export function slug(s: string): string {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\+/g, 'plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
}

const uniqueId = (base: string, used: Set<string>) => {
    let id = slug(base);
    for (let n = 2; used.has(id); n++) id = `${slug(base)}-${n}`;
    used.add(id);
    return id;
};

/* ───────────── 1. Ricerca ───────────── */

export function buildResearchPrompt(input: CreateInput): { system: string; prompt: string } {
    const dealer = input.kind === 'concessionaria';
    const system = [
        'Sei uno specialista di marketing per aziende italiane e prepari il piano marketing annuale di un cliente di un\'agenzia.',
        'Cerca sul web e usa solo dati che trovi: ogni dato importante ha la sua fonte (indirizzo della pagina). Non inventare niente: se un dato manca scrivi "da confermare" (testi) o null (numeri).',
        'Usa solo confronti italiani, mai americani. Scrivi in italiano semplice. Rispondi solo con il JSON richiesto.',
    ].join(' ');
    const lines = [
        `Cliente: ${input.clientName}, ${input.city || 'città da confermare'}, sito ${input.site || 'da trovare'}. Piano marketing ${input.year}.`,
        `Attività: ${dealer ? 'concessionaria auto' : 'altra attività (capisci dal sito cosa vende)'}.`,
        `Marchi o prodotti da includere: ${input.include || 'ricavali dal sito'}.`,
        `Da escludere: ${input.exclude || 'niente'}.`,
        `Budget annuo: ${input.budget ? `${input.budget} €, già deciso` : 'proponilo tu'}.`,
        input.notes ? `Note dello staff: ${input.notes}` : '',
        '',
        'Cerca: ragione sociale, ultimo fatturato disponibile (anche di ogni società del gruppo, se sono più di una), sedi, prodotti in vendita e lanci previsti, promozioni in corso, eventi della zona delle sedi nel ' + input.year + ' con date, presenze attese e fonte (fiere, feste, sagre, eventi sportivi, mercatini).',
        dealer
            ? 'PRODOTTI: per una concessionaria elenca i modelli nuovi di ogni marchio (gruppo "Auto nuove <Marchio>"), i veicoli commerciali (gruppo "Veicoli commerciali"), poi una riga "Usato" (gruppo "Usato") e due righe del service: "Service: clienti attivi" e "Service: clienti da riconquistare" (gruppo "Service"). Massimo 30 righe.'
            : 'PRODOTTI: raggruppa i prodotti o servizi in 2-5 gruppi adatti all\'attività (es. "Cucine", "Arredo bagno") e aggiungi una o due righe di assistenza o servizio post-vendita nel gruppo "Assistenza". Massimo 25 righe.',
        input.budget
            ? `BUDGET: è già deciso, ${input.budget} €: rimettilo in budget.amount e nel motivo dì che quota del fatturato è, se il fatturato è noto.`
            : dealer
                ? 'BUDGET: proponilo come 0,15% del fatturato (somma delle società), arrotondato alle migliaia. Se il fatturato non c\'è, proponi una cifra motivata e dillo.'
                : 'BUDGET: proponi una cifra motivata con confronti italiani per attività simili (quota del fatturato tipica del settore in Italia, con fonte se la trovi).',
        'DOMANDE: in un\'unica lista, le domande da fare al cliente su budget e perimetro (marchi, sedi, prodotti da spingere, eventi già decisi, periodi di chiusura). Massimo 8.',
        '',
        'Formato:',
        '{"legalName":"…","companies":[{"name":"…","revenue":123456789|null,"revenueYear":2024|null,"source":"https://…"}],"sites":["Via …, Città"],"brands":["…"],',
        '"products":[{"name":"…","group":"…","launch":"novità o lancio previsto nell\'anno, con mese se noto"|null}],"promotions":["…"],',
        '"events":[{"name":"…","place":"Città","from":"AAAA-MM-GG"|null,"to":"AAAA-MM-GG"|null,"attendance":"presenze attese o da confermare","dateStatus":"confermata|da confermare","source":"https://…"}],',
        '"budget":{"amount":123000,"reason":"…"},"questions":["…"],"sources":[{"title":"…","url":"https://…"}]}',
    ];
    return { system, prompt: lines.filter((l) => l !== null).join('\n') };
}

export function normalizeResearch(raw: any, input: CreateInput): Research {
    const companies = arr(raw?.companies).slice(0, 6).map((c) => ({
        name: str(c?.name, 120), revenue: num(c?.revenue), revenueYear: num(c?.revenueYear), source: url(c?.source),
    })).filter((c) => c.name);
    if (companies.length === 0) companies.push({ name: input.clientName, revenue: null, revenueYear: null, source: '' });
    const products = arr(raw?.products).slice(0, 40).map((p) => ({ name: str(p?.name, 100), group: str(p?.group, 80) || 'Prodotti', launch: str(p?.launch, 200) || null })).filter((p) => p.name);
    const events = arr(raw?.events).slice(0, 30).map((e) => ({
        name: str(e?.name, 160), place: str(e?.place, 80), from: day(e?.from), to: day(e?.to) ?? day(e?.from),
        attendance: str(e?.attendance, 80) || 'da confermare', dateStatus: str(e?.dateStatus, 40) || 'da confermare', source: url(e?.source),
    })).filter((e) => e.name);
    const amount = num(raw?.budget?.amount);
    const revenue = companies.reduce((s, c) => s + (c.revenue ?? 0), 0);
    const fallback = input.budget ?? (revenue > 0 ? Math.round((revenue * 0.0015) / 1000) * 1000 : 0);
    return {
        legalName: str(raw?.legalName, 160) || 'da confermare',
        companies,
        sites: arr(raw?.sites).map((s) => str(s, 160)).filter(Boolean).slice(0, 10),
        brands: arr(raw?.brands).map((s) => str(s, 60)).filter(Boolean).slice(0, 10),
        products,
        promotions: arr(raw?.promotions).map((s) => str(s, 240)).filter(Boolean).slice(0, 10),
        events,
        budget: { amount: input.budget ?? (amount && amount > 0 ? Math.round(amount) : fallback), reason: str(raw?.budget?.reason, 500) },
        questions: arr(raw?.questions).map((s) => str(s, 300)).filter(Boolean).slice(0, 8),
        sources: arr(raw?.sources).map((s) => ({ title: str(s?.title, 160) || url(s?.url), url: url(s?.url) })).filter((s) => s.url).slice(0, 30),
    };
}

/* ───────────── 2. Costruzione ───────────── */

/** Quello che lo staff conferma dopo la ricerca. */
export interface CreateConfirm {
    budget: number;
    /** Righe «Gruppo | Nome» (o solo «Nome»). */
    products: ResearchProduct[];
    events: ResearchEvent[];
    answers: string;
}

export interface PersonaSpec {
    name: string;
    channel: 'meta-google' | 'tiktok' | 'linkedin';
    weight: number;
    companies: string[];
    persona: { label: string; text: string }[];
    launchMonth: number | null;
    launchText: string;
}

export interface CalendarSpec {
    /** gruppo offline → 12 righe {testo, mezzo} */
    months: Record<string, { text: string; medium: string | null }[]>;
    /** gruppo offline → 4 testi dei PUSH */
    push: Record<string, string[]>;
    /** tipo di service → cosa si fa */
    service: Record<string, string>;
    /** nome evento → gruppi che ci vanno */
    eventGroups: Record<string, string[]>;
    toVerify: string[];
}

export const PERSONA_LABELS = ['Età', 'Reddito', 'Interessi', 'Capacità di spesa', 'Rapporto con il lusso'];

/* I parametri di partenza sono quelli del piano di Sarco 2027 (il modello del foglio Excel). */
const MONTH_NAMES = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const MONTH_WEIGHTS = [0.08, 0.08, 0.09, 0.08, 0.09, 0.09, 0.08, 0.04, 0.1, 0.09, 0.09, 0.09];
const PUSH_MONTHS = [3, 6, 9, 12];
const CHANNEL_GROUPS: MarketingPlan['channelGroups'] = [
    { id: 'meta-google', label: 'Solo su Meta e Google', shares: { meta: 0.45, google: 0.55, tiktok: 0, linkedin: 0 } },
    { id: 'tiktok', label: 'Anche su TikTok', shares: { meta: 0.4, google: 0.45, tiktok: 0.15, linkedin: 0 } },
    { id: 'linkedin', label: 'Anche su LinkedIn', shares: { meta: 0.35, google: 0.5, tiktok: 0, linkedin: 0.15 } },
    { id: 'usato', label: 'Usato', shares: { meta: 0.4, google: 0.5, tiktok: 0.1, linkedin: 0 } },
    { id: 'service', label: 'Service e assistenza', shares: { meta: 0.35, google: 0.65, tiktok: 0, linkedin: 0 } },
];
const DEALER_SERVICE_TYPES: MarketingPlan['serviceTypes'] = [
    { id: 'tagliando', label: 'Tagliando' }, { id: 'gomme', label: 'Cambio gomme' }, { id: 'revisione', label: 'Revisione' },
    { id: 'clima', label: 'Climatizzatore' }, { id: 'checkup', label: 'Check-up', rest: true },
];
const DEALER_SERVICE_MIX: MarketingPlan['serviceMix'] = {
    1: { tagliando: 0.5, gomme: 0.05, revisione: 0.25, clima: 0 }, 2: { tagliando: 0.5, gomme: 0.05, revisione: 0.25, clima: 0 },
    3: { tagliando: 0.4, gomme: 0.2, revisione: 0.2, clima: 0.05 }, 4: { tagliando: 0.25, gomme: 0.5, revisione: 0.1, clima: 0.1 },
    5: { tagliando: 0.35, gomme: 0.3, revisione: 0.1, clima: 0.2 }, 6: { tagliando: 0.45, gomme: 0.05, revisione: 0.15, clima: 0.25 },
    7: { tagliando: 0.45, gomme: 0.05, revisione: 0.15, clima: 0.25 }, 8: { tagliando: 0.5, gomme: 0.05, revisione: 0.2, clima: 0.15 },
    9: { tagliando: 0.5, gomme: 0.05, revisione: 0.2, clima: 0.05 }, 10: { tagliando: 0.35, gomme: 0.4, revisione: 0.1, clima: 0 },
    11: { tagliando: 0.25, gomme: 0.55, revisione: 0.1, clima: 0 }, 12: { tagliando: 0.35, gomme: 0.25, revisione: 0.15, clima: 0 },
} as any;
const OTHER_SERVICE_TYPES: MarketingPlan['serviceTypes'] = [
    { id: 'manutenzione', label: 'Manutenzione e controlli' }, { id: 'stagionale', label: 'Offerta di stagione' }, { id: 'fidelizzazione', label: 'Clienti da riconquistare', rest: true },
];
const CAMPAIGN_TYPES = [{ id: 'always-on', label: 'Always On' }, { id: 'raccolta-lead', label: 'Raccolta lead' }, { id: 'retargeting', label: 'Retargeting' }, { id: 'remarketing', label: 'Remarketing' }];
const CAMPAIGN_MIX: MarketingPlan['campaignMix'] = {
    meta: { 'always-on': 0.3, 'raccolta-lead': 0.4, retargeting: 0.18, remarketing: 0.12 },
    google: { 'always-on': 0.45, 'raccolta-lead': 0.35, retargeting: 0.12, remarketing: 0.08 },
    tiktok: { 'always-on': 0.6, 'raccolta-lead': 0.25, retargeting: 0.15, remarketing: 0 },
    linkedin: { 'always-on': 0, 'raccolta-lead': 1, retargeting: 0, remarketing: 0 },
};
export const OFFLINE_MEDIA = [
    { id: 'porte-aperte', label: 'Porte aperte e serate in sede' }, { id: 'posta-sms', label: 'Posta, telefono e SMS' },
    { id: 'volantini', label: 'Volantini' }, { id: 'affissioni', label: 'Affissioni e cartelli' },
    { id: 'esposizioni', label: 'Esposizioni, visite e accordi' }, { id: 'giornali', label: 'Giornali locali' },
    { id: 'radio', label: 'Radio' }, { id: 'televisione', label: 'Televisione' },
];
const MIX_PRODUCTS = { 'porte-aperte': 0.25, 'posta-sms': 0.1, volantini: 0.1, affissioni: 0.15, esposizioni: 0.15, giornali: 0.1, radio: 0.1, televisione: 0.05 };
const MIX_COMMERCIAL = { 'porte-aperte': 0.25, 'posta-sms': 0.35, volantini: 0.15, affissioni: 0, esposizioni: 0.25, giornali: 0, radio: 0, televisione: 0 };
const MIX_USED = { 'porte-aperte': 0.2, 'posta-sms': 0.1, volantini: 0.25, affissioni: 0.1, esposizioni: 0.1, giornali: 0.1, radio: 0.1, televisione: 0.05 };
const MIX_SERVICE = { 'porte-aperte': 0.2, 'posta-sms': 0.55, volantini: 0.15, affissioni: 0, esposizioni: 0, giornali: 0, radio: 0.1, televisione: 0 };
const PUSH_MEDIA_ORDER = ['giornali', 'volantini', 'affissioni', 'radio', 'televisione'];

/** Radio solo da 150.000 € in su, televisione da 300.000 €: sotto, la loro quota va agli altri mezzi. */
export function mediaAllowed(budget: number): Set<string> {
    const out = new Set(OFFLINE_MEDIA.map((m) => m.id));
    if (budget < 150_000) out.delete('radio');
    if (budget < 300_000) out.delete('televisione');
    return out;
}

/** Il gruppo offline (per i mezzi e il calendario) di una categoria. */
export function offlineGroupOf(kind: BusinessKind, category: string): { id: string; label: string } {
    const c = category.toLowerCase();
    if (/service|assistenza|officina/.test(c)) return { id: 'service', label: kind === 'concessionaria' ? 'Service' : 'Assistenza' };
    if (/usat/.test(c)) return { id: 'usato', label: 'Usato' };
    if (/commercial/.test(c)) return { id: 'commerciali', label: 'Veicoli commerciali' };
    if (kind === 'concessionaria') return { id: 'nuove', label: 'Auto nuove' };
    return { id: slug(category), label: category };
}

const voceOf = (kind: BusinessKind, group: string) => (group === 'service' ? 'service' : group === 'usato' ? 'usato' : kind === 'concessionaria' ? 'nuove' : 'prodotti');

export function groupsOf(kind: BusinessKind, products: ResearchProduct[]): { id: string; label: string; categories: string[] }[] {
    const out: { id: string; label: string; categories: string[] }[] = [];
    for (const p of products) {
        const g = offlineGroupOf(kind, p.group);
        let row = out.find((x) => x.id === g.id);
        if (!row) { row = { ...g, categories: [] }; out.push(row); }
        if (!row.categories.includes(p.group)) row.categories.push(p.group);
    }
    return out;
}

export function buildPersonaPrompt(input: CreateInput, research: Research, confirm: CreateConfirm): { system: string; prompt: string } {
    const system = [
        'Sei uno specialista di marketing italiano. Per ogni prodotto del piano marketing scrivi il cliente tipo e la sua quota del budget del gruppo.',
        'Profili concreti e brevi (massimo 120 caratteri per campo), in italiano semplice, senza inventare dati di vendita. Rispondi solo con il JSON.',
    ].join(' ');
    const lines = [
        `Cliente: ${input.clientName} (${research.legalName}), ${input.city}. Piano ${input.year}. Budget ${confirm.budget} €.`,
        `Società: ${research.companies.map((c) => c.name).join(', ')}.`,
        confirm.answers ? `Risposte del cliente: ${confirm.answers}` : '',
        input.notes ? `Note dello staff: ${input.notes}` : '',
        '',
        'PRODOTTI (gruppo | nome | novità):',
        ...confirm.products.map((p) => `- ${p.group} | ${p.name}${p.launch ? ` | ${p.launch}` : ''}`),
        '',
        'Per ogni prodotto, nello stesso ordine:',
        '- weight: peso nel suo gruppo (numero da 1 a 100: quanto conviene spingerlo; i pesi del gruppo si riproporzionano),',
        '- channel: "tiktok" se il cliente è giovane, "linkedin" per aziende, professionisti e lusso, altrimenti "meta-google",',
        `- companies: società che lo vendono tra ${research.companies.map((c) => `"${c.name}"`).join(', ')} ([] = tutte),`,
        `- persona: i campi ${PERSONA_LABELS.map((l) => `"${l}"`).join(', ')},`,
        `- launchMonth: mese 1-12 della presentazione o del lancio nel ${input.year} se è una novità con data nota, altrimenti null; launchText: cosa si fa al lancio (o "").`,
        '',
        'Formato: {"products":[{"name":"…","weight":10,"channel":"meta-google","companies":[],"persona":{"Età":"…","Reddito":"…","Interessi":"…","Capacità di spesa":"…","Rapporto con il lusso":"…"},"launchMonth":null,"launchText":""}]}',
    ];
    return { system, prompt: lines.filter(Boolean).join('\n') };
}

export function normalizePersonas(raw: any, confirm: CreateConfirm, companyIds: Map<string, string>): Map<string, PersonaSpec> {
    const out = new Map<string, PersonaSpec>();
    const list = arr(raw?.products);
    confirm.products.forEach((p, idx) => {
        const r = list.find((x) => str(x?.name, 100).toLowerCase() === p.name.toLowerCase()) ?? list[idx] ?? {};
        const persona = PERSONA_LABELS.map((label) => ({ label, text: str(r?.persona?.[label], 300) || 'da confermare' }));
        const channel = r?.channel === 'tiktok' || r?.channel === 'linkedin' ? r.channel : 'meta-google';
        const companies = arr(r?.companies).map((c) => companyIds.get(str(c, 120).toLowerCase())).filter((c): c is string => !!c);
        const lm = num(r?.launchMonth);
        out.set(p.name, {
            name: p.name, channel, weight: Math.max(1, Math.min(100, num(r?.weight) ?? 10)), companies, persona,
            launchMonth: lm && lm >= 1 && lm <= 12 ? Math.round(lm) : null, launchText: str(r?.launchText, 200),
        });
    });
    return out;
}

export function buildCalendarPrompt(input: CreateInput, research: Research, confirm: CreateConfirm): { system: string; prompt: string } {
    const groups = groupsOf(input.kind, confirm.products);
    const allowed = mediaAllowed(confirm.budget);
    const media = OFFLINE_MEDIA.filter((m) => allowed.has(m.id));
    const serviceTypes = input.kind === 'concessionaria' ? DEALER_SERVICE_TYPES : OTHER_SERVICE_TYPES;
    const system = [
        'Sei uno specialista di marketing italiano e scrivi il calendario delle attività del piano marketing annuale di un cliente.',
        'Ogni attività è una frase breve e concreta (massimo 80 caratteri) legata alla stagione e alla zona. Niente rate, niente obiettivi numerici. Rispondi solo con il JSON.',
    ].join(' ');
    const lines = [
        `Cliente: ${input.clientName}, ${input.city}. Sedi: ${research.sites.join('; ') || 'da confermare'}. Piano ${input.year}. Budget ${confirm.budget} €.`,
        research.promotions.length ? `Promozioni: ${research.promotions.join('; ')}` : '',
        confirm.answers ? `Risposte del cliente: ${confirm.answers}` : '',
        input.notes ? `Note dello staff: ${input.notes}` : '',
        '',
        'GRUPPI (id: nome e prodotti):',
        ...groups.map((g) => `- ${g.id}: ${g.label} (${confirm.products.filter((p) => g.categories.includes(p.group)).map((p) => p.name).slice(0, 12).join(', ')})`),
        '',
        `MEZZI OFFLINE possibili (id): ${media.map((m) => `${m.id} = ${m.label}`).join('; ')}.`,
        'Per ogni gruppo: 12 attività dei mesi (gennaio→dicembre) con il mezzo offline usato se c\'è (uno degli id, oppure null), e 4 attività dei weekend PUSH (marzo, giugno, settembre, dicembre). Le frasi valgono per tutti i prodotti del gruppo: non nominare un modello o prodotto preciso.',
        `SERVICE: per ogni tipo (${serviceTypes.map((s) => `${s.id} = ${s.label}`).join('; ')}) una frase su cosa si fa tutto l'anno.`,
        'EVENTI: per ogni evento, i gruppi che ci partecipano (id).',
        ...confirm.events.map((e) => `- ${e.name} (${e.place}${e.from ? `, ${e.from}` : ''})`),
        'DA VERIFICARE: le cose da confermare con il cliente prima di partire (massimo 8).',
        '',
        'Formato: {"months":{"<gruppo>":[{"text":"…","medium":"volantini"|null}, … 12]},"push":{"<gruppo>":["…","…","…","…"]},"service":{"<tipo>":"…"},"eventGroups":{"<nome evento>":["<gruppo>"]},"toVerify":["…"]}',
    ];
    return { system, prompt: lines.filter(Boolean).join('\n') };
}

export function normalizeCalendar(raw: any, kind: BusinessKind, confirm: CreateConfirm): CalendarSpec {
    const groups = groupsOf(kind, confirm.products);
    const allowed = mediaAllowed(confirm.budget);
    const months: CalendarSpec['months'] = {};
    const push: CalendarSpec['push'] = {};
    for (const g of groups) {
        const m = arr(raw?.months?.[g.id]);
        months[g.id] = Array.from({ length: 12 }, (_, i) => {
            const r = m[i];
            const text = typeof r === 'string' ? str(r, 200) : str(r?.text, 200);
            const medium = typeof r === 'object' && r && allowed.has(str(r.medium, 40)) ? str(r.medium, 40) : null;
            return { text: text || `${g.label}: campagna di ${MONTH_NAMES[i].toLowerCase()}`, medium };
        });
        const p = arr(raw?.push?.[g.id]);
        push[g.id] = Array.from({ length: 4 }, (_, i) => str(p[i], 200) || `PUSH: weekend di spinta di ${MONTH_NAMES[PUSH_MONTHS[i] - 1].toLowerCase()}`);
    }
    const service: Record<string, string> = {};
    if (raw?.service && typeof raw.service === 'object') for (const [k, v] of Object.entries(raw.service)) service[slug(k)] = str(v, 200);
    const eventGroups: Record<string, string[]> = {};
    const ids = new Set(groups.map((g) => g.id));
    if (raw?.eventGroups && typeof raw.eventGroups === 'object') {
        for (const [k, v] of Object.entries(raw.eventGroups)) eventGroups[k.toLowerCase()] = arr(v).map((x) => str(x, 60)).filter((x) => ids.has(x));
    }
    return { months, push, service, eventGroups, toVerify: arr(raw?.toVerify).map((s) => str(s, 300)).filter(Boolean).slice(0, 8) };
}

/** Le quote delle voci di Sarco (eventi a parte), solo per le voci che ci sono, riportate a 100%. */
function vociFor(kind: BusinessKind, present: Set<string>): MarketingPlan['voci'] {
    const base = kind === 'concessionaria'
        ? [{ id: 'nuove', label: 'Auto nuove', online: 0.5, offline: 0.15 }, { id: 'usato', label: 'Usato', online: 0.14, offline: 0.06 }, { id: 'service', label: 'Service', online: 0.075, offline: 0.075 }]
        : [{ id: 'prodotti', label: 'Prodotti e servizi', online: 0.55, offline: 0.2 }, { id: 'usato', label: 'Usato', online: 0.1, offline: 0.05 }, { id: 'service', label: 'Assistenza', online: 0.05, offline: 0.05 }];
    const voci = base.filter((v) => present.has(v.id));
    const sum = voci.reduce((s, v) => s + v.online + v.offline, 0) || 1;
    return voci.map((v) => ({ ...v, online: v.online / sum, offline: v.offline / sum }));
}

const monthOf = (d: string | null) => (d ? Number(d.slice(5, 7)) : null);
const mixWithout = (mix: Record<string, number>, allowed: Set<string>) => Object.fromEntries(OFFLINE_MEDIA.map((m) => [m.id, allowed.has(m.id) ? mix[m.id as keyof typeof mix] ?? 0 : 0]));

/**
 * Monta il piano dai dati della ricerca, dalle risposte e da quello che ha scritto l'AI. Ogni modello ha 12 mesi e 4
 * PUSH (niente budget «non assegnato»), i mezzi offline dei PUSH, il service per tipo, gli eventi sui gruppi indicati.
 */
export function assemblePlan(input: CreateInput, research: Research, confirm: CreateConfirm, personas: Map<string, PersonaSpec>, cal: CalendarSpec): MarketingPlan {
    const kind = input.kind;
    // Aziende: il budget si divide in proporzione al fatturato; se un fatturato manca, si divide in parti uguali
    const usedCo = new Set<string>();
    const cos = research.companies.map((c) => ({ id: uniqueId(c.name, usedCo), name: c.name, revenue: c.revenue ?? 0 }));
    const known = cos.every((c) => c.revenue > 0);
    const totRev = cos.reduce((s, c) => s + c.revenue, 0);
    const companies = cos.map((c) => {
        const share = known && totRev > 0 ? c.revenue / totRev : 1 / cos.length;
        const budget = confirm.budget * share;
        // Con il fatturato noto la quota è budget/fatturato; senza, «fatturato» = budget e quota 100% (da confermare)
        return known ? { id: c.id, name: c.name, revenue: c.revenue, pct: budget / c.revenue, profit: null } : { id: c.id, name: c.name, revenue: budget, pct: 1, profit: null };
    });

    const groups = groupsOf(kind, confirm.products);
    const groupOfCat = new Map<string, string>();
    for (const g of groups) for (const c of g.categories) groupOfCat.set(c, g.id);
    const present = new Set(groups.map((g) => voceOf(kind, g.id)));
    const voci = vociFor(kind, present);

    const periods: PlanPeriod[] = [];
    MONTH_NAMES.forEach((label, i) => {
        periods.push({ id: `m${String(i + 1).padStart(2, '0')}`, label, kind: 'month', month: i + 1, weight: MONTH_WEIGHTS[i] });
        const k = PUSH_MONTHS.indexOf(i + 1);
        if (k >= 0) periods.push({ id: `push${k + 1}`, label: `PUSH ${k + 1}`, kind: 'push', month: i + 1 });
    });
    const monthId = (m: number) => `m${String(m).padStart(2, '0')}`;

    // Modelli
    const usedItems = new Set<string>();
    const items: PlanItem[] = confirm.products.map((p) => {
        const g = groupOfCat.get(p.group) ?? 'nuove';
        const ps = personas.get(p.name);
        return {
            id: uniqueId(p.name, usedItems), label: p.name, voce: voceOf(kind, g), category: p.group, pct: null, basePct: ps?.weight ?? 10,
            channelGroup: g === 'usato' ? 'usato' : g === 'service' ? 'service' : ps?.channel ?? 'meta-google',
            companies: ps?.companies ?? [], persona: ps?.persona ?? PERSONA_LABELS.map((label) => ({ label, text: 'da confermare' })), image: null,
        };
    });
    // basePct come frazione della voce: i pesi dell'AI valgono dentro il gruppo; i gruppi di una voce si dividono la
    // voce (i veicoli commerciali il 10% delle auto nuove, altrimenti in parti uguali)
    for (const v of voci) {
        const its = items.filter((i) => i.voce === v.id);
        const gids = Array.from(new Set(its.map((i) => groupOfCat.get(i.category) ?? 'nuove')));
        const fixed = gids.length > 1 && gids.includes('commerciali') ? 0.1 : null;
        for (const gid of gids) {
            const gi = its.filter((i) => (groupOfCat.get(i.category) ?? 'nuove') === gid);
            const share = fixed === null ? 1 / gids.length : gid === 'commerciali' ? fixed : (1 - fixed) / (gids.length - 1);
            const s = gi.reduce((a, i) => a + i.basePct, 0) || 1;
            for (const i of gi) i.basePct = (i.basePct / s) * share;
        }
    }

    const allowed = mediaAllowed(confirm.budget);
    const serviceTypes = kind === 'concessionaria' ? DEALER_SERVICE_TYPES : OTHER_SERVICE_TYPES;
    const serviceMix: MarketingPlan['serviceMix'] = {};
    for (let m = 1; m <= 12; m++) serviceMix[String(m)] = kind === 'concessionaria' ? { ...(DEALER_SERVICE_MIX as any)[m] } : { manutenzione: 0.5, stagionale: 0.3 };

    const offlineMix: Record<string, Record<string, number>> = {};
    for (const g of groups) offlineMix[g.id] = mixWithout(g.id === 'service' ? MIX_SERVICE : g.id === 'usato' ? MIX_USED : g.id === 'commerciali' ? MIX_COMMERCIAL : MIX_PRODUCTS, allowed);

    // Eventi: quota uguale, divisi a turno tra le società (ogni società ha il suo budget eventi: se ha zero eventi lo
    // perde). Con meno eventi che società, ogni evento vale per tutte. Lo staff corregge nella pagina Eventi.
    const usedEv = new Set<string>();
    const evCompanies = (i: number) => (confirm.events.length >= companies.length ? [companies[i % companies.length]] : companies);
    const events: (PlanEvent & { src: string })[] = confirm.events.flatMap((e, i) => evCompanies(i).map((co) => ({
        id: uniqueId(companies.length > 1 && confirm.events.length < companies.length ? `${e.name} ${co.name}` : e.name, usedEv),
        name: (e.place ? `${e.name}, ${e.place}` : e.name) + (confirm.events.length < companies.length && companies.length > 1 ? ` (${co.name})` : ''),
        from: e.from, to: e.to, company: co.id, quota: 1,
        definitivo: null, dateStatus: e.dateStatus || 'da confermare', attendance: e.attendance || 'da confermare', source: e.source, src: e.name,
    })));

    const activities: PlanActivity[] = [];
    let n = 0;
    const add = (a: Omit<PlanActivity, 'id' | 'from' | 'to'> & { from?: string | null; to?: string | null }) => activities.push({ from: null, to: null, ...a, id: `a${String(++n).padStart(4, '0')}` });
    const pushIds = periods.filter((p) => p.kind === 'push').map((p) => p.id);

    for (const it of items) {
        const g = groupOfCat.get(it.category) ?? 'nuove';
        const ps = personas.get(it.label);
        if (g === 'service') {
            for (let m = 1; m <= 12; m++) for (const t of serviceTypes) add({ itemId: it.id, period: monthId(m), type: 'servizio', serviceType: t.id, text: `${t.label}: ${cal.service[t.id] || 'campagna del mese'}` });
        } else {
            for (let m = 1; m <= 12; m++) {
                const row = cal.months[g]?.[m - 1];
                const launch = ps?.launchMonth === m;
                add({ itemId: it.id, period: monthId(m), type: 'mese', text: row?.text ?? '', ...(row?.medium ? { medium: row.medium } : {}), ...(launch ? { share: 'rest' as const } : {}) });
                if (launch) add({ itemId: it.id, period: monthId(m), type: 'presentazione', share: 'presentation', text: ps?.launchText || `Presentazione ${it.label}` });
            }
        }
        pushIds.forEach((pid, k) => add({ itemId: it.id, period: pid, type: 'push', text: cal.push[g]?.[k] ?? 'PUSH' }));
        // I mezzi pagati con i PUSH: uno per mezzo del gruppo (marzo), come nel foglio di Sarco
        for (const m of PUSH_MEDIA_ORDER) {
            if (!allowed.has(m) || !(offlineMix[g]?.[m] > 0)) continue;
            const label = OFFLINE_MEDIA.find((x) => x.id === m)!.label;
            add({ itemId: it.id, period: monthId(PUSH_MONTHS[0]), type: 'mezzo', medium: m, pushPeriods: pushIds, text: `${label}: ${it.label} per i weekend PUSH` });
        }
    }
    // Eventi: una riga per gruppo indicato (o il primo gruppo), sui prodotti del gruppo a turno partendo dal più spinto
    const turn: Record<string, number> = {};
    for (const e of events) {
        const gs = (cal.eventGroups[e.src.toLowerCase()]?.length ? cal.eventGroups[e.src.toLowerCase()] : [groups.find((g) => g.id !== 'service')?.id ?? groups[0]?.id]).filter(Boolean) as string[];
        const m = monthOf(e.from);
        for (const g of gs) {
            const gi = items.filter((i) => groupOfCat.get(i.category) === g).sort((a, b) => b.basePct - a.basePct);
            const top = gi.length ? gi[(turn[g] = (turn[g] ?? -1) + 1) % gi.length] : undefined;
            if (top) add({ itemId: top.id, period: m ? monthId(m) : null, from: e.from, to: e.to, type: 'evento', eventId: e.id, text: `${e.src}: ${top.label} in esposizione` });
        }
    }
    const usedEvents = new Set(activities.filter((a) => a.type === 'evento').map((a) => a.eventId));

    const revenue = research.companies.reduce((s, c) => s + (c.revenue ?? 0), 0);
    return {
        year: input.year,
        title: `Piano marketing ${input.year}: ${input.clientName}`,
        companies,
        benchmarkPct: null,
        // Un terzo agli eventi come nel piano di Sarco, ma solo se ci sono eventi con una riga
        eventsShare: events.some((e) => usedEvents.has(e.id)) ? 1 / 3 : 0,
        voci,
        items,
        periods,
        pushOnline: 0.3,
        pushOffline: 0.5,
        channelGroups: CHANNEL_GROUPS,
        serviceTypes,
        serviceMix,
        presentationShare: 0.5,
        events: events.map(({ src: _src, ...e }) => e),
        activities,
        campaignTypes: CAMPAIGN_TYPES,
        campaignMix: CAMPAIGN_MIX,
        offlineMedia: OFFLINE_MEDIA,
        offlineGroups: groups,
        offlineMix,
        pushMediaOrder: PUSH_MEDIA_ORDER.filter((m) => allowed.has(m)),
        note: `Creato con l'AI. ${revenue > 0 ? '' : 'Fatturato non trovato: il budget è scritto a mano. '}Le quote di mesi, canali, mezzi e service partono da quelle del piano di Sarco: adattale nei Parametri.`.slice(0, 1000),
        toVerify: cal.toVerify,
        sources: research.sources.slice(0, 30),
    };
}

export const CHANNEL_IDS: ChannelId[] = ['meta', 'google', 'tiktok', 'linkedin'];
