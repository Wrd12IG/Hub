/*
 * Spiegazioni delle voci dei report, in parole semplici: servono soprattutto al cliente, che non sa cosa sono CTR,
 * CPM o «sessioni». Ogni voce ha cosa misura e come leggerla. `spiegazione(etichetta)` trova la voce partendo
 * dall'etichetta così come compare nella pagina («CTR %», «Costo per lead Meta», «Mi piace organici»…).
 */

export interface Voce {
    /** Nome della voce come titolo della spiegazione. */
    titolo: string;
    /** Cosa misura. */
    cosa: string;
    /** Come leggerla: se è meglio alta o bassa, con cosa confrontarla. */
    lettura?: string;
    /** Etichette che portano a questa voce, già normalizzate (minuscole, senza € e %). */
    nomi: string[];
}

export const GLOSSARIO: Voce[] = [
    // Pubblicità
    { titolo: 'Spesa', nomi: ['spesa', 'spesa totale', 'spesa pubblicitaria', 'spesa ads', 'costo', 'cost', 'budget speso', 'spend'],
        cosa: 'Quanto è stato speso in pubblicità nel periodo: è la cifra che le piattaforme (Meta, Google) hanno addebitato.',
        lettura: 'Va letta insieme ai risultati: conta quanto rende ogni euro, non la cifra da sola.' },
    { titolo: 'Lead', nomi: ['lead', 'lead ricevuti', 'contatti', 'contatti ricevuti', 'contatti / prenotazioni ricevuti', 'leads'],
        cosa: 'Le persone che hanno lasciato i loro dati per essere ricontattate: un modulo compilato, una richiesta di informazioni o di preventivo.',
        lettura: 'Più sono, meglio è. Conta anche la qualità: un lead è una persona da richiamare, non ancora un cliente.' },
    { titolo: 'Costo per risultato', nomi: ['costo per lead', 'costo per risultato', 'costo per conversione', 'cpa', 'costo per acquisto', 'cost per lead'],
        cosa: 'Quanto è costato in media ogni risultato: la spesa divisa per il numero di lead (o di conversioni, o di acquisti).',
        lettura: 'Più è basso, meglio è. È il numero più utile per capire se la pubblicità conviene.' },
    { titolo: 'Conversioni', nomi: ['conversioni', 'eventi chiave', 'conversions', 'risultati'],
        cosa: 'Le azioni utili che il sito o le campagne registrano: un modulo inviato, una chiamata, un acquisto. Quali azioni contano dipende da come è impostato il tracciamento.',
        lettura: 'Più sono, meglio è. Se il numero cambia di colpo, a volte è cambiato il tracciamento e non il risultato.' },
    { titolo: 'Click', nomi: ['click', 'clic', 'clicks', 'click sul link'],
        cosa: 'Quante volte le persone hanno cliccato su un annuncio o un contenuto per aprire il sito o la pagina.',
        lettura: 'Più sono, più traffico arriva. Da soli non dicono se quelle persone poi diventano clienti.' },
    { titolo: 'CTR (tasso di clic)', nomi: ['ctr', 'tasso di clic', 'click-through rate'],
        cosa: 'La percentuale di persone che, vedendo l\'annuncio, ci hanno cliccato: click diviso impression.',
        lettura: 'Più è alto, più l\'annuncio interessa. Sui social 1–2% è nella media, sulle ricerche Google è di solito più alto.' },
    { titolo: 'CPC (costo per clic)', nomi: ['cpc', 'costo per clic', 'costo per click', 'cpc medio'],
        cosa: 'Quanto è costato in media ogni clic sull\'annuncio: spesa divisa per i click.',
        lettura: 'Più è basso, meglio è, purché i click poi portino contatti.' },
    { titolo: 'CPM (costo per mille)', nomi: ['cpm', 'costo per mille'],
        cosa: 'Quanto costa mostrare l\'annuncio mille volte.',
        lettura: 'Dice quanto è caro farsi vedere: sale nei periodi affollati (per esempio a novembre e dicembre).' },
    { titolo: 'Impression', nomi: ['impression', 'impressions', 'impressioni', 'visualizzazioni annuncio'],
        cosa: 'Quante volte un annuncio o un contenuto è stato mostrato. La stessa persona può contare più volte.',
        lettura: 'Misura la visibilità, non l\'interesse: va letta insieme a click e copertura.' },
    { titolo: 'Copertura (reach)', nomi: ['copertura', 'reach', 'persone raggiunte', 'copertura media per reel'],
        cosa: 'Quante persone diverse hanno visto il contenuto o l\'annuncio almeno una volta.',
        lettura: 'Più è alta, più persone nuove vi conoscono. A differenza delle impression, ogni persona conta una volta sola.' },
    { titolo: 'Frequenza', nomi: ['frequenza', 'frequency'],
        cosa: 'Quante volte in media ogni persona ha visto l\'annuncio: impression divise per copertura.',
        lettura: 'Fra 1,5 e 3 di solito va bene. Molto più alta vuol dire che l\'annuncio viene mostrato sempre alle stesse persone e stanca.' },
    { titolo: 'ROAS (ritorno sulla spesa)', nomi: ['roas', 'ritorno sulla spesa'],
        cosa: 'Quanto si è venduto per ogni euro speso in pubblicità. 3x vuol dire 3 € di vendite per 1 € speso.',
        lettura: 'Più è alto, meglio è. Si può calcolare solo se le vendite sono tracciate: altrimenti compare un trattino.' },
    { titolo: 'Da clic a lead', nomi: ['click → lead', 'click a lead', 'da click a lead', 'lead rate', 'tasso di conversione', 'tasso conversione'],
        cosa: 'La percentuale di clic che diventa un contatto: su 100 persone arrivate, quante lasciano i loro dati.',
        lettura: 'Più è alta, meglio funzionano la pagina e l\'offerta. Se è bassa, spesso è la pagina di arrivo da migliorare.' },
    { titolo: 'Campagne attive', nomi: ['campagne attive'],
        cosa: 'Quante campagne pubblicitarie erano accese nel periodo.' },

    // Social
    { titolo: 'Follower', nomi: ['follower', 'followers', 'fan', 'iscritti', 'subscribers'],
        cosa: 'Le persone che seguono il profilo (su YouTube si chiamano iscritti).',
        lettura: 'Crescono lentamente: conta più la tendenza nei mesi che il numero di un singolo giorno.' },
    { titolo: 'Nuovi follower', nomi: ['nuovi follower', 'followers giornalieri', 'follower giornalieri', 'acquisiti'],
        cosa: 'Quante persone hanno iniziato a seguire il profilo nel periodo.' },
    { titolo: 'Follower persi', nomi: ['persi', 'follower persi'],
        cosa: 'Quante persone hanno smesso di seguire il profilo nel periodo. È normale perderne qualcuno ogni mese.' },
    { titolo: 'Saldo dei follower', nomi: ['saldo dei follower', 'saldo', 'saldo follower'],
        cosa: 'Nuovi follower meno quelli persi, giorno per giorno.',
        lettura: 'Sopra lo zero il profilo cresce, sotto lo zero cala.' },
    { titolo: 'Seguiti', nomi: ['seguiti', 'following'],
        cosa: 'Gli account che il profilo segue a sua volta.' },
    { titolo: 'Interazioni', nomi: ['interazioni', 'engagements', 'interazioni con i post'],
        cosa: 'Tutte le reazioni ai contenuti: mi piace, commenti, condivisioni e salvataggi.',
        lettura: 'Dicono quanto i contenuti coinvolgono. Più sono, più le piattaforme li mostrano ad altre persone.' },
    { titolo: 'Engagement', nomi: ['engagement', 'engagement rate', 'tasso di engagement'],
        cosa: 'Quanto le persone reagiscono ai contenuti in rapporto a quante li hanno visti, in percentuale.',
        lettura: 'Permette di confrontare post con visibilità diverse: un post visto da poche persone ma molto commentato ha un engagement alto.' },
    { titolo: 'Mi piace', nomi: ['mi piace', 'like', 'likes', 'reazioni'],
        cosa: 'Quante volte i contenuti hanno ricevuto un «mi piace».' },
    { titolo: 'Commenti', nomi: ['commenti', 'comments'],
        cosa: 'Quanti commenti hanno ricevuto i contenuti.',
        lettura: 'Valgono più dei mi piace: richiedono più impegno e spesso sono domande di potenziali clienti.' },
    { titolo: 'Salvataggi', nomi: ['salvati', 'salvataggi', 'risposte salvate', 'saved'],
        cosa: 'Quante volte le persone hanno salvato un contenuto per rivederlo più tardi.',
        lettura: 'Un segnale forte di interesse: di solito vengono salvati consigli, offerte e contenuti utili.' },
    { titolo: 'Condivisioni', nomi: ['condivisi', 'condivisioni', 'shares'],
        cosa: 'Quante volte i contenuti sono stati inviati ad altri o ripubblicati.',
        lettura: 'Portano il profilo davanti a persone nuove.' },
    { titolo: 'Visualizzazioni', nomi: ['visualizzazioni', 'viste', 'views', 'visualizzazioni video', 'visualizzazioni totali', 'visualizzazioni di pagina', 'visualizzazioni dei video del periodo', 'viste organiche'],
        cosa: 'Quante volte i contenuti (o la pagina, o la scheda) sono stati visti. La stessa persona può contare più volte.' },
    { titolo: 'Visite al profilo', nomi: ['visite profilo', 'visite al profilo', 'visite alla pagina', 'visite pagina', 'profile views'],
        cosa: 'Quante volte qualcuno ha aperto il profilo o la pagina, di solito dopo aver visto un contenuto.',
        lettura: 'Indica curiosità verso l\'attività: è il passo prima di seguire, scrivere o visitare il sito.' },
    { titolo: 'Contenuti pubblicati', nomi: ['contenuti', 'contenuti totali', 'post', 'reels', 'video totali', 'video del periodo', 'numero di post', 'post giornalieri', 'post a settimana'],
        cosa: 'Quanti contenuti (post, reel, video) sono stati pubblicati.' },

    // Sito
    { titolo: 'Sessioni', nomi: ['sessioni', 'sessioni sito', 'visite', 'sessions'],
        cosa: 'Le visite al sito. Se la stessa persona torna dopo un po\' (o il giorno dopo), conta come una nuova sessione.',
        lettura: 'Misurano il traffico: vanno lette insieme a da dove arrivano e a quante conversioni portano.' },
    { titolo: 'Utenti', nomi: ['utenti', 'utenti attivi', 'utenti sito', 'active users', 'visitatori'],
        cosa: 'Le persone diverse che hanno visitato il sito nel periodo (più precisamente: i dispositivi diversi).' },
    { titolo: 'Ricavi', nomi: ['revenue', 'ricavi', 'fatturato', 'fatturato del sito', 'fatturato totale', 'vendite online', 'ordini'],
        cosa: 'Il valore delle vendite registrate sul sito o dal canale nel periodo.',
        lettura: 'Compare solo se il sito vende online e il tracciamento degli acquisti è attivo; altrimenti resta a zero.' },
    { titolo: 'Canale', nomi: ['canale', 'canali', 'da dove arrivano'],
        cosa: 'Da dove arrivano i visitatori: Paid Search = annunci Google; Organic Search = ricerca normale su Google; Organic Social = social senza pubblicità; Paid Social = pubblicità sui social; Direct = indirizzo scritto a mano o preferiti; Referral = link da altri siti.' },
    { titolo: 'Sorgente / mezzo', nomi: ['sorgente / mezzo', 'sorgente', 'source / medium'],
        cosa: 'Il dettaglio del canale: il sito o la piattaforma di provenienza (es. google, facebook) e il tipo di traffico (es. cpc = a pagamento, organic = gratuito).' },
    { titolo: 'Click organici', nomi: ['click organici', 'click da ricerca google'],
        cosa: 'Quante volte le persone hanno cliccato sul sito nei risultati normali di Google (non a pagamento).',
        lettura: 'Crescono con il lavoro SEO: articoli, pagine curate, recensioni. Si muovono lentamente, mese dopo mese.' },
    { titolo: 'Posizione media', nomi: ['posizione media', 'posizione'],
        cosa: 'In che posizione compare in media il sito nei risultati di Google. 1 vuol dire primo risultato.',
        lettura: 'Più è basso, meglio è: sotto 10 vuol dire prima pagina di Google.' },

    // Google Business Profile
    { titolo: 'Chiamate', nomi: ['chiamate', 'chiamate da google maps', 'telefonate'],
        cosa: 'Quante persone hanno chiamato direttamente dalla scheda Google dell\'attività.' },
    { titolo: 'Indicazioni stradali', nomi: ['indicazioni', 'indicazioni stradali', 'richieste di indicazioni'],
        cosa: 'Quante persone hanno chiesto a Google Maps la strada per arrivare alla sede.',
        lettura: 'È uno dei segnali più vicini a una visita vera in sede.' },
    { titolo: 'Click al sito', nomi: ['click sito', 'click al sito', 'clic sul sito web'],
        cosa: 'Quante persone sono passate dalla scheda Google al sito.' },
    { titolo: 'Valutazione media', nomi: ['rating', 'valutazione', 'valutazione media', 'valutazione media recensioni'],
        cosa: 'La media delle stelle delle recensioni su Google, da 1 a 5.',
        lettura: 'Sopra 4,5 è ottima. Le recensioni recenti pesano più di quelle vecchie per chi le legge.' },
    { titolo: 'Nuove recensioni', nomi: ['nuove recensioni', 'recensioni'],
        cosa: 'Quante recensioni nuove sono arrivate su Google nel periodo.' },

    // Email e affiliazione
    { titolo: 'Destinatari', nomi: ['destinatari', 'recipients'],
        cosa: 'A quante persone sono state inviate le email nel periodo.' },
    { titolo: 'Tasso di apertura', nomi: ['tasso apertura', 'tasso di apertura', 'open rate'],
        cosa: 'La percentuale di destinatari che ha aperto l\'email.',
        lettura: 'Intorno al 30–40% è nella media. È un dato approssimato: alcuni programmi di posta «aprono» le email da soli.' },
    { titolo: 'Disiscrizioni', nomi: ['disiscrizioni', 'unsubscribe rate'],
        cosa: 'La percentuale di destinatari che ha chiesto di non ricevere più email.',
        lettura: 'Sotto lo 0,5% è normale. Se sale, le email sono troppe o poco interessanti.' },
    { titolo: 'Transazioni', nomi: ['transazioni', 'transactions'],
        cosa: 'Quanti acquisti sono arrivati dal canale.' },
    { titolo: 'Fatturato da flussi', nomi: ['di cui flussi'],
        cosa: 'La parte del fatturato da email arrivata dalle email automatiche (benvenuto, carrello abbandonato, dopo l\'acquisto…).' },
    { titolo: 'Fatturato da campagne', nomi: ['di cui campagne'],
        cosa: 'La parte del fatturato da email arrivata dalle newsletter e dalle campagne inviate a mano.' },
    { titolo: 'Costo del canale', nomi: ['costo canale'],
        cosa: 'Quanto è costata l\'affiliazione: commissioni pagate ai siti partner più i costi della piattaforma.' },
    { titolo: 'Vendite non confermate', nomi: ['non confermato'],
        cosa: 'Vendite arrivate dai siti partner ma non ancora confermate: possono ancora essere annullate (resi, ordini cancellati).' },
    { titolo: 'Scontrino medio', nomi: ['scontrino medio', 'valore medio ordine', 'average order value'],
        cosa: 'Quanto vale in media un acquisto: il totale delle vendite diviso il numero di ordini.' },
];

