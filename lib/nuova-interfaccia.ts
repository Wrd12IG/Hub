/**
 * lib/nuova-interfaccia.ts
 *
 * La nuova interfaccia dello staff (sidebar scura a sei aree, tema «carta», Cruscotto come home) convive con quella
 * classica dietro un interruttore per persona, finché non la sostituisce. Qui le regole pure: dove si accende e cosa c'è
 * nella sidebar. Il componente è components/staff-shell.tsx.
 */

/** Chiave in localStorage: '1' = nuova interfaccia su tutte le pagine staff. Assente = classica (tranne il Cruscotto). */
import { vistaPerPagina } from './scheda-sezioni';

export const NUOVA_INTERFACCIA_KEY = 'hub:nuova-interfaccia';

/**
 * L'interruttore «Nuova interfaccia ovunque» non c'è più (dicembre 2026): tutto lo staff nel pilota vede sempre la nuova
 * interfaccia, qualunque cosa sia rimasta salvata nel browser. Chi deve restare sulla classica ha `nuovaInterfaccia: false`.
 */
export function switchOnFromStorage(): boolean {
    return true;
}

/**
 * Le pagine classiche che hanno una gemella nuova: chi è nel pilota ci viene portato (link vecchi, segnalibri).
 * «vista=classica» nell'indirizzo le lascia aperte.
 */
export function paginaNuovaPer(pathname: string, search = ''): string | null {
    // Elenco e scheda classici del cliente (dock, link vecchi, segnalibri): sempre la nuova scheda,
    // la classica non c'è più (dicembre 2026). Le sottopagine
    // (/clients/<id>/editorial-plan, /meta-ads…) restano dove sono; l'anteprima «Vedi come il cliente» non passa di qui.
    if (pathname === '/clients' || pathname === '/clients/') return '/clienti';
    const scheda = /^\/clients\/([^/]+)\/?$/.exec(pathname);
    if (scheda) return `/clienti/${scheda[1]}`;
    // Il PED classico di un cliente (link da pubblicazioni, storie, segnalibri): il piano editoriale nuovo filtrato su di lui
    const ped = /^\/clients\/([^/]+)\/editorial-plan\/?$/.exec(pathname);
    if (ped) return `/contenuti?vista=mese&cliente=${encodeURIComponent(ped[1])}`;
    const q = new URLSearchParams(search);
    if (q.get('vista') === 'classica') return null;
    // Le pagine di dettaglio del cliente che hanno una sotto-scheda nella scheda nuova (Meta Ads, Google Ads, Instagram…):
    // da un link vecchio o dal menu si apre la sotto-scheda, non la pagina da sola con la grafica vecchia
    const sotto = /^\/clients\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
    if (sotto) {
        const dove = vistaPerPagina(sotto[2]);
        if (dove) return `/clienti/${sotto[1]}?sezione=${dove.sezione}&vista=${dove.vista}`;
    }
    if (pathname === '/dashboard') return '/oggi';
    // L'elenco e il Gantt classici non ci sono più nel menu: chi ci arriva (link vecchi, segnalibri) va alla Lavagna
    if (pathname === '/tasks') {
        const taskId = q.get('taskId');
        return taskId ? `/lavoro?taskId=${encodeURIComponent(taskId)}` : '/lavoro';
    }
    if (pathname === '/editorial-plan') {
        const client = q.get('client') || q.get('clientId');
        return client ? `/contenuti?cliente=${encodeURIComponent(client)}` : '/contenuti';
    }
    return null;
}

/** Le pagine che hanno SOLO la nuova interfaccia, a prescindere dall'interruttore: sono nate dentro di lei. */
const ALWAYS_NEW = ['/cruscotto', '/oggi', '/clienti', '/lavoro', '/contenuti', '/formati', '/calendar', '/calendario', '/calendari', '/projects', '/absences', '/briefs'];

/** Le pagine che restano sempre classiche: l'area del cliente non è dello staff. */
const NEVER_NEW_PREFIX = ['/clients/'];

/**
 * Le pagine di un cliente che sono solo dello staff (il cliente non le apre dal portale): queste si aprono nella nuova
 * interfaccia, come le pagine da cui ci si arriva (KPI concessionari, Siti).
 */
const STAFF_CLIENT_PAGES = /^\/clients\/[^/]+\/(dealer-kpi|site-monitor|search-console|ga4)\/?$/;

