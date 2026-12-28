// Type definitions for the application

export interface User {
    id: string;
    email: string;
    name: string;
    role: 'Amministratore' | 'Project Manager' | 'Collaboratore' | 'Cliente';
    avatar?: string;
    color?: string;
    phone?: string;
    status?: 'Attivo' | 'Inattivo';
    clientId?: string;
    createdAt?: string;
    updatedAt?: string;
    departmentId?: string;
    teamId?: string;
    bio?: string;
    startDate?: string;
    birthDate?: string; // Data di nascita per celebrazioni compleanno (formato: YYYY-MM-DD)
    skills?: string[];
    salary?: number;
    hourlyRate?: number; // Costo orario dell'utente per il calcolo dei costi cliente
    visibleDashboardWidgets?: string[]; // Widget della dashboard visibili per questo utente (configurato dall'admin)
    /** Può approvare un post senza passare dal cliente (oltre agli Amministratori). Si imposta sul documento utente. */
    canSkipClientApproval?: boolean;
    /** false = resta sull'interfaccia classica; assente o true = nuova interfaccia (lib/nuova-interfaccia.ts). */
    nuovaInterfaccia?: boolean;
    /** I colori che questa persona vede nel form delle attività (lib/palette.ts); assente = tavolozza di base. */
    colorPalette?: string[];
    /** Cosa fa in agenzia (lib/mansioni.ts): decide cosa mostra il suo Cruscotto, non cosa può aprire. */
    mansione?: 'Account' | 'Graphic designer' | 'Content creator';
}

export interface Client {
    id: string;
    name: string;
    email?: string;
    phone?: string;
    address?: string;
    budget?: number;
    color?: string;
    notes?: string;
    /** Logo del cliente (URL, di solito su Firebase Storage). Senza, si usa l'icona del suo sito; senza sito, le iniziali. */
    logoUrl?: string | null;
    managedBy?: string[]; // User IDs managing this client
    socialManagerId?: string; // Social Media Manager assigned to this client
    backupManagerId?: string | null; // PM di backup: stessi diritti di un responsabile sulla scheda cliente
    archived?: boolean | null; // Cliente non più seguito: resta nello storico ma sparisce da elenchi e selettori (lib/client-archive.ts)
    archivedAt?: string | null;
    allowedActivityTypeIds?: string[]; // IDs of activity types allowed for this client
    publicToken?: string; // Token for public secure access
    publicTokenCreatedAt?: string;
    createdAt?: string;
    updatedAt?: string;
    // Social & Marketing Profile (stored as part of Client for simplicity, or in a separate collection)
    socialProfile?: SocialProfile;
    // Social integration flags (populated at runtime by the API route from sub-collections)
    hasYoutubeToken?: boolean;
    youtubeChannelName?: string;
    hasTiktokToken?: boolean;
    tiktokDisplayName?: string;
    hasLinkedinToken?: boolean;
    linkedinOrgName?: string;
    // Extra account ids for marketing reporting (see lib/windsor-client.ts,
    // lib/reporting.ts) that don't already have a home elsewhere on Client.
    // Meta Ads / Google Ads / GA4 reuse metaAdAccountId / googleAdAccountId /
    // ga4PropertyId (set by the "Setup API" tab / PlatformConnections) instead
    // of duplicating them here — only these three are Windsor-only.
    windsorAccounts?: {
        instagram?: string;         // Instagram business account id
        searchconsole?: string;     // Verified site URL
        linkedin_organic?: string;  // LinkedIn organization id
        facebook_page?: string;     // Facebook page id (connettore facebook_organic)
        gbp?: string[];             // One Windsor GBP account id per sede (multi-location)
        tiktok?: string;            // Account id Windsor (connettore tiktok_organic)
    };
    // Mail mensile dei KPI (lib/kpi-profiles.ts): quali KPI guardare e se il cliente entra nella mail. Opt-in: senza il
    // flag acceso il cliente non compare, e senza profilo non si sa quali KPI mostrare.
    kpiProfile?: 'auto' | 'ecommerce' | 'locale' | 'b2b' | 'social' | null;
    /** Anni con un piano marketing (clients/{id}/marketingPlans): mostra la sezione «Piano marketing» anche al concessionario. */
    marketingPlanYears?: number[];
    /** Il concessionario vede il piano marketing nella sua area (lo accende lo staff). */
    marketingPlanVisible?: boolean;
    /** Il sito: fatto da noi, gestito da noi o non nostro (sezione Siti). Senza valore = da decidere. */
    siteManaged?: 'realizzato' | 'gestito' | 'no' | null;
    monthlyKpiMail?: boolean;
    /** Elenco KPI solo di questo cliente (1-5): ha la precedenza su quello del profilo. Assente/null = usa il profilo. */
    kpiSelection?: string[] | null;
}

