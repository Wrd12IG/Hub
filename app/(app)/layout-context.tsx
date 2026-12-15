'use client';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ANTEPRIMA_EVENT, leggiAnteprima, utenteVisto } from '@/lib/anteprima-cliente';
import { onIdTokenChanged, User as AuthUser, signInWithEmailAndPassword } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { getDoc, doc, collection, query, where, orderBy, limit, onSnapshot, getDocs, setDoc, Timestamp, documentId, type Query } from 'firebase/firestore';
import type { User, Client, Project, Task, ActivityType, Absence, RolePermissions, Conversation, Notification, CalendarActivity, TaskPrioritySettings, CalendarActivityPreset, BriefService, BriefServiceCategory, ServiceContract } from '@/lib/data';
import { canSeeFinancials, withoutFinancials } from '@/lib/financial-access';
import { activeOnly } from '@/lib/client-archive';
import { getUsers, getClients, getProjects, getTasks, getActivityTypes, getAbsences, getRolePermissions, getTask, getProject, createNotification, addUser, getCalendarActivities, getTaskPrioritySettings, getCalendarActivityPresets, getBriefServices, getBriefServiceCategories, getServiceContracts, updateTask } from '@/lib/actions';
import { playSound, showBrowserNotification } from '@/lib/sounds';
import { cancellaProfili, leggiProfilo, scriviProfilo } from '@/lib/profilo-cache';
import { creaListaIncrementale } from '@/lib/snapshot-incrementale';

// Sound settings interface
export interface SoundSettings {
  enabled: boolean;
  volume: number; // 0-1
  notificationSound: boolean;
  messageSound: boolean;
  timerSound: boolean;
}

interface LayoutContextType {
  currentUser: User | null;
  /** Anteprima «come lo vede il cliente» (lib/anteprima-cliente.ts): id del cliente, o null. Solo per amministratori. */
  anteprimaCliente: string | null;
  /** L'utente vero, anche durante l'anteprima (dove `currentUser` è il cliente). */
  realUser: User | null;
  users: User[];
  usersById: Record<string, User>;
  /** Tutti i clienti, archiviati compresi: serve a ritrovare il nome in task, progetti e report passati. Per elenchi e selettori usa `activeClients`. */
  clients: Client[];
  /** Solo i clienti non archiviati (lib/client-archive.ts): per elenchi di lavoro e selettori. */
  activeClients: Client[];
  /** Vede budget, note riservate e costi dei clienti: amministratore sempre, gli altri solo con la spunta in Admin → Permessi. */
  canViewFinancials: boolean;
  clientsById: Record<string, Client>;
  allProjects: Project[];
  allTasks: Task[];
  tasksById: Record<string, Task>;
  projectsById: Record<string, Project>;
  activityTypes: ActivityType[];
  absences: Absence[];
  calendarActivities: CalendarActivity[];
  calendarActivityPresets: CalendarActivityPreset[];
  briefServices: BriefService[];
  briefServiceCategories: BriefServiceCategory[];
  serviceContracts: ServiceContract[];
  conversations: Conversation[];
  notifications: Notification[];
  permissions: RolePermissions;
  taskPrioritySettings: TaskPrioritySettings | null;
  setTaskPrioritySettings: React.Dispatch<React.SetStateAction<TaskPrioritySettings | null>>;
  isLoadingLayout: boolean;
  /** true finché tasks e projects non hanno ricevuto il primo snapshot: in quel tempo mostrare uno skeleton, non lo stato vuoto. */
  isLoadingWorkData: boolean;
  /** Le attività del calendario non sono ancora arrivate (la prima lettura dopo l'apertura). */
  isLoadingCalendarData: boolean;
  /**
   * Di base allTasks contiene i task aperti e quelli modificati negli ultimi 90 giorni (~1.800 invece di ~5.500).
   * Le pagine che servono lo storico completo (report, costi, archivio, progressi dei progetti…) chiamano questa
   * funzione (o useTaskHistory): da lì in poi, per la sessione, arrivano tutti.
   */
  requestTaskHistory: () => void;
  refetchData: <T extends 'users' | 'clients' | 'projects' | 'tasks' | 'absences' | 'activityTypes' | 'calendarActivities' | 'calendarActivityPresets' | 'briefServices' | 'briefServiceCategories' | 'serviceContracts' | 'all'>(dataType: T) => Promise<any[] | void>;
  clientDetails: Client | null;
  setClientDetails: React.Dispatch<React.SetStateAction<Client | null>>;
  handleLogin: (email: string, password?: string) => Promise<{ success: boolean; userId?: string; error?: string; }>;
  handleCreateUser: (user: Omit<User, 'id'>, password?: string) => Promise<{ success: boolean; userId?: string; error?: string; }>;
  handleLogout: () => void;
  /** Task con il cronometro in corso per l'utente: possono essere più d'uno contemporaneamente. */
  timerTasks: Task[];
  /** Avvia il cronometro su un task, senza fermare gli altri. */
  startTimer: (task: Task) => void;
  /** Ferma il cronometro di un task: il pannello salva il tempo trascorso. */
  stopTimer: (taskId: string) => void;
  isTimerRunning: (taskId: string) => boolean;
  soundSettings: SoundSettings;
  setSoundSettings: React.Dispatch<React.SetStateAction<SoundSettings>>;
}

