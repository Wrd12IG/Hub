/**
 * lib/marketing-plan/types.ts
 *
 * Il piano marketing annuale di un concessionario (il primo è Sarco 2027, nato da un foglio Excel): i PARAMETRI che si
 * scelgono a mano (le «celle gialle» del foglio) e le ATTIVITÀ del piano. Tutti i budget si ricalcolano dai parametri
 * (lib/marketing-plan/engine.ts); i risultati (lead, appuntamenti, vendite) si compilano a parte, riga per riga.
 *
 * Generico: aziende, voci, modelli, periodi, canali ed eventi sono elenchi, non nomi scritti nel codice.
 */

export type ChannelId = 'meta' | 'google' | 'tiktok' | 'linkedin';

export const CHANNELS: { id: ChannelId; label: string }[] = [
    { id: 'meta', label: 'Meta' },
    { id: 'google', label: 'Google (con YouTube)' },
    { id: 'tiktok', label: 'TikTok' },
    { id: 'linkedin', label: 'LinkedIn' },
];

/** Un'azienda del gruppo con il suo budget: fatturato × percentuale, arrotondato alle migliaia. La prima è la principale. */
export interface PlanCompany {
    id: string;
    name: string;
    revenue: number;
    /** Quota del fatturato da spendere (0,0015 = 0,15%). */
    pct: number;
    /** Solo da mostrare. */
    profit?: number | null;
}

/** Una voce di spesa (auto nuove, usato, service): quota del budget non-eventi che va online e offline. */
export interface PlanVoce {
    id: string;
    label: string;
    online: number;
    offline: number;
}

/** Come si divide l'online tra i canali per un gruppo di modelli. */
export interface ChannelGroup {
    id: string;
    label: string;
    shares: Record<ChannelId, number>;
}

export interface PersonaField { label: string; text: string }

/** Un modello (o l'usato, o un pubblico del service): prende una percentuale della sua voce. */
export interface PlanItem {
    id: string;
    label: string;
    voce: string;
    /** Per raggruppare nella pagina e nei totali (es. «Auto nuove Lexus», «Veicoli commerciali»). */
    category: string;
    /** Percentuale scritta a mano; null = si usa la quota di partenza, riproporzionata. */
    pct: number | null;
    /** Percentuale di partenza: pesa il resto quando altri modelli hanno una percentuale scritta a mano. */
    basePct: number;
    channelGroup: string;
    /** Aziende che lo vendono (id). Vuoto = tutte. */
    companies: string[];
    /** Chi è il cliente tipo: righe «etichetta: testo». */
    persona: PersonaField[];
    /** Foto del modello: file dell'Hub (/piani-marketing/…) o caricata su Firebase Storage. */
    image?: string | null;
}

export interface PlanPeriod {
    id: string;
    label: string;
    kind: 'month' | 'push';
    /** 1-12: il mese (anche per i PUSH, il mese in cui cadono). */
    month: number;
    /** Solo mesi: peso nell'anno (i pesi dei mesi fanno 1). */
    weight?: number;
}

export interface ServiceType {
    id: string;
    label: string;
    /** La voce che prende il resto del mese (1 meno le altre). */
    rest?: boolean;
}

export interface PlanEvent {
    id: string;
    name: string;
    from: string | null;
    to: string | null;
    /** Azienda che partecipa (id). */
    company: string;
    /** Peso dell'evento tra quelli della stessa azienda. */
    quota: number;
    /** Budget definitivo dell'evento, quando si sa. */
    definitivo: number | null;
    dateStatus: string;
    attendance: string;
    source: string;
}

export type ActivityType = 'mese' | 'push' | 'evento' | 'presentazione' | 'servizio' | 'mezzo';

export interface PlanActivity {
    id: string;
    itemId: string;
    /** Periodo (mese o PUSH). Per gli eventi: il mese in cui stanno nel piano. null = data da definire (nessun budget). */
    period: string | null;
    from: string | null;
    to: string | null;
    type: ActivityType;
    text: string;
    /** Solo servizio: il tipo (tagliando, gomme…). */
    serviceType?: string | null;
    /** Solo evento. */
    eventId?: string | null;
    /** Le attività del mese che dividono il budget con una presentazione prendono il resto. */
    share?: 'presentation' | 'rest' | null;
    /** Il mezzo offline (id di offlineMedia: volantini, radio…). Per le attività «mezzo» è il mezzo che pagano; per
     *  le attività del mese dice che quell'attività conta già come quel mezzo (es. volantini di gennaio). */
    medium?: string | null;
    /** Solo mezzo: i PUSH di cui usa una quota dell'offline (uno o più). */
    pushPeriods?: string[] | null;
}