export interface SocialProfile {
    platforms: string[];
    toneOfVoice: string;
    sector: string;
    targetAudience: string;
    competitors: string;
    thingsToAvoid: string;
    aiInfo: string;
    frequencyDefault: 'settimanale' | 'mensile';
}

export interface SocialStrategy {
    id: string;
    clientId: string;
    createdBy: string;
    frequency: 'settimanale' | 'mensile';
    periodLabel: string;
    generationDate: string;
    sendDate?: string;
    periodObjective: string;
    periodEvents: string;
    periodNotes: string;
    outputJson: any; // Complete AI response
    manualNotes?: string;
    status: 'bozza' | 'inviata' | 'archiviata';
    shareId?: string; // For public preview
    clientApprovalStatus?: 'pending' | 'approved' | 'feedback';
    clientComments?: string;
    moodboards?: Record<number, string>; // index -> imageUrl
}

export interface Project {
    id: string;
    name: string;
    description?: string;
    status: 'Pianificazione' | 'In Corso' | 'Completato' | 'In Pausa' | 'Annullato';
    /** Brief da cui è nato il progetto (se c'è): il brief è il primo passo del flusso. */
    briefId?: string;
    clientId: string;
    startDate?: string;
    endDate?: string;
    budget?: number;
    teamLeaderId?: string;
    tags?: string;
    notes?: string;
    priority?: 'Bassa' | 'Media' | 'Alta' | 'Critica';
    createdBy?: string;
    createdAt?: string;
    updatedAt?: string;
    spentBudget?: number;
    progress: number;
}

export interface Attachment {
    url: string;
    filename: string;
    type?: string;
    size?: number;
    documentType?: 'Approvazione' | 'Altro';
    description?: string;
    date: string;
    userId?: string;
    version?: number;
}

export interface TaskComment {
    id: string;
    text: string;
    userId: string;
    timestamp: string;
}

export interface TaskApproval {
    userId: string;
    timestamp: string;
    notes?: string;
}

/** Un rifiuto del task: chi, quando e perché (la cronologia resta anche dopo l'approvazione). */
export interface TaskRejection {
    reason: string;
    at: string;
    byUserId?: string;
    byName?: string;
    /** Modifiche chieste dal cliente dall'area cliente (consegne). */
    byClient?: boolean;
}

export interface Task {
    id: string;
    title: string;
    description?: string;
    status: 'Da Fare' | 'In Lavorazione' | 'In Approvazione' | 'In Approvazione Cliente' | 'Approvato' | 'Annullato';
    priority: 'Bassa' | 'Media' | 'Alta' | 'Critica';
    dueDate?: string;
    estimatedDuration: number;
    timeSpent: number;
    actualDuration?: number;
    clientId: string;
    projectId?: string;
    assignedUserId?: string;
    /** Altre persone che ci lavorano insieme alla principale (lib/task-people.ts). */
    assignedUserIds?: string[];
    createdBy?: string;
    activityType?: string;
    dependencies?: string[];
    attachments?: Attachment[];
    comments?: TaskComment[];
    approvals?: TaskApproval[];
    requiresTwoStepApproval?: boolean;
    skipAttachmentOnApproval?: boolean;
    rejectionReason?: string;
    /** Tutti i rifiuti, dal primo all'ultimo (lib/task-decisions.ts). `rejectionReason` resta l'ultimo motivo. */
    rejections?: TaskRejection[];
    reworkCount?: number;  // Numero di volte che il task è stato rifiutato e rimandato in lavorazione
    cancelledAt?: string;  // Data di annullamento del task
    /** Da quando il task è nello stato attuale (si scrive a ogni cambio di stato). Serve a sapere da quanto aspetta il cliente. */
    statusChangedAt?: string;
    createdAt?: string;
    updatedAt?: string;
    spentBudget?: number;
    // Timer tracking fields
    timerStartedAt?: string;  // ISO timestamp when timer was started
    timerUserId?: string;     // User ID who started the timer
    editorialContentId?: string; // Link to editorial content
    /** Data di uscita del contenuto del PED da cui nasce il task (yyyy-MM-dd). Diversa dalla scadenza di produzione (dueDate). */
    publicationDate?: string;
    /** Brief del cliente da cui nasce il task (lib/brief-flow.ts): lo stato del brief segue i suoi task. */
    briefId?: string;
    /**
     * Il task è un post? Deciso quando nasce dal brief (area «Social» del tipo di attività, modificabile a mano).
     * Post: approvato internamente diventa un contenuto del PED. Non post: approvato internamente va al cliente.
     */
    isPost?: boolean;
    /** Quando la consegna è stata mandata al cliente (mail e area cliente). */
    deliverySentAt?: string;
}