/** Parole che indicano la piattaforma o il tipo e non cambiano il significato della voce. */
const QUALIFICATORI = ['meta ads', 'google ads', 'meta', 'google', 'linkedin', 'facebook', 'instagram', 'tiktok', 'youtube', 'sito', 'social',
    'organici', 'organiche', 'organico', 'organica', 'totale', 'totali', 'del periodo', 'nel periodo'];

export function normalizza(etichetta: string): string {
    return etichetta
        .toLowerCase()
        .replace(/\(stima\)/g, '')
        .replace(/[€%]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

const INDICE = new Map<string, Voce>();
for (const v of GLOSSARIO) for (const n of v.nomi) INDICE.set(n, v);

function togliQualificatori(s: string): string {
    let cur = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    for (let changed = true; changed;) {
        changed = false;
        for (const q of QUALIFICATORI) {
            if (cur.endsWith(` ${q}`)) { cur = cur.slice(0, -q.length - 1).trim(); changed = true; }
        }
    }
    return cur;
}

/** La spiegazione per un'etichetta come compare nella pagina, o null se non ce n'è una. */
export function spiegazione(etichetta: string | null | undefined): Voce | null {
    if (!etichetta) return null;
    const n = normalizza(etichetta);
    if (!n) return null;
    const diretta = INDICE.get(n);
    if (diretta) return diretta;
    const pulita = togliQualificatori(n);
    const pulitaTrovata = INDICE.get(pulita);
    if (pulitaTrovata) return pulitaTrovata;
    // «Costo per prenotazione», «Costo per acquisto Meta»…: tutti costi per risultato.
    if (/^costo per /.test(pulita)) return INDICE.get('costo per risultato') ?? null;
    return null;
}
