/**
 * lib/brief-ai.ts
 *
 * Prima di inviare una richiesta di lavorazione, l'AI la rilegge e propone miglioramenti campo per campo
 * (obiettivo più chiaro, pubblico, formati, messaggi…). Il cliente sceglie quali accettare oppure invia com'è.
 * Qui solo il prompt e la pulizia della risposta: pure.
 */
import { CLIENT_BRIEF_TEXT_FIELDS, TEXT_MAX, TITLE_MAX, type ClientBriefInput, type ClientBriefTextField } from './client-brief';

export type BriefField = 'title' | 'request' | ClientBriefTextField;

export const BRIEF_FIELD_LABEL: Record<BriefField, string> = {
    title: 'Titolo',
    request: 'Obiettivo',
    references: 'Esempi e riferimenti',
    contactPerson: 'Referente',
    formatDimensions: 'Formati e dimensioni',
    toneOfVoice: 'Tono di voce',
    stylePreferences: 'Stile desiderato o da evitare',
    keyMessages: 'Messaggi chiave',
    slogans: 'Claim o slogan da usare',
    publishingPlatforms: 'Dove verrà pubblicato',
    approvalStakeholders: 'Chi approva il lavoro',
    deliveryMethods: 'Come volete ricevere i file',
};

/** Campi che l'AI può proporre: niente referente, approvazioni e consegna, che sa solo il cliente. */
const SUGGESTIBLE: BriefField[] = ['title', 'request', 'formatDimensions', 'toneOfVoice', 'stylePreferences', 'keyMessages', 'publishingPlatforms'];

const maxLen = (f: BriefField) => (f === 'title' ? TITLE_MAX : f === 'request' ? TEXT_MAX : CLIENT_BRIEF_TEXT_FIELDS[f]);

export interface BriefSuggestion { field: BriefField; label: string; value: string; why: string }
export interface BriefReview { summary: string; suggestions: BriefSuggestion[]; questions: string[] }

export function buildBriefReviewPrompt(brief: ClientBriefInput, ctx: { clientName: string; sector?: string; services: string[] }): string {
    const righe = (['title', 'request', ...Object.keys(CLIENT_BRIEF_TEXT_FIELDS)] as BriefField[])
        .map((f) => `- ${f} (${BRIEF_FIELD_LABEL[f]}): ${((brief as any)[f] ?? '').toString().trim() || '(vuoto)'}`)
        .join('\n');
    return `Sei un account di un'agenzia di marketing italiana (WR Digital). Il cliente «${ctx.clientName}»${ctx.sector ? ` (${ctx.sector})` : ''} sta per inviare questa richiesta di lavorazione all'agenzia.

Servizi scelti: ${ctx.services.length ? ctx.services.join(', ') : 'nessuno'}
Scadenza: ${brief.deadline ?? 'non indicata'}
Campi della richiesta:
${righe}

Proponi miglioramenti che rendano la richiesta più chiara e completa per chi la deve realizzare: obiettivo concreto e misurabile, a chi è rivolta, formati adatti ai canali, messaggi chiave, tono. Regole:
- Scrivi in italiano semplice, con la voce del cliente (prima persona plurale), senza gergo.
- Non inventare fatti che il cliente non ha scritto: niente prezzi, date, promozioni, nomi di prodotti o numeri nuovi. Se un'informazione manca, mettila tra le domande, non nel testo.
- Proponi solo campi tra: ${SUGGESTIBLE.join(', ')}. Al massimo 5 proposte, solo dove cambia davvero qualcosa. Il valore è il testo completo del campo, pronto da sostituire (per i campi già scritti, mantieni il senso e le informazioni del cliente).
- Se la richiesta è già chiara, nessuna proposta.
- Non usare mai le virgolette doppie dentro i testi.

Rispondi con questo JSON:
{"summary":"una frase su come migliora la richiesta (vuota se non serve)","suggestions":[{"field":"request","value":"testo completo proposto","why":"perché, in poche parole"}],"questions":["domanda breve su un'informazione che manca (max 3)"]}`;
}

/** Pulisce la risposta dell'AI: solo campi ammessi, testi diversi dall'originale e nei limiti, al massimo 5. */
export function normalizeBriefReview(raw: any, brief: ClientBriefInput): BriefReview {
    const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+\n/g, '\n').trim().slice(0, max) : '');
    const seen = new Set<BriefField>();
    const suggestions: BriefSuggestion[] = [];
    for (const s of Array.isArray(raw?.suggestions) ? raw.suggestions : []) {
        const field = s?.field as BriefField;
        if (!SUGGESTIBLE.includes(field) || seen.has(field)) continue;
        const value = clean(s?.value, maxLen(field));
        const before = (((brief as any)[field] ?? '') as string).trim();
        if (!value || value === before || value.length < 3) continue;
        seen.add(field);
        suggestions.push({ field, label: BRIEF_FIELD_LABEL[field], value, why: clean(s?.why, 240) });
        if (suggestions.length >= 5) break;
    }
    const questions = (Array.isArray(raw?.questions) ? raw.questions : []).map((q: unknown) => clean(q, 200)).filter(Boolean).slice(0, 3);
    return { summary: suggestions.length ? clean(raw?.summary, 300) : '', suggestions, questions };
}