export interface ActivityType {
    id: string;
    name: string;
    description?: string;
    hourlyRate: number;
    color?: string;
    hasDeadlineTask?: boolean;
    /** Area del menu «Tipo di attività» (lib/activity-categories.ts). */
    category?: string;
}

export interface Absence {
    id: string;
    userId: string;
    type: 'Ferie' | 'Malattia' | 'Permesso' | 'Altro';
    startDate: string;
    endDate: string;
    notes?: string;
    status: 'In Attesa' | 'Approvato' | 'Rifiutato';
    createdAt?: string;
}

export interface RolePermissions {
    [role: string]: string[];
}

export interface CalendarActivity {
    id: string;
    title: string;
    description?: string;
    startTime?: string;
    endTime?: string;
    start?: string;  // Legacy field name
    end?: string;    // Legacy field name
    color?: string;
    presetId?: string;
    /** La persona principale (filtri, report, costi la attribuiscono a lei). */
    userId?: string;
    /** Tutte le persone dell'attività, la principale per prima: uno shooting lo fanno in due o tre. */
    userIds?: string[];
    /** Importata da un calendario esterno (UID dell'evento iCal): la sincronizzazione la aggiorna e la toglie. */
    externalId?: string;
    externalSource?: 'google-ics';
    /** La risorsa del calendario condiviso prenotata (es. «Renault R5»). */
    resource?: string | null;
    clientId?: string;  // Legacy - single client
    clientIds?: string[]; // New - multiple clients
    /** Calendario condiviso (es. «Shooting»): se c'è, l'attività la vedono tutti, non solo chi l'ha creata. */
    calendarId?: string | null;
    notes?: string;
    createdAt?: string;
}

/** Un calendario condiviso («Shooting», «Eventi clienti», «Ferie agenzia»…): le sue attività le vedono tutti. */
export interface SharedCalendar {
    id: string;
    name: string;
    color?: string;
    description?: string;
    createdBy?: string;
    createdAt?: string;
    /** Google Calendar collegato: l'«indirizzo segreto in formato iCal». Lo legge solo il server (route admin e cron). */
    icsUrl?: string;
    /** La persona a cui intestare le attività importate (gli eventi di Google non hanno un assegnatario dell'Hub). */
    defaultUserId?: string;
    lastSyncAt?: string;
    lastSync?: { created: number; updated: number; removed: number; skippedRecurring: number; total: number; error?: string };
    /** Le risorse del calendario (per lo Shooting: le macchine). Un'attività ne prenota una; se è già presa, il modulo avvisa. */
    resources?: string[];
    /** Come chiamarle nel modulo («Macchina», «Sala», «Attrezzatura»). */
    resourceLabel?: string;
}

export interface CalendarActivityPreset {
    id: string;
    name: string;
    description?: string;
    color?: string;
    defaultDuration?: number;
    hourlyRate?: number;
}