const LayoutContext = createContext<LayoutContextType | undefined>(undefined);

/** Finestra dei task chiusi caricati di base (gli aperti arrivano sempre tutti). */
const TASK_WINDOW_DAYS = 90;
/** Attività del calendario caricate di base: quelle finite negli ultimi N giorni e tutte le future (lo storico solo dove serve). */
const CALENDAR_WINDOW_DAYS = 75;

/** Per le pagine che hanno bisogno di tutti i task, anche quelli chiusi da più di 90 giorni. */
export function useTaskHistory(enabled = true) {
  const ctx = useContext(LayoutContext);
  useEffect(() => { if (enabled) ctx?.requestTaskHistory(); }, [ctx, enabled]);
}

export const useLayoutData = () => {
  const context = useContext(LayoutContext);
  if (!context) {
    throw new Error('useLayoutData must be used within a LayoutDataProvider');
  }
  return context;
};

// Helper function to handle Firestore timestamp conversion
export const convertTimestamps = (data: any): any => {
  if (!data) return data;
  if (Array.isArray(data)) {
    return data.map(item => convertTimestamps(item));
  }
  if (typeof data === 'object' && data !== null) {
    if (data instanceof Timestamp) {
      return data.toDate().toISOString();
    }
    const convertedData: { [key: string]: any } = {};
    for (const key in data) {
      convertedData[key] = convertTimestamps(data[key]);
    }
    return convertedData;
  }
  return data;
};