export interface FixedBase {
    eventsShare: number;
    events: Record<string, number>;
    voci: Record<string, { online: number; offline: number }>;
    items: Record<string, { basePct: number; off: number }>;
    weights: Record<string, number>;
    pushOnline: number;
    pushOffline: number;
    channelGroups: Record<string, Partial<Record<ChannelId, number>>>;
    presentationShare: number;
    serviceMix: Record<string, Record<string, number>>;
    offlineMix: Record<string, Record<string, number>>;
    companies: Record<string, { revenue: number; pct: number }>;
}

export interface FixedBudget { online: number; offline: number; channels: Partial<Record<ChannelId, number>> }

export interface MarketingPlan {
    year: number;
    title: string;
    companies: PlanCompany[];
    /** Solo da mostrare: quanto spende in media un concessionario (quota del fatturato). */
    benchmarkPct: number | null;
    /** Quota del budget totale per gli eventi sul territorio (tutta offline). */
    eventsShare: number;
    voci: PlanVoce[];
    items: PlanItem[];
    periods: PlanPeriod[];
    /** Quota dell'online e dell'offline che va ai PUSH (divisa in parti uguali tra i PUSH). */
    pushOnline: number;
    pushOffline: number;
    channelGroups: ChannelGroup[];
    serviceTypes: ServiceType[];
    /** mese (1-12) → tipo → quota del budget service del mese. Il tipo «rest» si calcola. */
    serviceMix: Record<string, Record<string, number>>;
    /** Quota del budget del mese per una presentazione di un modello nuovo. */
    presentationShare: number;
    events: PlanEvent[];
    activities: PlanActivity[];
    /** Come si divide l'online di ogni canale tra i tipi di campagna (Always On, Raccolta lead…). Le quote di un canale
     *  che non fanno 100% si riproporzionano. Facoltativo. */
    campaignTypes?: { id: string; label: string }[];
    campaignMix?: Partial<Record<ChannelId, Record<string, number>>>;
    /** Come si divide l'offline (eventi esclusi) di ogni gruppo di categorie tra i mezzi (volantini, affissioni…).
     *  Le quote di un gruppo si riproporzionano se non fanno 100%. Facoltativo. */
    offlineMedia?: { id: string; label: string }[];
    offlineGroups?: { id: string; label: string; categories: string[] }[];
    offlineMix?: Record<string, Record<string, number>>;
    /** Quota dell'offline dei PUSH di ogni gruppo che va a un mezzo (giornali, volantini…): la prendono le attività
     *  «mezzo» del modello, e i suoi PUSH tengono il resto. Facoltativo. */
    pushMediaShare?: Record<string, Record<string, number>>;
    /** Se c'è, le quote dei PUSH per mezzo si ricalcolano dalla sezione «offline per mezzo» (offlineMix), in
     *  quest'ordine (il primo mezzo ha la precedenza), e pushMediaShare non si usa. */
    pushMediaOrder?: string[];
    /** Preventivi scritti a mano su singole attività (id → euro). Il budget del modello (o dell'evento) non cambia:
     *  le altre attività dello stesso modello (o evento) si dividono il resto in proporzione. */
    activityBudget?: Record<string, number>;
    note?: string;
    /** Piano caricato da un foglio Excel con formule sue: il budget di ogni riga è quello del foglio (online, offline,
     *  canali) e i parametri non lo ricalcolano. Voci, modelli ed eventi si sommano dalle righe. */
    fixedBudgets?: Record<string, FixedBudget>;
    /** I parametri ricavati dalle righe del foglio quando è stato caricato: cambiando i parametri, le righe si
     *  riproporzionano rispetto a questi (lib/marketing-plan/engine.ts, deriveFixedParams). */
    fixedBase?: FixedBase;
    /** Nome del file da cui è stato caricato. */
    importedFrom?: string;
    /** Piano creato con l'AI: cosa confermare con il cliente e le fonti della ricerca. */
    toVerify?: string[];
    sources?: { title: string; url: string }[];
}

/** I risultati di una riga del piano, compilati a mano (staff o concessionario). */
export interface ActivityResult {
    definitivo?: number | null;
    lead?: number | null;
    appuntamenti?: number | null;
    daOffline?: number | null;
    vendite?: number | null;
    updatedAt?: string;
    updatedBy?: string;
}

export const RESULT_FIELDS = ['definitivo', 'lead', 'appuntamenti', 'daOffline', 'vendite'] as const;
export type ResultField = (typeof RESULT_FIELDS)[number];
export const RESULT_LABEL: Record<ResultField, string> = {
    definitivo: 'Budget definitivo',
    lead: 'Lead ricevuti',
    appuntamenti: 'Appuntamenti',
    daOffline: 'di cui da offline',
    vendite: 'Vendite',
};