// Costi aziendali - ripartiti su ogni dipendente per il calcolo del costo orario effettivo
export interface CompanyCosts {
    id?: string;
    dirigenza: number;      // Costi di dirigenza/management
    struttura: number;      // Costi di struttura (affitto, utenze, ecc.)
    varie: number;          // Altri costi vari
    updatedAt?: string;
    // Campi calcolati (non salvati in DB)
    totalMonthlyCost?: number;      // Totale mensile
    costPerEmployee?: number;       // Costo per dipendente al mese
    hourlyOverhead?: number;        // Sovrapprezzo orario da aggiungere al costo dipendente
}



export interface BriefService {
    id: string;
    name: string;
    categoryId: string;
    description?: string;
}

export interface BriefServiceCategory {
    id: string;
    name: string;
}

export interface Brief {
    id: string;
    // Core fields
    clientId: string;
    projectName: string; // Nome azienda/progetto
    title: string; // Can serve as a summary or same as projectName
    contactPerson: string;
    budget?: number;
    deadline?: string;
    mainObjective: string;

    // Services
    selectedServiceIds: string[];

    // Creative Details
    formatDimensions?: string;
    toneOfVoice?: string;
    stylePreferences?: string; // Stile desiderato o da evitare
    references?: string; // Esempi di riferimento

    // Content & Messages
    keyMessages?: string;
    slogans?: string;

    // Technical Constraints
    publishingPlatforms?: string;

    // Process & Approvals
    revisionCount?: string; // Numero di revisioni incluse
    approvalStakeholders?: string; // Stakeholder per approvazione
    deliveryMethods?: string; // Modalità di consegna preferita

    // Metadata
    /** Percorso: Inviato → In Revisione → Approvato (preso in carico) → In Lavorazione → Consegnato. Vedi lib/brief-status.ts. */
    status: 'Bozza' | 'Inviato' | 'In Revisione' | 'Approvato' | 'In Lavorazione' | 'Consegnato';
    createdAt: string;
    updatedAt?: string;
    createdBy?: string;
    /** Progetto creato da questo brief (se c'è): collega la richiesta al lavoro. */
    projectId?: string;
    /** Quando è stato segnato «Consegnato». */
    deliveredAt?: string;

    // Legacy/Optional
    description?: string;
    serviceCategoryId?: string;
    attachments?: Attachment[];
}

export interface ServiceContract {
    id: string;
    clientId: string;
    services: string[];
    startDate: string;
    endDate?: string;
    budget?: number;
    notes?: string;
}

export interface Message {
    id: string;
    text: string;
    senderId: string;
    userId?: string; // Alias for senderId
    timestamp: string;
    attachments?: Attachment[];
    replyCount?: number;
    readBy?: string[];  // Array of user IDs who have read this message
    reactions?: Record<string, string[]>;  // emoji -> array of user IDs
    replyTo?: {
        id: string;
        text: string;
        senderId: string;
        username?: string;
    };
    isEdited?: boolean;
    deleted?: boolean;
    deletedAt?: string;
}

export interface Conversation {
    id: string;
    memberIds: string[];
    lastMessage?: Message;
    type?: 'direct' | 'group_channel' | 'client_channel';
    name?: string;
    createdAt?: string;
    updatedAt?: string;
}

// Notification Types
export type NotificationType =
    // Tasks
    | 'task_assigned'
    | 'task_due_soon'      // 24h before
    | 'task_due_urgent'    // 3h before
    | 'task_overdue'
    | 'task_comment'
    | 'task_approval_requested'
    | 'task_client_approval_requested'
    | 'task_approved'
    | 'task_rejected'
    | 'task_attachment'
    | 'client_approval_reminder'
    // Projects
    | 'project_added'
    | 'project_due_soon'
    | 'project_completed'
    | 'project_new_task'
    // Absences
    | 'absence_request'
    | 'absence_approved'
    | 'absence_rejected'
    | 'absence_colleague'
    // Chat
    | 'chat_message'
    | 'chat_mention'
    | 'chat_group_added'
    | 'chat_unread_reminder'
    // Briefs
    | 'brief_assigned'
    | 'brief_approved'
    | 'brief_revision'
    | 'brief_delivered'
    // Editorial
    | 'editorial_due_soon'
    | 'editorial_publish_today'
    | 'editorial_client_response'
    | 'editorial_approval_requested'
    // Calendar
    | 'calendar_reminder'
    | 'calendar_event_assigned'
    // Scheda cliente
    | 'client_log_approval_requested'
    | 'client_log_approval_decided'
    // Pubblicazione
    | 'editorial_publish_failed'
    | 'editorial_publish_blocked'
    // Automazioni delle campagne (lib/ads-automation)
    | 'ads_alert';