export const LayoutDataProvider = ({ children }: { children: React.ReactNode }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<RolePermissions>({});
  const [isLoadingLayout, setIsLoadingLayout] = useState(true);
  // uid già caricato: i rinnovi orari del token non devono rismontare l'app
  const loadedUidRef = useRef<string | null>(null);
  // `tasks` e `projects` sono le collezioni più grosse: i listener partono alla
  // prima lettura di allTasks/allProjects/tasksById/projectsById (vedi i getter
  // nel value), non a ogni apertura dell'app.
  const [wantWorkData, setWantWorkData] = useState(false);
  const wantWorkRef = useRef(false);
  const requestWorkData = useCallback(() => {
    if (wantWorkRef.current) return;
    wantWorkRef.current = true;
    // mai setState durante il render di un altro componente
    queueMicrotask(() => setWantWorkData(true));
  }, []);
  // Storico completo dei task: solo quando una pagina lo chiede (requestTaskHistory)
  const [wantTaskHistory, setWantTaskHistory] = useState(false);
  const wantHistoryRef = useRef(false);
  const requestTaskHistory = useCallback(() => {
    if (wantHistoryRef.current) return;
    wantHistoryRef.current = true;
    queueMicrotask(() => setWantTaskHistory(true));
  }, []);
  // Le attività del calendario (~6.000) partono anche loro solo quando una pagina le legge
  const [wantCalendarData, setWantCalendarData] = useState(false);
  const wantCalendarRef = useRef(false);
  const requestCalendarData = useCallback(() => {
    if (wantCalendarRef.current) return;
    wantCalendarRef.current = true;
    queueMicrotask(() => setWantCalendarData(true));
  }, []);
  const [clientDetails, setClientDetails] = useState<Client | null>(null);
  const [timerTasks, setTimerTasks] = useState<Task[]>([]);
  const startTimer = useCallback((task: Task) => {
    setTimerTasks(cur => (cur.some(t => t.id === task.id) ? cur : [...cur, task]));
    // Far partire il timer vuol dire che ci si sta lavorando: un task «Da Fare» passa in «In Lavorazione» da solo (senza mail)
    if (task.status === 'Da Fare' && currentUser?.id) {
      updateTask(task.id, { status: 'In Lavorazione' }, currentUser.id, false, false).catch((e) => console.error('[timer] stato non aggiornato', e));
    }
  }, [currentUser?.id]);
  const stopTimer = useCallback((taskId: string) => {
    setTimerTasks(cur => cur.filter(t => t.id !== taskId));
  }, []);
  const isTimerRunning = useCallback((taskId: string) => timerTasks.some(t => t.id === taskId), [timerTasks]);

  // App-wide data state
  const [users, setUsers] = useState<User[]>([]);
  const [clientsRaw, setClients] = useState<Client[]>([]);
  // Budget e note interne non stanno più nel documento cliente (lo legge anche il Cliente): lo staff li riceve da una route Admin SDK.
  const [clientInternal, setClientInternal] = useState<Record<string, { budget?: number; notes?: string }>>({});
  const canViewFinancials = canSeeFinancials(currentUser?.role, currentUser ? permissions[currentUser.role] : undefined);
  const clients = useMemo(
    () => clientsRaw.map(c => {
      // Senza il permesso niente budget e note nemmeno dal vecchio campo nel documento (non ancora migrato).
      const base = canViewFinancials ? c : withoutFinancials(c);
      return canViewFinancials && clientInternal[c.id] ? { ...base, ...clientInternal[c.id] } : base;
    }),
    [clientsRaw, clientInternal, canViewFinancials],
  );
  // Stipendio e costo orario: area riservata, li riceve solo chi ha il permesso finanziario (route Admin SDK).
  const [userCompensation, setUserCompensation] = useState<Record<string, { salary?: number; hourlyRate?: number }>>({});
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [tasksReady, setTasksReady] = useState(false);
  const [projectsReady, setProjectsReady] = useState(false);
  const [activityTypes, setActivityTypes] = useState<ActivityType[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [calendarActivities, setCalendarActivities] = useState<CalendarActivity[]>([]);
  const [calendarReady, setCalendarReady] = useState(false);
  const [calendarActivityPresets, setCalendarActivityPresets] = useState<CalendarActivityPreset[]>([]);
  const [taskPrioritySettings, setTaskPrioritySettings] = useState<TaskPrioritySettings | null>(null);
  const [briefServices, setBriefServices] = useState<BriefService[]>([]);
  const [briefServiceCategories, setBriefServiceCategories] = useState<BriefServiceCategory[]>([]);
  const [serviceContracts, setServiceContracts] = useState<ServiceContract[]>([]);


  // Real-time data
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);

  // Sound settings with localStorage persistence
  const [soundSettings, setSoundSettings] = useState<SoundSettings>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('hub-sound-settings');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch {
          // ignore parse errors
        }
      }
    }
    return {
      enabled: true,
      volume: 0.5,
      notificationSound: true,
      messageSound: true,
      timerSound: true,
    };
  });

  // Ref to track previous notification count for detecting new ones
  const prevNotificationCountRef = useRef<number>(0);
  const isInitialLoadRef = useRef<boolean>(true);

  // Ref per sound settings (non deve causare remount dei listener Firestore)
  const soundSettingsRef = useRef(soundSettings);
  useEffect(() => {
    soundSettingsRef.current = soundSettings;
  }, [soundSettings]);


  // Le liste arrivano due volte (prima dalla cache, poi dal server) con gli stessi dati: si rilegge solo se cambia davvero
  // qualcosa (numero di elementi o ultimo aggiornamento), non a ogni nuova copia dell'array.
  const clientsFirma = useMemo(() => firmaLista(clientsRaw), [clientsRaw]);
  const usersFirma = useMemo(() => firmaLista(users), [users]);

  // Si rilegge a ogni variazione dell'elenco clienti: salvare budget/note aggiorna anche il documento cliente (updatedAt).
  useEffect(() => {
    if (!currentUser?.id || currentUser.role === 'Cliente') return;
    let cancelled = false;
    // Si aspetta che l'elenco si assesti (arriva prima dalla copia locale, poi dal server): una lettura sola, non due
    const timer = setTimeout(async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('/api/clients/private-summary', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (res.ok && !cancelled) setClientInternal(await res.json());
      } catch (e) {
        console.error('Error fetching client internal fields:', e);
      }
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [currentUser?.id, currentUser?.role, clientsFirma]);

  // Compensi delle persone: si rileggono quando cambia l'elenco utenti (salvare un costo orario aggiorna il profilo).
  useEffect(() => {
    if (!currentUser?.id || !canViewFinancials) { setUserCompensation({}); return; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('/api/users/compensation', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (res.ok && !cancelled) setUserCompensation(await res.json());
      } catch (e) {
        console.error('Error fetching user compensation:', e);
      }
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [currentUser?.id, canViewFinancials, usersFirma]);

  // Stipendio e costo orario: dall'area riservata a chi ne ha diritto; per tutti gli altri mai, nemmeno dal vecchio campo nel
  // profilo (se non ancora spostato). usersById parte da qui, così i costi calcolati nell'app usano gli stessi valori.
  const usersView = useMemo(() => users.map(u => {
    if (!canViewFinancials) return { ...u, salary: undefined, hourlyRate: undefined } as User;
    const comp = userCompensation[u.id];
    return comp ? { ...u, salary: comp.salary, hourlyRate: comp.hourlyRate } as User : u;
  }), [users, canViewFinancials, userCompensation]);
  const usersById = useMemo(() => Object.fromEntries(usersView.map(user => [user.id, user])) as Record<string, User>, [usersView]);
  const activeClients = useMemo(() => activeOnly(clients), [clients]);
  const clientsById = useMemo(() => Object.fromEntries(clients.map(client => [client.id, client])) as Record<string, Client>, [clients]);
  const tasksById = useMemo(() => Object.fromEntries(allTasks.map(task => [task.id, task])) as Record<string, Task>, [allTasks]);
  const projectsById = useMemo(() => Object.fromEntries(allProjects.map(project => [project.id, project])) as Record<string, Project>, [allProjects]);


  const LIVE_COLLECTIONS = useMemo(() => new Set<string>(['all', 'users', 'clients', 'projects', 'tasks', 'absences', 'activityTypes', 'calendarActivities', 'calendarActivityPresets', 'briefServices', 'briefServiceCategories', 'serviceContracts']), []);
  const refetchData = useCallback(async (dataType: 'users' | 'clients' | 'projects' | 'tasks' | 'absences' | 'activityTypes' | 'calendarActivities' | 'calendarActivityPresets' | 'briefServices' | 'briefServiceCategories' | 'serviceContracts' | 'all') => {
    const fetchMap = {
      users: getUsers,
      clients: getClients,
      projects: getProjects,
      tasks: getTasks,
      absences: getAbsences,
      activityTypes: getActivityTypes,
      calendarActivities: getCalendarActivities,
      calendarActivityPresets: getCalendarActivityPresets,
      briefServices: getBriefServices,
      briefServiceCategories: getBriefServiceCategories,
      serviceContracts: getServiceContracts,
    };

    const updateState = (type: keyof typeof fetchMap, data: any) => {
      switch (type) {
        case 'users': setUsers(data as User[]); break;
        case 'clients': setClients(data as Client[]); break;
        case 'projects': setAllProjects(data as Project[]); break;
        case 'tasks': setAllTasks(data as Task[]); break;
        case 'absences': setAbsences(data as Absence[]); break;
        case 'activityTypes': setActivityTypes(data as ActivityType[]); break;
        case 'calendarActivities': setCalendarActivities(data as CalendarActivity[]); break;
        case 'calendarActivityPresets': setCalendarActivityPresets(data as CalendarActivityPreset[]); break;
        case 'briefServices': setBriefServices(data as BriefService[]); break;
        case 'briefServiceCategories': setBriefServiceCategories(data as BriefServiceCategory[]); break;
        case 'serviceContracts': setServiceContracts(data as ServiceContract[]); break;
      }
    }

    // Tutte queste raccolte arrivano già in tempo reale (onSnapshot qui sopra): una scrittura compare da sola, subito
    // (anche prima della conferma del server). Riscaricarle dopo ogni salvataggio era il collo di bottiglia: «tasks»
    // scaricava tutti i task mai creati (anche quelli chiusi da anni) e sostituiva l'elenco della finestra degli ultimi
    // 90 giorni. Si riscarica solo se il listener non c'è (es. sessione appena aperta), mai per chi aspetta un salvataggio.
    if (LIVE_COLLECTIONS.has(dataType)) return;

    if (dataType === 'all') {
      const allData = await Promise.all(
        Object.entries(fetchMap).map(async ([key, fn]) => {
          try {
            const data = await fn();
            return { key, data };
          } catch (e) {
            console.error(`Failed to fetch ${key}:`, e);
            return { key, data: [] }; // Return empty array on error
          }
        })
      );
      allData.forEach(({ key, data }) => {
        updateState(key as keyof typeof fetchMap, data);
      });
      return;
    }

    const data = await fetchMap[dataType]();
    updateState(dataType, data);
    return data;
  }, [LIVE_COLLECTIONS]);

  const handleLogin = useCallback(async (email: string, password?: string): Promise<{ success: boolean; userId?: string; error?: string; }> => {
    if (!password) {
      throw new Error('La password è richiesta.');
    }

    const trimmedEmail = email.trim();

    try {
      const userCredential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const authUser = userCredential.user;
      return { success: true, userId: authUser.uid };
    } catch (error: any) {
      if (error.code === 'auth/invalid-credential') {
        return { success: false, error: 'Credenziali non valide. Controlla email e password.' };
      }
      console.error('Firebase Auth login error:', error);
      return { success: false, error: 'Errore di autenticazione. Riprova.' };
    }
  }, []);

  const handleCreateUser = useCallback(async (user: Omit<User, 'id'>, password?: string): Promise<{ success: boolean; userId?: string; error?: string }> => {
    const trimmedEmail = (user?.email || "").trim();
    if (!trimmedEmail) {
      return { success: false, error: "L'indirizzo email è obbligatorio." };
    }
    if (!password) {
      return { success: false, error: "La password è obbligatoria per creare un nuovo utente." };
    }

    // La creazione gira sul server (app/api/users). Farla qui con
    // createUserWithEmailAndPassword sostituirebbe la sessione del browser con
    // quella del nuovo utente: chi crea viene sloggato, e la scrittura del
    // profilo parte con i permessi sbagliati e viene negata dalle regole
    // Firestore, lasciando un account senza profilo che non riesce piu' a
    // entrare. E' successo davvero.
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return { success: false, error: 'Sessione scaduta. Rientra e riprova.' };

      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email: trimmedEmail, password, profile: { ...user, email: trimmedEmail } }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        return { success: false, error: data?.error || "Impossibile creare l'utente." };
      }

      await refetchData('users');
      return { success: true, userId: data.uid };
    } catch (error) {
      console.error('Creazione utente fallita:', error);
      return { success: false, error: "Impossibile creare l'utente. Riprova." };
    }
  }, [refetchData]);

  const handleLogout = () => {
    auth.signOut();
  };

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (user) {
        // Primo caricamento di questo utente (accesso, non rinnovo del token): il «sto caricando» va acceso SUBITO, prima
        // di qualunque await. Prima si accendeva dopo getIdToken(): nel frattempo la pagina di login faceva già
        // router.push('/dashboard'), il layout trovava «nessun utente e non sto caricando» e rimandava al login. Risultato:
        // toast «Login effettuato» e di nuovo la schermata di accesso.
        const isNewUser = loadedUidRef.current !== user.uid;
        // Apertura veloce: se questo browser ha già il profilo di questo utente lo si usa subito (l'Hub compare in
        // decimi di secondo, i listener partono) e intanto si rilegge tutto da Firestore. Senza copia: come prima.
        const cached = isNewUser ? leggiProfilo<User, RolePermissions, TaskPrioritySettings | null>(user.uid) : null;
        if (cached) {
          setCurrentUser(cached.profile);
          setPermissions(cached.perms ?? {});
          setTaskPrioritySettings(cached.prio ?? null);
          loadedUidRef.current = user.uid;
          setIsLoadingLayout(false);
        } else if (isNewUser) setIsLoadingLayout(true);
        const token = await user.getIdToken();
        localStorage.setItem('token', token);
        // Keep the httpOnly session cookie in sync so middleware.ts can actually
        // verify who's calling /admin* and /clients* at the edge (it previously
        // read a cookie that was never set by any part of the app).
        const sessionSync = fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
        }).catch((err) => console.error('[layout-context] Failed to sync session cookie:', err));
        // Rinnovo del token per lo stesso utente: niente loader (smonterebbe
        // tutta l'app e farebbe perdere lo stato dei form), niente riletture.
        if (!isNewUser) return;
        // Al primo accesso su questo browser il cookie deve esserci prima di entrare in /clients o /admin (middleware).
        // Con la copia del profilo l'utente è già dentro: il cookie si aggiorna in parallelo.
        if (!cached) await sessionSync;
        try {
          // Profilo, permessi e priorità in parallelo (prima erano uno dopo l'altro). Per il «Cliente» le regole negano
          // `settings`: gli errori di permessi/priorità non devono mai buttare fuori.
          const [userDoc, perms, prioritySettings] = await Promise.all([
            getDoc(doc(db, 'users', user.uid)),
            getRolePermissions().catch((e) => { console.error('Permessi di ruolo non letti:', e); return null; }),
            getTaskPrioritySettings().catch((e) => { console.error('Impostazioni priorità non lette:', e); return null; }),
          ]);

          if (userDoc.exists()) {
            const profile = { id: userDoc.id, ...userDoc.data() } as User;
            // Uno stato «Inattivo» deve togliere l'accesso anche agli account creati prima che la disattivazione bloccasse
            // l'account di accesso (Authentication): senza questo controllo restavano entrati con la loro password.
            if (profile.status === 'Inattivo') {
              console.warn(`Utente ${user.uid} disattivato: accesso negato.`);
              cancellaProfili();
              handleLogout();
              return;
            }
            const isStaff = profile.role !== 'Cliente';
            const permsValue = isStaff ? ((perms ?? cached?.perms ?? {}) as RolePermissions) : {};
            const prioValue = isStaff ? (prioritySettings ?? cached?.prio ?? null) : null;
            // Si aggiorna lo stato solo se è cambiato rispetto alla copia (niente ridisegno inutile di tutta l'app)
            if (!cached || JSON.stringify(cached.profile) !== JSON.stringify(profile)) setCurrentUser(profile);
            if (!cached || JSON.stringify(cached.perms) !== JSON.stringify(permsValue)) setPermissions(permsValue);
            if (!cached || JSON.stringify(cached.prio) !== JSON.stringify(prioValue)) setTaskPrioritySettings(prioValue);
            scriviProfilo(user.uid, profile, permsValue, prioValue);
            loadedUidRef.current = user.uid;
          } else {
            console.error(`User profile not found in Firestore for UID: ${user.uid}. Logging out.`);
            cancellaProfili();
            handleLogout();
          }

        } catch (error) {
          console.error("Error during auth state change data fetch:", error);
          // Con la copia si resta dentro (es. rete lenta): si riproverà al prossimo caricamento
          if (!cached) handleLogout();
        } finally {
          if (!cached) setIsLoadingLayout(false);
        }
      } else {
        loadedUidRef.current = null;
        localStorage.removeItem('token');
        cancellaProfili();
        fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {});
        setCurrentUser(null);
        setUsers([]);
        setClients([]);
        setAllProjects([]);
        setAllTasks([]);
        setActivityTypes([]);
        setAbsences([]);
        setCalendarActivities([]);
        setCalendarActivityPresets([]);
        setBriefServices([]);
        setBriefServiceCategories([]);
        setServiceContracts([]);
        setConversations([]);
        setNotifications([]);
        setPermissions({});
        setTaskPrioritySettings(null);
        setIsLoadingLayout(false);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;

    // `tenantField` scopes a collection to the signed-in user's own client when
    // they are a "Cliente". Previously every one of these was an unfiltered
    // onSnapshot(collection(db, name)) for ALL authenticated users, so a Cliente's
    // browser received every other client's projects/tasks/contracts (budgets,
    // internal notes included) over the wire — sanitizing fields client-side
    // afterwards (see `sanitizedUsers` below) doesn't help here, since the
    // unwanted data was already fetched. Scoping the query itself is the fix.
    const collectionsToListen: { name: string, setter: (data: any[]) => void, tenantField?: 'clientId' | 'documentId' }[] = [
      { name: 'users', setter: setUsers },
      { name: 'clients', setter: setClients, tenantField: 'documentId' },
      { name: 'absences', setter: setAbsences },
      { name: 'activityTypes', setter: setActivityTypes },
      { name: 'calendarActivityPresets', setter: setCalendarActivityPresets },
      { name: 'briefServices', setter: setBriefServices },
      { name: 'briefServiceCategories', setter: setBriefServiceCategories },
      { name: 'serviceContracts', setter: setServiceContracts, tenantField: 'clientId' },
    ];

    const isClientRole = currentUser.role === 'Cliente';
    const scopeClientId = currentUser.clientId;

    // L'utente «Cliente» legge solo `users` (nomi nei commenti) e il proprio `clients`: le altre raccolte sono dello staff
    // e le regole Firestore le negano (ogni ascolto darebbe un errore di permessi, non c'è niente da mostrare).
    const clientVisible = new Set(['users', 'clients']);
    const unsubs = collectionsToListen.filter(({ name }) => !isClientRole || clientVisible.has(name)).map(({ name, setter, tenantField }) => {
      let ref: Query = collection(db, name);
      if (isClientRole && tenantField) {
        // A Cliente user with no clientId on their profile shouldn't fall back to
        // seeing everyone's data — scope to an id that matches nothing instead.
        const value = scopeClientId || '__no_client_assigned__';
        const field = tenantField === 'documentId' ? documentId() : tenantField;
        ref = query(collection(db, name), where(field, '==', value));
      }
      const lista = creaListaIncrementale((id, data) => ({ id, ...convertTimestamps(data) }));
      return onSnapshot(ref, (snapshot) => {
        const changes = snapshot.docChanges();
        if (changes.length || snapshot.empty) setter(lista.applica(changes));
      }, (error) => console.error(`Error fetching ${name}:`, error));
    });

    const qConversations = query(
      collection(db, 'conversations'),
      where('memberIds', 'array-contains', currentUser.id)
    );
    const unsubConversations = onSnapshot(qConversations, (snapshot) => {
      const updatedConversations = snapshot.docs.map(d => ({ id: d.id, ...convertTimestamps(d.data()) }) as Conversation);
      updatedConversations.sort((a, b) => {
        const timeA = a.lastMessage?.timestamp ? new Date(a.lastMessage.timestamp).getTime() : 0;
        const timeB = b.lastMessage?.timestamp ? new Date(b.lastMessage.timestamp).getTime() : 0;
        return timeB - timeA;
      });
      setConversations(updatedConversations);
    }, (error) => console.error("Error fetching conversations:", error));

    const qNotifications = query(
      collection(db, 'users', currentUser.id, 'notifications'),
      orderBy('timestamp', 'desc'),
      limit(20)
    );
    const unsubNotifications = onSnapshot(qNotifications, (snapshot) => {
      const fetchedNotifications = snapshot.docs.map(doc => ({ id: doc.id, ...convertTimestamps(doc.data()) }) as Notification);

      // Play sound and show browser notification for new notifications (not on initial load)
      if (!isInitialLoadRef.current && soundSettingsRef.current.enabled && soundSettingsRef.current.notificationSound) {
        const newCount = fetchedNotifications.filter(n => !n.isRead).length;
        const prevUnreadCount = prevNotificationCountRef.current;

        if (newCount > prevUnreadCount) {
          // Find the newest unread notification to determine sound type
          const newestUnread = fetchedNotifications.find(n => !n.isRead);

          if (newestUnread) {
            // Determine which sound to play based on notification type
            let soundType: 'notification' | 'task_rejected' | 'task_approval' | 'task_approval_requested' = 'notification';

            if (newestUnread.type === 'task_rejected') {
              soundType = 'task_rejected';
            } else if (newestUnread.type === 'task_approval_requested') {
              soundType = 'task_approval_requested';
            } else if (newestUnread.type === 'task_approved') {
              soundType = 'task_approval';
            }

            // Play audio notification with appropriate sound
            playSound(soundType, soundSettingsRef.current.volume);

            // Show browser notification
            showBrowserNotification(newestUnread.title || 'Nuova notifica', {
              body: newestUnread.text,
              tag: `notification-${newestUnread.id}`,
            });
          }
        }
        prevNotificationCountRef.current = newCount;
      } else {
        // Initial load - just set the count without playing sound
        prevNotificationCountRef.current = fetchedNotifications.filter(n => !n.isRead).length;
        isInitialLoadRef.current = false;
      }

      setNotifications(fetchedNotifications);
    }, (error) => console.error("Error fetching notifications:", error));

    return () => {
      unsubs.forEach(unsub => unsub());
      unsubConversations();
      unsubNotifications();
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.clientId]);

  // Listener di tasks/projects, attivati solo quando qualcuno li legge.
  useEffect(() => {
    if (!currentUser?.id || !wantWorkData) return;
    const isClientRole = currentUser.role === 'Cliente';
    const value = currentUser.clientId || '__no_client_assigned__';
    const subscribe = (name: string, setter: (data: any[]) => void, setReady: (v: boolean) => void) => {
      const ref: Query = isClientRole
        ? query(collection(db, name), where('clientId', '==', value))
        : collection(db, name);
      const lista = creaListaIncrementale((id, data) => ({ id, ...convertTimestamps(data) }));
      return onSnapshot(ref, (snapshot) => {
        const changes = snapshot.docChanges();
        if (changes.length || snapshot.empty) setter(lista.applica(changes));
        setReady(true);
      }, (error) => {
        console.error(`Error fetching ${name}:`, error);
        // anche in errore si esce dallo skeleton, altrimenti la pagina resterebbe in caricamento per sempre
        setReady(true);
      });
    };
    const unsubProjects = subscribe('projects', setAllProjects, setProjectsReady);
    // Task: il cliente vede solo i suoi (pochi, tutti); lo staff con lo storico chiesto tutti; altrimenti aperti +
    // modificati negli ultimi 90 giorni, con due listener uniti per id.
    let unsubTasks: () => void;
    if (isClientRole || wantTaskHistory) {
      unsubTasks = subscribe('tasks', setAllTasks, setTasksReady);
    } else {
      const since = Timestamp.fromMillis(Date.now() - TASK_WINDOW_DAYS * 86_400_000);
      const aperti = creaListaIncrementale((id, data) => ({ id, ...convertTimestamps(data) }));
      const recenti = creaListaIncrementale((id, data) => ({ id, ...convertTimestamps(data) }));
      let listaAperti: any[] = [], listaRecenti: any[] = [], arrivati = 0;
      const unisci = () => {
        const byId = new Map<string, any>();
        for (const t of listaRecenti) byId.set(t.id, t);
        for (const t of listaAperti) byId.set(t.id, t);
        setAllTasks(Array.from(byId.values()));
      };
      const onErr = (error: unknown) => { console.error('Error fetching tasks:', error); setTasksReady(true); };
      const u1 = onSnapshot(query(collection(db, 'tasks'), where('status', 'not-in', ['Approvato', 'Annullato'])), (snap) => {
        const ch = snap.docChanges();
        if (ch.length || snap.empty) listaAperti = aperti.applica(ch);
        if (!(arrivati & 1)) arrivati |= 1;
        unisci(); if (arrivati === 3) setTasksReady(true);
      }, onErr);
      const u2 = onSnapshot(query(collection(db, 'tasks'), where('updatedAt', '>=', since)), (snap) => {
        const ch = snap.docChanges();
        if (ch.length || snap.empty) listaRecenti = recenti.applica(ch);
        if (!(arrivati & 2)) arrivati |= 2;
        unisci(); if (arrivati === 3) setTasksReady(true);
      }, onErr);
      unsubTasks = () => { u1(); u2(); };
    }
    return () => { unsubTasks(); unsubProjects(); setTasksReady(false); setProjectsReady(false); };
  }, [currentUser?.id, currentUser?.role, currentUser?.clientId, wantWorkData, wantTaskHistory]);

  // Attività del calendario: di base solo quelle finite negli ultimi CALENDAR_WINDOW_DAYS giorni e le future (~1.300 su
  // ~5.800); con lo storico chiesto (report, dashboard admin, mesi vecchi del calendario) tutte.
  useEffect(() => {
    if (!currentUser?.id || !wantCalendarData || currentUser.role === 'Cliente') return;
    const lista = creaListaIncrementale((id, data) => ({ id, ...convertTimestamps(data) }));
    const since = new Date(Date.now() - CALENDAR_WINDOW_DAYS * 86_400_000).toISOString();
    const ref: Query = wantTaskHistory ? collection(db, 'calendarActivities') : query(collection(db, 'calendarActivities'), where('endTime', '>=', since));
    const unsub = onSnapshot(ref, (snapshot) => {
      const changes = snapshot.docChanges();
      if (changes.length || snapshot.empty) setCalendarActivities(lista.applica(changes) as CalendarActivity[]);
      setCalendarReady(true);
    }, (error) => { console.error('Error fetching calendarActivities:', error); setCalendarReady(true); });
    return () => { unsub(); setCalendarReady(false); };
  }, [currentUser?.id, currentUser?.role, wantCalendarData, wantTaskHistory]);

  // Appena l'Hub è aperto, a pagina già disegnata, si comincia a leggere task e calendario: quando si apre Calendario,
  // Oggi o Lavoro i dati ci sono già invece di arrivare in quel momento (prima la griglia restava vuota per qualche secondo).
  useEffect(() => {
    if (!currentUser?.id || currentUser.role === 'Cliente') return;
    const t = window.setTimeout(() => { requestWorkData(); requestCalendarData(); }, 1500);
    return () => window.clearTimeout(t);
  }, [currentUser?.id, currentUser?.role, requestWorkData, requestCalendarData]);

  // Persist sound settings to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('hub-sound-settings', JSON.stringify(soundSettings));
    }
  }, [soundSettings]);

  // Anteprima «come lo vede il cliente»: le pagine ricevono un utente Cliente al posto dell'amministratore.
  const [anteprima, setAnteprima] = useState<string | null>(null);
  useEffect(() => {
    setAnteprima(leggiAnteprima());
    const on = (e: Event) => setAnteprima((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener(ANTEPRIMA_EVENT, on);
    return () => window.removeEventListener(ANTEPRIMA_EVENT, on);
  }, []);
  const shownUser = useMemo(() => utenteVisto(currentUser, anteprima), [currentUser, anteprima]);
  const inAnteprima = !!shownUser && shownUser !== currentUser;

  const value: LayoutContextType = useMemo(() => {
    return {
      currentUser: shownUser,
      anteprimaCliente: inAnteprima ? anteprima : null,
      realUser: currentUser,
      users: usersView,
      usersById,
      clients,
      activeClients,
      canViewFinancials: inAnteprima ? false : canViewFinancials,
      clientsById,
      get allProjects() { requestWorkData(); return allProjects; },
      get allTasks() { requestWorkData(); return allTasks; },
      get tasksById() { requestWorkData(); return tasksById; },
      get projectsById() { requestWorkData(); return projectsById; },
      activityTypes,
      absences,
      get calendarActivities() { requestCalendarData(); return calendarActivities; },
      calendarActivityPresets,
      briefServices,
      briefServiceCategories,
      serviceContracts,
      handleLogin,
      handleCreateUser,
      handleLogout,
      refetchData,
      conversations,
      notifications,
      permissions,
      taskPrioritySettings,
      setTaskPrioritySettings,
      isLoadingLayout,
      get isLoadingWorkData() { requestWorkData(); return !(tasksReady && projectsReady); },
      get isLoadingCalendarData() { requestCalendarData(); return !calendarReady; },
      requestTaskHistory,
      clientDetails,
      setClientDetails,
      timerTasks,
      startTimer,
      stopTimer,
      isTimerRunning,
      soundSettings,
      setSoundSettings,
    };
  }, [
    currentUser,
    shownUser,
    inAnteprima,
    anteprima,
    users,
    usersView,
    usersById,
    clients,
    activeClients,
    canViewFinancials,
    clientsById,
    allProjects,
    allTasks,
    tasksById,
    projectsById,
    activityTypes,
    absences,
    calendarActivities,
    calendarActivityPresets,
    briefServices,
    briefServiceCategories,
    serviceContracts,
    handleLogin,
    handleCreateUser,
    handleLogout,
    refetchData,
    requestWorkData,
    requestCalendarData,
    requestTaskHistory,
    conversations,
    notifications,
    permissions,
    taskPrioritySettings,
    isLoadingLayout,
    tasksReady,
    calendarReady,
    projectsReady,
    clientDetails,
    timerTasks,
    startTimer,
    stopTimer,
    isTimerRunning,
    soundSettings,
  ]);

  return (
    <LayoutContext.Provider value={value}>
      {children}
    </LayoutContext.Provider>
  );
};

/** Impronta di una lista: quanti elementi e il loro aggiornamento più recente. Cambia solo se i dati cambiano. */
function firmaLista(list: Array<{ id?: string; updatedAt?: unknown }>): string {
  let max = '';
  for (const x of list) {
    const u: any = x?.updatedAt;
    const v = u == null ? '' : typeof u === 'object' ? String(u.seconds ?? u._seconds ?? (typeof u.toMillis === 'function' ? u.toMillis() : '')) : String(u);
    if (v > max) max = v;
  }
  return `${list.length}|${max}`;
}