/**
 * Chi vede la nuova interfaccia: da dicembre 2026 tutto lo staff (prima solo Giada e Roberto in prova).
 * Per escludere qualcuno e lasciarlo sulla classica basta `nuovaInterfaccia: false` sul suo documento utente.
 */
export function inPilota(user: { email?: string | null; nuovaInterfaccia?: boolean } | null | undefined): boolean {
    if (!user) return false;
    return user.nuovaInterfaccia !== false;
}

/** Le pagine che esistono solo nella nuova interfaccia e la loro gemella classica, per chi non è nel pilota. */
const CLASSIC_TWIN: Record<string, string> = {
    '/cruscotto': '/dashboard',
    '/oggi': '/dashboard',
    '/clienti': '/clients',
    '/lavoro': '/tasks',
    '/contenuti': '/editorial-plan',
    '/calendario': '/calendar',
    '/calendari': '/calendar',
};

/** È una pagina nata nella nuova interfaccia (da nascondere nei menu a chi non è nel pilota)? */
export function paginaSoloNuova(pathname: string): boolean {
    return Object.keys(CLASSIC_TWIN).some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Dove mandare chi non è nel pilota e capita su una pagina solo-nuova; null se la pagina va bene così. */
export function paginaClassicaPer(pathname: string, search = ''): string | null {
    if (pathname.startsWith('/clienti/')) return `/clients/${pathname.slice('/clienti/'.length)}`;
    if (pathname === '/lavoro') {
        const taskId = new URLSearchParams(search).get('taskId');
        return taskId ? `/tasks?taskId=${encodeURIComponent(taskId)}` : '/tasks';
    }
    const twin = CLASSIC_TWIN[pathname];
    return twin ?? null;
}

/**
 * La nuova interfaccia va mostrata su questa pagina?
 * - un utente «Cliente» non la vede mai, e nemmeno chi non è nel pilota (inPilota);
 * - /cruscotto la ha sempre;
 * - le altre pagine staff la hanno se l'interruttore è acceso, tranne le schede dei clienti (che il cliente stesso vede
 *   con l'accesso al portale e che vanno rifatte a parte).
 */
export function usaNuovaInterfaccia(pathname: string, opts: { switchOn: boolean; isClientUser: boolean; inPilota?: boolean }): boolean {
    if (opts.isClientUser) return false;
    if (opts.inPilota === false) return false;
    if (ALWAYS_NEW.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
    if (STAFF_CLIENT_PAGES.test(pathname)) return true;
    if (!opts.switchOn) return false;
    return !NEVER_NEW_PREFIX.some((p) => pathname.startsWith(p));
}

/**
 * Un link vecchio a un task (/tasks?taskId=…, da notifiche, mail, ⌘K) con la nuova interfaccia accesa va aperto nella
 * Lavagna: ritorna l'indirizzo nuovo, oppure null se si resta nell'elenco classico (interruttore spento, utente cliente,
 * o «vista=classica» chiesto apposta).
 */
export function taskLinkRedirect(search: URLSearchParams, opts: { switchOn: boolean; isClientUser: boolean }): string | null {
    const taskId = search.get('taskId');
    if (!taskId || !opts.switchOn || opts.isClientUser || search.get('vista') === 'classica') return null;
    return `/lavoro?taskId=${encodeURIComponent(taskId)}`;
}

/**
 * Il vecchio /calendar (link da notifiche, dock, ⌘K, pagine classiche) con la nuova interfaccia accesa va al nuovo
 * /calendario, portandosi dietro ?action=new-activity, ?calendar= e la data. «vista=classica» lo lascia dov'è.
 */
export function calendarLinkRedirect(search: URLSearchParams, opts: { switchOn: boolean; isClientUser: boolean }): string | null {
    if (!opts.switchOn || opts.isClientUser || search.get('vista') === 'classica') return null;
    const q = new URLSearchParams();
    const action = search.get('action'); const cal = search.get('calendar'); const date = search.get('date');
    if (action === 'new-activity') q.set('action', 'new-activity');
    if (cal) q.set('calendar', cal);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) q.set('day', date);
    const qs = q.toString();
    return `/calendario${qs ? `?${qs}` : ''}`;
}

export interface Area {
    id: 'cruscotto' | 'oggi' | 'clienti' | 'ricerca' | 'lavoro' | 'contenuti' | 'formati' | 'report' | 'siti' | 'admin';
    label: string;
    href: string;
    /** Altri indirizzi che appartengono all'area (per evidenziarla). */
    also: string[];
    /** Colore dell'icona: ambra = registro/agenzia, blu = Meta/contenuti, viola = report/sito, grigio = neutro. */
    tone: 'amber' | 'blue' | 'violet' | 'neutral';
    /** Solo per chi ha questa chiave tra i permessi (gli amministratori vedono tutto). */
    permission?: string;
    /** Sezione solo per alcune persone (lib/siti.ts): non esce da visibleAreas, la aggiunge la shell a chi può vederla. */
    personal?: boolean;
    /** Solo per gli amministratori, qualunque permesso abbia il ruolo. */
    adminOnly?: boolean;
}

/** Le sei aree della nuova sidebar, più il Cruscotto in testa: ogni pagina dell'Hub di oggi ha una casa in una di queste. */
export const AREAS: Area[] = [
    { id: 'cruscotto', label: 'Cruscotto', href: '/cruscotto', also: [], tone: 'amber' }, // per tutto lo staff
    { id: 'oggi', label: 'Oggi', href: '/oggi', also: ['/dashboard', '/focus'], tone: 'amber' }, // per tutto lo staff
    { id: 'clienti', label: 'Clienti', href: '/clienti', also: ['/clients', '/briefs'], tone: 'neutral', permission: '/clienti' },
    { id: 'ricerca', label: 'Ricerca clienti', href: '/outreach', also: [], tone: 'violet', permission: '/outreach', adminOnly: true }, // prospezione con Sellbird: solo amministratori
    { id: 'lavoro', label: 'Lavoro', href: '/lavoro', also: ['/tasks', '/projects', '/calendar', '/calendario', '/calendari', '/absences', '/admin/recurring-tasks', '/admin/recurring-projects'], tone: 'amber', permission: '/lavoro' },
    { id: 'contenuti', label: 'Contenuti', href: '/contenuti', also: ['/editorial-plan', '/import-editorial', '/social-strategies', '/documents', '/assets'], tone: 'blue', permission: '/editorial-plan' },
    { id: 'formati', label: 'Formati', href: '/formati', also: [], tone: 'blue' }, // per tutto lo staff: misure social e dei siti clienti
    { id: 'report', label: 'Report', href: '/reports', also: ['/site-monitor', '/analytics', '/andamento-clienti', '/kpi-profili', '/kpi-concessionari', '/admin/report-mensile'], tone: 'violet', permission: '/reports' }, // tutte le pagine della barra dei Report (lib/report-nav.ts)
    { id: 'siti', label: 'Siti', href: '/siti', also: ['/site-monitor'], tone: 'violet', personal: true },
    { id: 'admin', label: 'Admin', href: '/admin', also: ['/admin/'], tone: 'neutral', permission: '/admin' },
];

/** L'area in cui si trova la pagina, per evidenziarla nella sidebar: vince l'indirizzo più specifico (/admin/report-mensile è Report, /admin/utenti è Admin). */
export function areaOf(pathname: string, areas: Area[] = AREAS.filter((a) => !a.personal)): Area['id'] | null {
    let best: { id: Area['id']; len: number } | null = null;
    for (const a of areas) {
        for (const p of [a.href, ...a.also]) {
            const base = p.endsWith('/') ? p.slice(0, -1) : p;
            if (pathname === base || pathname.startsWith(`${base}/`)) {
                // A parità vince la sezione personale (Siti su /site-monitor, che è anche nei Report)
                if (!best || base.length > best.len || (base.length === best.len && a.personal)) best = { id: a.id, len: base.length };
            }
        }
    }
    return best?.id ?? null;
}

/** Le aree visibili a chi ha questi permessi (un amministratore le vede tutte). */
export function visibleAreas(opts: { isAdmin: boolean; permissions: string[] }): Area[] {
    if (opts.isAdmin) return AREAS.filter((a) => !a.personal);
    return AREAS.filter((a) => !a.personal && !a.adminOnly).filter((a) => !a.permission || opts.permissions.includes(a.permission) || a.also.some((p) => opts.permissions.includes(p)));
}