export interface Notification {
    id: string;
    userId: string;
    text: string;
    title?: string;
    link?: string;
    type: NotificationType;
    category: 'task' | 'project' | 'absence' | 'chat' | 'brief' | 'editorial' | 'calendar' | 'system';
    priority: 'low' | 'normal' | 'high' | 'urgent';
    isRead: boolean;
    timestamp: string;
    resourceId?: string;
    resourceType?: string;
    readAt?: string;
    emailSent?: boolean;
    chatSent?: boolean;
    metadata?: Record<string, any>;
}

// Global notification settings (admin-managed)
export interface GlobalNotificationSettings {
    // By category - which channels are enabled globally
    categories: {
        task: { inApp: boolean; email: boolean; chat: boolean };
        project: { inApp: boolean; email: boolean; chat: boolean };
        absence: { inApp: boolean; email: boolean; chat: boolean };
        chat: { inApp: boolean; email: boolean; chat: boolean };
        brief: { inApp: boolean; email: boolean; chat: boolean };
        editorial: { inApp: boolean; email: boolean; chat: boolean };
        calendar: { inApp: boolean; email: boolean; chat: boolean };
    };
    // Quiet hours (global)
    quietHoursEnabled: boolean;
    quietHoursStart?: string; // "22:00"
    quietHoursEnd?: string;   // "08:00"
    // Email settings
    emailEnabled: boolean;
    emailFromName: string;
    emailFromAddress: string;
    // Chat bot settings
    chatBotEnabled: boolean;
    // Brevo API key (stored securely)
    brevoApiKey?: string;
}

// Email Template for customizable notifications
export interface EmailTemplate {
    id: string;
    type: NotificationType;
    name: string;
    subject: string;
    headerTitle: string;
    headerColor: string; // Gradient CSS
    bodyContent: string; // HTML content with placeholders like {{userName}}, {{taskTitle}}
    buttonText: string;
    isActive: boolean;
    createdAt?: string;
    updatedAt?: string;
}

// Available placeholders for email templates
export const EMAIL_TEMPLATE_PLACEHOLDERS = {
    common: ['{{userName}}', '{{link}}'],
    task: ['{{taskTitle}}', '{{taskId}}', '{{priority}}', '{{dueDate}}', '{{assignedBy}}', '{{approverName}}', '{{requesterName}}', '{{reason}}'],
    project: ['{{projectName}}', '{{projectId}}', '{{clientName}}', '{{deadline}}', '{{days}}'],
    absence: ['{{type}}', '{{startDate}}', '{{endDate}}'],
    chat: ['{{senderName}}', '{{preview}}', '{{conversationName}}', '{{groupName}}', '{{count}}'],
    brief: ['{{briefTitle}}'],
    editorial: ['{{topic}}', '{{clientName}}'],
    calendar: ['{{eventTitle}}', '{{date}}']
};

// Editorial Plan Types
/** I canali di pubblicazione di un contenuto: sono gli stessi booleani di EditorialContent. */
export type PublishChannel = 'facebook' | 'instagram' | 'igStories' | 'fbStories' | 'linkedin' | 'tiktok' | 'youtube' | 'gbp';

/**
 * Esito di UN canale. Lo stato globale del contenuto non basta: Instagram può essere andato e LinkedIn no.
 * 'unsupported' = il canale è richiesto ma non ha ancora un modo di pubblicare (TikTok, YouTube).
 */
export interface ChannelPublishState {
    status: 'publishing' | 'published' | 'failed' | 'unsupported';
    postId?: string;
    postUrl?: string;
    error?: string;
    attempts?: number;
    /** Account Windsor già serviti (GBP multi-sede): un nuovo tentativo salta quelli, così non raddoppia i post. */
    doneAccounts?: string[];
    lastAttemptAt?: string;
    publishedAt?: string;
    /** Programmato a mano fuori dal Hub (storie con link sticker in Meta Business Suite): chi e quando. */
    via?: 'business-suite';
    markedBy?: string;
}

export type PublishResults = Partial<Record<PublishChannel, ChannelPublishState>>;

/** Richiesta di approvazione al cliente tramite il link pubblico. Lo stato del contenuto segue (vedi lib/content-approval.ts). */
export interface ContentApproval {
    status: 'requested' | 'approved' | 'changes';
    requestedAt: string;
    requestedBy?: string;
    respondedAt?: string;
    /** Nome indicato dal cliente nel rispondere (il link non identifica una persona). */
    respondedBy?: string;
    comment?: string;
    /** Approvato internamente senza passare dal cliente: chi l'ha fatto è in respondedBy. */
    bypass?: boolean;
    /** Impronta di ciò che è stato approvato (testo, media, canali): se cambia dopo, il post non esce finché non si riapprova. */
    contentHash?: string;
}

export interface EditorialContent {
    id: string;
    topic: string;
    clientId: string;
    /** Strategia social da cui nasce il contenuto, se c'è. */
    strategyId?: string;
    format: string;
    status: string;
    publicationDate?: string;
    focus?: string;
    copy?: string;
    facebook: boolean;
    instagram: boolean;
    igStories?: boolean;
    /** Storie Facebook: Windsor non le pubblica, restano da fare a mano come TikTok e YouTube. */
    fbStories?: boolean;
    linkedin: boolean;
    tiktok: boolean;
    youtube: boolean;
    gbp: boolean;
    /** Hashtag (#): scritti con o senza il simbolo, il Hub lo aggiunge. */
    tags?: string;
    /** Menzioni (@): idem. */
    mentions?: string;
    /** Link delle storie. L'API di Meta non pubblica il link sticker: una storia con link si programma da Business Suite (lib/story-editor/business-suite.ts). */
    storyLink?: string;
    /** Link sticker per slide (dagli sticker «link» dell'editor): slide da 0, indirizzo e zona dove metterlo in Business Suite. */
    storyLinkStickers?: { slide: number; url: string; area?: 'alto' | 'centro' | 'basso' }[];
    /** Progetto dell'editor delle storie (testo JSON: lib/story-editor/serialize.ts), per riaprirlo e modificarlo. */
    storyData?: string;
    /**
     * Le storie finali, nell'ordine delle slide: un video MP4 per le slide con GIF o video di sfondo, un JPEG per le altre.
     * Se c'è, la pubblicazione delle storie usa questo elenco al posto di imageUrls (che resta come anteprima).
     */
    storyMedia?: { url: string; kind: 'image' | 'video' }[];
    /**
     * La proposta completa del Piano PED (testo JSON: lib/ped-plan/spec.ts, PlanPost): copione, scheda per scheda i testi a schermo,
     * slide del carosello, fotogrammi delle storie, testo alternativo e avvisi. NON è il testo che esce sul profilo (quello è `copy`).
     */
    proposal?: string;
    imageUrls?: string[];
    videoUrl?: string; // URL for video content
    /** Copertina del video (JPEG, https): Instagram la usa come immagine del Reel. */
    coverUrl?: string;
    taskId?: string;
    /** Tutti i task collegati al contenuto (produzione di grafica, video, foto): taskId resta il primo, per i contenuti esistenti. */
    taskIds?: string[];
    projectId?: string;
    customFields?: Record<string, string>;
    /** Esito per canale, scritto da chi pubblica (cron/Zapier). Assente = mai tentato. */
    publishResults?: PublishResults;
    /** Ultimo avviso mandato per questo contenuto («fermo prima di uscire»): serve a non ripeterlo ad ogni giro della cron. */
    publishAlert?: { kind: string; at: string };
    approval?: ContentApproval;
    /** Lo staff lo mostra nel calendario del cliente anche da bozza (solo data, titolo, formato e canali). */
    calendarioCliente?: boolean;
    createdAt?: string;
    updatedAt?: string;
}

export interface EditorialFormat {
    id: string;
    name: string;
    description?: string;
}

export interface EditorialColumn {
    id: string;
    name: string;
    slug: string;
    type: 'text' | 'textarea' | 'select';
    options?: string[];
    clientIds?: string[];
}

export interface EditorialStatus {
    id: string;
    name: string;
    color?: string;
    order?: number;
}

// Team type
export interface Team {
    id: string;
    name: string;
    description?: string;
    memberIds: string[];
    members?: string[]; // Alias for memberIds for backward compatibility
    leaderId?: string;
    color?: string;
}

// Editorial Pillar type
export interface EditorialPillar {
    id: string;
    name: string;
    description?: string;
    color?: string;
    clientId?: string;
}

// Department type
export interface Department {
    id: string;
    name: string;
    description?: string;
    memberIds?: string[];
    members?: string[]; // Alias for memberIds
    color?: string;
}

// Recurring Task type
export interface RecurringTask {
    id: string;
    title: string;
    description?: string;
    priority: 'Bassa' | 'Media' | 'Alta' | 'Critica';
    clientId: string;
    projectId?: string;
    activityType?: string;
    estimatedDuration: number;
    assignedUserId?: string;
    recurrence: RecurrenceConfig;
    isActive: boolean;
    lastRun?: string;      // aggiornato dal cron dopo ogni esecuzione
    nextRunDate?: string;  // calcolato dal cron
    /** Scade dopo N giorni lavorativi dalla creazione (0 o assente = il giorno stesso). */
    dueOffsetDays?: number;
    createdAt?: string;
}

export interface TaskPrioritySettings {
    id?: string;
    Bassa: number;
    Media: number;
    Alta: number;
    Critica: number;
}

// ... (User update handled separately or below if in range)

// Recurrence Configuration
export interface RecurrenceConfig {
    type: 'Settimanale' | 'Mensile' | 'Annuale' | 'Trimestrale' | 'daily' | 'weekly' | 'monthly' | 'trimestrale'; // Or string
    time?: string;
    dayOfWeek?: number;
    weekOfMonth?: number;
    interval?: number;
    endDate?: string; // Data di fine della ricorrenza
}



// Task Template type
export interface TaskTemplate {
    id?: string;
    tempId?: number;
    title: string;
    description?: string;
    priority: 'Bassa' | 'Media' | 'Alta' | 'Critica';
    estimatedDuration: number;
    offsetDays: number;
    activityType?: string;
    assignedUserId?: string;
    dueDateConfig?: {
        type: 'PROJECT_END' | 'DAYS_BEFORE_END';
        value?: number;
    };
}

// Task Template Bundle - Set riutilizzabile di template per task
export interface TaskTemplateBundle {
    id: string;
    name: string;
    description?: string;
    category?: 'Social Media' | 'Design' | 'Development' | 'Marketing' | 'Content' | 'Altro';
    tasks: TaskTemplate[];
    createdBy: string;
    isPublic: boolean; // Disponibile a tutto il team
    clientIds?: string[]; // Se specificati, suggerito solo per questi clienti
    createdAt?: string;
    updatedAt?: string;
}

// Recurring Project type
export interface RecurringProject {
    id: string;
    name: string;
    description?: string;
    clientId: string;
    teamLeaderId?: string;
    recurrence: 'Settimanale' | 'Mensile' | 'Trimestrale' | 'Annuale' | RecurrenceConfig;
    durationDays: number;
    taskTemplates: TaskTemplate[];
    isActive: boolean;
    nextRunDate?: string;
    lastGenerated?: string;
    createdAt?: string;
    projectDetails: { // Required now
        name: string;
        description?: string;
        budget?: number;
        clientId: string;
        teamLeaderId?: string;
        priority: 'Bassa' | 'Media' | 'Alta' | 'Critica';
    };
}

export const allTaskStatuses: Task['status'][] = [
    'Da Fare',
    'In Lavorazione',
    'In Approvazione',
    'In Approvazione Cliente',
    'Approvato',
    'Annullato'
];

export const allTaskPriorities: Task['priority'][] = [
    'Bassa',
    'Media',
    'Alta',
    'Critica'
];

export const allUserRoles: User['role'][] = [
    'Amministratore',
    'Project Manager',
    'Collaboratore',
    'Cliente'
];

export const allAbsenceTypes: Absence['type'][] = [
    'Ferie',
    'Malattia',
    'Permesso',
    'Altro'
];
