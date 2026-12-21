// Firebase actions for CRUD operations
import { isValidReaction, toggleReaction } from './chat-reactions';
import { activityPeople } from './activity-people';
import { db, auth } from './firebase';
import { routeOnApproval, pedContentFromTask, briefStatusFromTasks } from './brief-flow';
import { htmlToPlain } from './html-plain';
import {
    collection,
    doc,
    getDocs,
    getDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    Timestamp,
    setDoc,
    query,
    where,
    limit,
    deleteField,
    runTransaction,
    writeBatch, getDocFromCache } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type {
    User, Client, Project, Task, ActivityType, Absence,
    RolePermissions, CalendarActivity, TaskPrioritySettings,
    CalendarActivityPreset, BriefService, BriefServiceCategory,
    ServiceContract, Notification, EditorialContent, EditorialFormat,
    EditorialColumn, EditorialStatus, RecurringTask, RecurringProject,
    Message, Attachment, Department, Team, EditorialPillar, Brief,
    CompanyCosts,
    SharedCalendar
} from './data';
import { duplicateFields, taskPeople } from './task-people';
import {
    notifyTaskAssigned,
    notifyTaskComment,
    notifyTaskApprovalRequested,
    notifyTaskClientApprovalRequested,
    notifyTaskApproved,
    notifyTaskRejected,
    notifyAbsenceRequest,
    notifyAbsenceApproved,
    notifyAbsenceRejected,
    notifyChatMessage,
    notifyBriefAssigned,
    notifyBriefApproved,
    notifyBriefDelivered,
    notifyCalendarEvent,
    notifyEditorialDueSoon,
    notifyEditorialPublishToday
} from './notifications';

// Helper to convert Firestore timestamps
export const convertTimestamps = (data: any): any => {
    if (!data) return data;
    if (data instanceof Timestamp) {
        return data.toDate().toISOString();
    }
    if (Array.isArray(data)) {
        return data.map(item => convertTimestamps(item));
    }
    if (typeof data === 'object' && data !== null) {
        const converted: any = {};
        for (const key in data) {
            converted[key] = convertTimestamps(data[key]);
        }
        return converted;
    }
    return data;
};

async function fetchCollection<T>(collectionName: string): Promise<T[]> {
    const snapshot = await getDocs(collection(db, collectionName));
    return snapshot.docs.map(doc => ({
        id: doc.id,
        ...convertTimestamps(doc.data())
    })) as T[];
}

// Helper to remove undefined values (Firestores doesn't like them)
export const cleanData = (data: any): any => {
    if (data === null || data === undefined) return data;
    if (Array.isArray(data)) return data.map(item => cleanData(item));
    if (typeof data === 'object' && data.constructor === Object) {
        const cleaned: any = {};
        Object.keys(data).forEach(key => {
            if (data[key] !== undefined) {
                cleaned[key] = cleanData(data[key]);
            }
        });
        return cleaned;
    }
    return data;
};

// Users
export async function getUsers(): Promise<User[]> {
    return fetchCollection<User>('users');
}

export async function getUser(userId: string): Promise<User | null> {
    const docRef = doc(db, 'users', userId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...convertTimestamps(docSnap.data()) } as User;
    }
    return null;
}

export async function addUser(userId: string, userData: Omit<User, 'id'>): Promise<void> {
    await setDoc(doc(db, 'users', userId), {
        ...cleanData(userData),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
}

// Stipendio e costo orario non stanno nel profilo (lo legge ogni utente collegato): vedi lib/user-compensation.ts.
const USER_COMPENSATION_KEYS = ['salary', 'hourlyRate'] as const;

export async function updateUser(userId: string, data: Partial<User>): Promise<void> {
    const rest: Record<string, any> = { ...data };
    const compensation: Record<string, any> = {};
    for (const k of USER_COMPENSATION_KEYS) if (k in rest) { compensation[k] = rest[k]; delete rest[k]; }
    if (Object.keys(rest).length > 0) {
        await updateDoc(doc(db, 'users', userId), {
            ...cleanData(rest),
            updatedAt: Timestamp.now(),
        });
    }
    if (Object.keys(compensation).length > 0) {
        const res = await authedFetch('/api/users/compensation', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, ...compensation }),
        });
        if (!res.ok) throw new Error(`Salvataggio di stipendio e costo orario non riuscito (${res.status})`);
    }
}

// Clients
export async function getClients(): Promise<Client[]> {
    return fetchCollection<Client>('clients');
}

// budget e note interne non stanno nel documento cliente (leggibile dal Cliente): vedi lib/client-private.ts.
const CLIENT_INTERNAL_KEYS = ['budget', 'notes'] as const;
function splitClientInternal<T extends Record<string, any>>(data: T) {
    const rest: Record<string, any> = { ...data };
    const internal: Record<string, any> = {};
    for (const k of CLIENT_INTERNAL_KEYS) if (k in rest) { internal[k] = rest[k]; delete rest[k]; }
    return { rest, internal };
}

async function authedFetch(url: string, init: RequestInit): Promise<Response> {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    const headers = new Headers(init.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers });
}

async function saveClientInternal(clientId: string, internal: Record<string, any>): Promise<void> {
    if (Object.keys(internal).length === 0) return;
    const res = await authedFetch(`/api/clients/${clientId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(internal),
    });
    if (!res.ok) throw new Error(`Salvataggio dati interni del cliente non riuscito (${res.status})`);
}

export async function addClient(data: Omit<Client, 'id'>): Promise<string> {
    const { rest, internal } = splitClientInternal(data);
    const docRef = await addDoc(collection(db, 'clients'), {
        ...cleanData(rest),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
    await saveClientInternal(docRef.id, internal);
    return docRef.id;
}

export async function updateClient(clientId: string, data: Partial<Client>): Promise<void> {
    const { rest, internal } = splitClientInternal(data);
    await updateDoc(doc(db, 'clients', clientId), {
        ...cleanData(rest),
        updatedAt: Timestamp.now(),
    });
    await saveClientInternal(clientId, internal);
}

// Projects
export async function getProjects(): Promise<Project[]> {
    return fetchCollection<Project>('projects');
}

export async function getProject(projectId: string): Promise<Project | null> {
    const docRef = doc(db, 'projects', projectId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...convertTimestamps(docSnap.data()) } as Project;
    }
    return null;
}

export async function addProject(data: Omit<Project, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'projects'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateProject(projectId: string, data: Partial<Project>): Promise<void> {
    await updateDoc(doc(db, 'projects', projectId), {
        ...cleanData(data),
        updatedAt: Timestamp.now(),
    });
}

// Client Public Link Actions: il token sta in clients/{id}/private (solo staff), si gestisce dalla route Admin SDK.
export async function generateClientPublicLink(clientId: string) {
    const res = await authedFetch(`/api/clients/${clientId}/public-link`, { method: 'POST' });
    if (!res.ok) throw new Error(`Generazione del link pubblico non riuscita (${res.status})`);
    return (await res.json()).token as string;
}

export async function revokeClientPublicLink(clientId: string) {
    const res = await authedFetch(`/api/clients/${clientId}/public-link`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Revoca del link pubblico non riuscita (${res.status})`);
}

export async function deleteProject(projectId: string): Promise<void> {
    await deleteDoc(doc(db, 'projects', projectId));
}

// Tasks
export async function getTasks(): Promise<Task[]> {
    return fetchCollection<Task>('tasks');
}

export async function getTask(taskId: string): Promise<Task | null> {
    const docRef = doc(db, 'tasks', taskId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...convertTimestamps(docSnap.data()) } as Task;
    }
    return null;
}

export async function addTask(data: Omit<Task, 'id'>, createdBy: string): Promise<{ taskId: string }> {
    const cleanedData = cleanData(data);
    const docRef = await addDoc(collection(db, 'tasks'), {
        ...cleanedData,
        createdBy,
        status: 'Da Fare',
        timeSpent: 0,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });

    // Avvisa chi ci lavora (principale e altre persone), tranne chi lo ha creato
    const people = taskPeople(data).filter((uid) => uid !== createdBy);
    if (people.length > 0) {
        try {
            const creatorUser = await getUser(createdBy);
            const task = { ...data, id: docRef.id } as Task;
            for (const uid of people) await notifyTaskAssigned(task, uid, creatorUser?.name || 'Un collega');
        } catch (error) {
            console.error('Error sending task assignment notification:', error);
        }
    }

    return { taskId: docRef.id };
}

/** Una copia del task: stesso lavoro da fare (titolo «Copia di …», descrizione, tipo, stima, cliente, persone), nessuna storia. */
export async function duplicateTask(task: Task, userId: string): Promise<{ taskId: string }> {
    return addTask(duplicateFields(task), userId);
}

export async function updateTask(
    taskId: string,
    data: Partial<Task>,
    userId: string,
    canApprove: boolean = false,
    sendEmail: boolean = false
): Promise<void> {
    // Il task com'è ora, per il confronto: prima la copia locale (la tiene aggiornata il listener dei task, e il salvataggio
    // passa comunque dal server), così chi trascina una card non aspetta un'andata e ritorno col server prima di scrivere
    const ref = doc(db, 'tasks', taskId);
    const snap = await getDocFromCache(ref).catch(() => getDoc(ref));
    const currentTask = snap.exists() ? ({ id: snap.id, ...convertTimestamps(snap.data()) } as Task) : null;

    // Niente più obbligo di allegato per mandare in approvazione (deciso con Giada, 4 dic 2026): un task può essere
    // una verifica senza bozza. Il link, se c'è, lo aggiunge il modulo; `skipAttachmentOnApproval` resta per compatibilità.

    // Task nato da un brief (lib/brief-flow.ts): approvato internamente, se non è un post non si chiude ma va al cliente
    const briefRoute = currentTask ? routeOnApproval(currentTask, data.status) : null;
    if (briefRoute === 'cliente') data = { ...data, status: 'In Approvazione Cliente', rejectionReason: '' };

    const updateData: any = cleanData({
        ...data,
        updatedAt: Timestamp.now(),
    });

    if ((data.status === 'Approvato' || briefRoute === 'cliente') && canApprove) {
        const approvals = currentTask?.approvals || [];
        approvals.push({
            userId,
            timestamp: new Date().toISOString(),
        });
        updateData.approvals = approvals;
    }

    // Da quando il task è in questo stato (es. da quanto aspetta il cliente)
    if (data.status && currentTask && data.status !== currentTask.status) {
        updateData.statusChangedAt = new Date().toISOString();
    }

    // Salva la data di annullamento quando il task viene annullato
    if (data.status === 'Annullato' && currentTask?.status !== 'Annullato') {
        updateData.cancelledAt = new Date().toISOString();
    }

    await updateDoc(doc(db, 'tasks', taskId), updateData);

    const updatedTask = { ...currentTask, ...data, id: taskId } as Task;

    // Notifiche e mail in sottofondo: chi ha premuto il pulsante non deve aspettare la lettura degli utenti e l'invio
    // delle mail per vedere il task cambiare colonna (lo stato è già scritto; i listener aggiornano la pagina).
    void notifyAfterTaskUpdate(updatedTask, currentTask, data, userId);

    // Task del Monitor sito: i problemi collegati seguono lo stato (approvato → risolti, riaperto → di nuovo aperti). In sottofondo.
    if (data.status && data.status !== currentTask?.status && isSiteMonitorTask(currentTask)) {
        void syncSiteMonitorTask(taskId, currentTask?.clientId);
    }

    // Il flusso del brief: post → PED, non post → consegna al cliente, e lo stato del brief segue i task. In sottofondo.
    if (updatedTask.briefId && data.status && data.status !== currentTask?.status) {
        void syncBriefFlow(updatedTask, briefRoute);
    }

    // Auto-complete project if all tasks are done
    if (data.status === 'Approvato') {
        if (updatedTask?.projectId) {
            await checkAndCompleteProject(updatedTask.projectId);
        }
    }
}

/**
 * Dopo un cambio di stato di un task nato da un brief (lib/brief-flow.ts):
 *  - post approvato internamente → contenuto del PED del cliente (una volta sola: editorialContentId);
 *  - non post approvato internamente (ora «In Approvazione Cliente») → consegna: mail e area cliente (API, lato server);
 *  - lo stato del brief segue i suoi task (Consegnato quando sono tutti approvati), senza avvisi al cliente.
 * Mai awaitata da chi scrive; un errore qui non deve rompere il cambio di stato già scritto.
 */
async function syncBriefFlow(task: Task, route: 'ped' | 'cliente' | null): Promise<void> {
    try {
        if (route === 'ped' && !task.editorialContentId) {
            const contentId = await addEditorialContent(pedContentFromTask(task, htmlToPlain(task.description)) as Omit<EditorialContent, 'id'>);
            await updateDoc(doc(db, 'tasks', task.id), { editorialContentId: contentId });
        }
        if (route === 'cliente') {
            const token = await auth.currentUser?.getIdToken();
            if (token) await fetch(`/api/tasks/${task.id}/consegna`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
        }
        const briefRef = doc(db, 'briefs', task.briefId!);
        const [briefSnap, tasksSnap] = await Promise.all([getDoc(briefRef), getDocs(query(collection(db, 'tasks'), where('briefId', '==', task.briefId)))]);
        if (!briefSnap.exists()) return;
        const current = briefSnap.get('status') as Brief['status'];
        const next = briefStatusFromTasks(current, tasksSnap.docs.map((d) => ({ status: (d.id === task.id ? task.status : d.get('status')) as Task['status'] })));
        if (next !== current) {
            await updateDoc(briefRef, cleanData({ status: next, updatedAt: Timestamp.now(), ...(next === 'Consegnato' && !briefSnap.get('deliveredAt') ? { deliveredAt: new Date().toISOString() } : {}) }));
        }
    } catch (error) {
        console.error('[brief-flow] sync dopo il cambio del task', error);
    }
}

/** Le notifiche che seguono un cambio di task (approvato, rifiutato, assegnato, mandato in approvazione). Mai awaitata da chi scrive. */
async function notifyAfterTaskUpdate(updatedTask: Task, currentTask: Task | null | undefined, data: Partial<Task>, userId: string): Promise<void> {
    try {
        const actionUser = await getUser(userId);
        const actionUserName = actionUser?.name || 'Un collega';

        if (data.status === 'Approvato' && currentTask?.status !== 'Approvato') {
            await notifyTaskApproved(updatedTask, actionUserName);
        }
        if (data.status === 'Da Fare' && currentTask?.status === 'In Approvazione') {
            await notifyTaskRejected(updatedTask, actionUserName, data.rejectionReason);
        }
        if (data.assignedUserId && data.assignedUserId !== currentTask?.assignedUserId && data.assignedUserId !== userId) {
            await notifyTaskAssigned(updatedTask, data.assignedUserId, actionUserName);
        }
        if (data.status === 'In Approvazione' && currentTask?.status !== 'In Approvazione') {
            const users = await getUsers();
            const approverIds: string[] = [];
            users.filter(u => u.role === 'Amministratore' && u.id !== userId).forEach(u => approverIds.push(u.id));
            const taskCreatorId = updatedTask.createdBy;
            if (taskCreatorId && taskCreatorId !== userId) {
                const creator = users.find(u => u.id === taskCreatorId);
                if (creator && creator.role === 'Project Manager' && !approverIds.includes(taskCreatorId)) approverIds.push(taskCreatorId);
            }
            if (approverIds.length > 0) await notifyTaskApprovalRequested(updatedTask, approverIds, actionUserName);
        }
        if (data.status === 'In Approvazione Cliente' && currentTask?.status !== 'In Approvazione Cliente') {
            const users = await getUsers();
            const clientIds = updatedTask.clientId ? users.filter(u => u.role === 'Cliente' && u.clientId === updatedTask.clientId).map(u => u.id) : [];
            if (clientIds.length > 0) await notifyTaskClientApprovalRequested(updatedTask, clientIds, actionUserName);
        }
    } catch (error) {
        console.error('Error sending task notifications:', error);
    }
}

// Start timer on a task
export async function startTaskTimer(taskId: string, userId: string): Promise<void> {
    await updateDoc(doc(db, 'tasks', taskId), {
        timerStartedAt: new Date().toISOString(),
        timerUserId: userId,
        updatedAt: Timestamp.now()
    });
}

// Stop timer on a task and save elapsed time
export async function stopTaskTimer(taskId: string, additionalTimeSpent: number): Promise<void> {
    const taskDoc = await getDoc(doc(db, 'tasks', taskId));
    const currentTimeSpent = taskDoc.data()?.timeSpent || 0;

    await updateDoc(doc(db, 'tasks', taskId), {
        timeSpent: currentTimeSpent + additionalTimeSpent,
        timerStartedAt: deleteField(),
        timerUserId: deleteField(),
        updatedAt: Timestamp.now()
    });
}

// Check if all tasks of a project are completed and update project status
export async function checkAndCompleteProject(projectId: string): Promise<boolean> {
    const allTasks = await getTasks();
    const projectTasks = allTasks.filter(t => t.projectId === projectId);

    // No tasks = don't auto-complete
    if (projectTasks.length === 0) return false;

    // Check if all non-cancelled tasks are approved
    const activeTasks = projectTasks.filter(t => t.status !== 'Annullato');
    if (activeTasks.length === 0) return false;

    const allCompleted = activeTasks.every(t => t.status === 'Approvato');

    if (allCompleted) {
        const project = await getProject(projectId);
        // Only update if not already completed
        if (project && project.status !== 'Completato') {
            await updateProject(projectId, { status: 'Completato' });
            return true;
        }
    }

    return false;
}

// Batch function to complete all projects that should be completed
export async function autoCompleteAllProjects(): Promise<{ updated: string[], count: number }> {
    const allProjects = await getProjects();
    const allTasks = await getTasks();
    const updated: string[] = [];

    for (const project of allProjects) {
        // Skip already completed or cancelled projects
        if (project.status === 'Completato' || project.status === 'Annullato') continue;

        const projectTasks = allTasks.filter(t => t.projectId === project.id);

        // Skip projects with no tasks
        if (projectTasks.length === 0) continue;

        // Check if all non-cancelled tasks are approved
        const activeTasks = projectTasks.filter(t => t.status !== 'Annullato');
        if (activeTasks.length === 0) continue;

        const allCompleted = activeTasks.every(t => t.status === 'Approvato');

        if (allCompleted) {
            await updateProject(project.id, { status: 'Completato' });
            updated.push(project.name);
        }
    }

    return { updated, count: updated.length };
}

export async function deleteTask(taskId: string, userId: string): Promise<void> {
    const ref = doc(db, 'tasks', taskId);
    const before = await getDocFromCache(ref).catch(() => getDoc(ref)).catch(() => null);
    const task = before?.exists() ? (before.data() as Partial<Task>) : null;
    await deleteDoc(ref);
    // Task del Monitor sito eliminato: i suoi problemi tornano «da gestire»
    if (isSiteMonitorTask(task)) void syncSiteMonitorTask(taskId, task?.clientId);
}

/** Un task creato dal Monitor sito (lib/site-monitor/tasks.ts). */
function isSiteMonitorTask(t: Partial<Task> | null | undefined): boolean {
    return !!t && ((t as any).createdBy === 'site-monitor' || !!(t as any).siteMonitorKey);
}

async function syncSiteMonitorTask(taskId: string, clientId?: string): Promise<void> {
    try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        await fetch('/api/site-monitor/sync-task', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId, clientId }) });
    } catch (e) {
        console.warn('[site-monitor] allineamento problemi non riuscito', e);
    }
}

// Activity Types
export async function getActivityTypes(): Promise<ActivityType[]> {
    return fetchCollection<ActivityType>('activityTypes');
}

export async function addActivityType(data: Omit<ActivityType, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'activityTypes'), data);
    return docRef.id;
}

export async function updateActivityType(id: string, data: Partial<ActivityType>): Promise<void> {
    await updateDoc(doc(db, 'activityTypes', id), data);
}

export async function deleteActivityType(id: string): Promise<void> {
    await deleteDoc(doc(db, 'activityTypes', id));
}

// Absences
export async function getAbsences(): Promise<Absence[]> {
    return fetchCollection<Absence>('absences');
}

export async function addAbsence(data: Omit<Absence, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'absences'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
    });

    // Notify managers about the absence request
    try {
        const users = await getUsers();
        const requestUser = users.find(u => u.id === data.userId);
        const managerIds = users
            .filter(u => u.role === 'Amministratore' || u.role === 'Project Manager')
            .filter(u => u.id !== data.userId)
            .map(u => u.id);

        if (managerIds.length > 0) {
            const absence = { ...data, id: docRef.id } as Absence;
            await notifyAbsenceRequest(absence, requestUser?.name || 'Un collega', managerIds);
        }
    } catch (error) {
        console.error('Error sending absence notification:', error);
    }

    return docRef.id;
}

export async function updateAbsence(id: string, data: Partial<Absence>): Promise<void> {
    // Get current absence for comparison
    const absenceRef = doc(db, 'absences', id);
    const absenceSnap = await getDoc(absenceRef);
    const currentAbsence = absenceSnap.exists() ? { id, ...absenceSnap.data() } as Absence : null;

    await updateDoc(absenceRef, cleanData(data));

    // Send notification if status changed
    if (currentAbsence && data.status && data.status !== currentAbsence.status) {
        try {
            const updatedAbsence = { ...currentAbsence, ...data } as Absence;
            if (data.status === 'Approvato') {
                await notifyAbsenceApproved(updatedAbsence);
            } else if (data.status === 'Rifiutato') {
                await notifyAbsenceRejected(updatedAbsence);
            }
        } catch (error) {
            console.error('Error sending absence status notification:', error);
        }
    }
}

export async function deleteAbsence(id: string): Promise<void> {
    await deleteDoc(doc(db, 'absences', id));
}

// Role Permissions
export async function getRolePermissions(): Promise<RolePermissions> {
    const snapshot = await getDocs(collection(db, 'rolePermissions'));
    const permissions: RolePermissions = {};
    snapshot.docs.forEach(doc => {
        permissions[doc.id] = doc.data().permissions || [];
    });
    return permissions;
}

// Calendar Activities
export async function getCalendarActivities(): Promise<CalendarActivity[]> {
    return fetchCollection<CalendarActivity>('calendarActivities');
}

/** Le attività si scrivono dal server (/api/calendar-activities): le regole Firestore le lasciano scrivere solo agli
 *  amministratori, e un Project Manager o un Collaboratore non riusciva a salvarle. */
async function calendarActivityApi(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, query = ''): Promise<any> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Non sei collegato.');
    const res = await fetch(`/api/calendar-activities${query}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Errore ${res.status}`);
    return json;
}

export async function addCalendarActivity(data: Omit<CalendarActivity, 'id'>, createdBy?: string): Promise<string> {
    const { id } = await calendarActivityApi('POST', { data: cleanData(data) });

    // Avvisa tutte le persone dell'attività (non chi la sta creando), in parallelo e senza far aspettare chi salva
    const activity = { ...data, id } as CalendarActivity;
    void Promise.all(activityPeople(data).filter((uid) => uid !== createdBy).map((uid) =>
        notifyCalendarEvent(activity, uid).catch((error) => console.error('Error sending calendar notification:', error))));

    return id;
}

export async function updateCalendarActivity(id: string, data: Partial<CalendarActivity>): Promise<void> {
    await calendarActivityApi('PATCH', { id, data: cleanData(data) });
}

export async function deleteCalendarActivity(id: string): Promise<void> {
    await calendarActivityApi('DELETE', undefined, `?id=${encodeURIComponent(id)}`);
}

// Calendar Activity Presets
// ── Calendari condivisi ──────────────────────────────────────────────────────
export async function getSharedCalendars(): Promise<SharedCalendar[]> {
    const list = await fetchCollection<SharedCalendar>('calendars');
    return list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }));
}
export async function addSharedCalendar(data: Omit<SharedCalendar, 'id'>, createdBy: string): Promise<string> {
    const ref = await addDoc(collection(db, 'calendars'), { ...cleanData(data), createdBy, createdAt: new Date().toISOString() });
    return ref.id;
}
export async function updateSharedCalendar(id: string, data: Partial<SharedCalendar>): Promise<void> {
    await updateDoc(doc(db, 'calendars', id), cleanData(data));
}
export async function deleteSharedCalendar(id: string): Promise<void> {
    await deleteDoc(doc(db, 'calendars', id));
}

export async function getCalendarActivityPresets(): Promise<CalendarActivityPreset[]> {
    return fetchCollection<CalendarActivityPreset>('calendarActivityPresets');
}

export async function addCalendarActivityPreset(data: Omit<CalendarActivityPreset, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'calendarActivityPresets'), data);
    return docRef.id;
}

export async function updateCalendarActivityPreset(id: string, data: Partial<CalendarActivityPreset>): Promise<void> {
    await updateDoc(doc(db, 'calendarActivityPresets', id), cleanData(data));
}

export async function deleteCalendarActivityPreset(id: string): Promise<void> {
    await deleteDoc(doc(db, 'calendarActivityPresets', id));
}

// Task Priority Settings
export async function getTaskPrioritySettings(): Promise<TaskPrioritySettings | null> {
    const docRef = doc(db, 'settings', 'taskPriority');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...docSnap.data() } as TaskPrioritySettings;
    }
    return null;
}

export async function updateTaskPrioritySettings(data: Partial<TaskPrioritySettings>): Promise<void> {
    await setDoc(doc(db, 'settings', 'taskPriority'), data, { merge: true });
}

// Brief Services
export async function getBriefServices(): Promise<BriefService[]> {
    return fetchCollection<BriefService>('briefServices');
}

export async function addBriefService(data: Omit<BriefService, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'briefServices'), data);
    return docRef.id;
}

export async function updateBriefService(id: string, data: Partial<BriefService>): Promise<void> {
    await updateDoc(doc(db, 'briefServices', id), data);
}

export async function deleteBriefService(id: string): Promise<void> {
    await deleteDoc(doc(db, 'briefServices', id));
}

export async function getBriefServiceCategories(): Promise<BriefServiceCategory[]> {
    return fetchCollection<BriefServiceCategory>('briefServiceCategories');
}

export async function addBriefServiceCategory(data: Omit<BriefServiceCategory, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'briefServiceCategories'), data);
    return docRef.id;
}

export async function deleteBriefServiceCategory(id: string): Promise<void> {
    await deleteDoc(doc(db, 'briefServiceCategories', id));
}

// Service Contracts
export async function getServiceContracts(): Promise<ServiceContract[]> {
    return fetchCollection<ServiceContract>('serviceContracts');
}

// Notifications
export async function createNotification(
    userId: string,
    notification: Omit<Notification, 'id' | 'userId' | 'isRead' | 'timestamp'>
): Promise<void> {
    await addDoc(collection(db, 'users', userId, 'notifications'), {
        ...notification,
        isRead: false,
        timestamp: Timestamp.now(),
    });
}

export async function markNotificationAsRead(userId: string, notificationId: string): Promise<void> {
    await updateDoc(doc(db, 'users', userId, 'notifications', notificationId), {
        isRead: true,
    });
}

/** Segna tutte come lette in un giro solo (batch da 500): prima erano una scrittura per notifica. */
export async function markAllNotificationsAsRead(userId: string): Promise<void> {
    const notificationsRef = collection(db, 'users', userId, 'notifications');
    const q = query(notificationsRef, where('isRead', '==', false));
    const snapshot = await getDocs(q);
    const ids = snapshot.docs.map((d) => d.id);
    await markNotificationsAsRead(userId, ids);
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
    await deleteDoc(doc(db, 'users', userId, 'notifications', notificationId));
}


// Editorial Content
export async function getEditorialContents(): Promise<EditorialContent[]> {
    return fetchCollection<EditorialContent>('editorialContents');
}

/** Solo i contenuti con una richiesta di approvazione aperta o tornata con modifiche: per il riquadro «Da chiudere oggi». */
export async function getEditorialContentsNeedingAttention(): Promise<EditorialContent[]> {
    const snapshot = await getDocs(query(collection(db, 'editorialContents'), where('approval.status', 'in', ['requested', 'changes'])));
    return snapshot.docs.map(d => ({ id: d.id, ...convertTimestamps(d.data()) })) as EditorialContent[];
}

export async function getEditorialContent(contentId: string): Promise<EditorialContent | null> {
    const docRef = doc(db, 'editorialContents', contentId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...convertTimestamps(docSnap.data()) } as EditorialContent;
    }
    return null;
}

export async function addEditorialContent(data: Omit<EditorialContent, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'editorialContents'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateEditorialContent(contentId: string, data: Partial<Omit<EditorialContent, 'id'>>): Promise<void> {
    await updateDoc(doc(db, 'editorialContents', contentId), {
        ...cleanData(data),
        updatedAt: Timestamp.now(),
    });
}

/**
 * Il PED è l'origine dei task social: se cambia la data di uscita di un contenuto,
 * i task di produzione collegati devono mostrarla aggiornata (la loro scadenza resta a chi la gestisce).
 */
export async function syncPublicationDateToTasks(taskIds: string[], publicationDate: string | undefined): Promise<void> {
    const date = publicationDate ? publicationDate.slice(0, 10) : null;
    await Promise.all(taskIds.map((id) => updateDoc(doc(db, 'tasks', id), { publicationDate: date, updatedAt: Timestamp.now() })
        .catch((e) => console.error(`Impossibile aggiornare la data di uscita del task ${id}:`, e))));
}

/**
 * Storia Instagram con link sticker programmata a mano in Meta Business Suite (vedi lib/story-editor/business-suite.ts):
 * il canale risulta fatto e la pubblicazione automatica non lo tocca più. `done=false` annulla il segno.
 */
export async function markStoryInBusinessSuite(contentId: string, done: boolean, byName?: string): Promise<void> {
    await updateDoc(doc(db, 'editorialContents', contentId), {
        'publishResults.igStories': done
            ? cleanData({ status: 'published', via: 'business-suite', markedBy: byName, publishedAt: new Date().toISOString() })
            : deleteField(),
        updatedAt: Timestamp.now(),
    });
}

export async function deleteEditorialContent(contentIds: string | string[]): Promise<void> {
    const ids = Array.isArray(contentIds) ? contentIds : [contentIds];
    await Promise.all(ids.map(id => deleteDoc(doc(db, 'editorialContents', id))));
}

// Editorial Formats
/**
 * Formati e stati che l'app stessa scrive (editor storie, Piano PED, pubblicazione automatica, approvazione cliente).
 * Devono esistere anche se nessuno li ha creati a mano con quel nome esatto: prima, se mancavano, modificando un contenuto lo
 * stato poteva tornare a «Bozza» e il formato svuotarsi. Quelli «virtuali» (id che inizia con `virtual-`) non sono nel
 * database: si rigenerano da soli, quindi cancellare quello vero non fa mai mancare il nome.
 */
export const SYSTEM_FORMATS = ['Storia', 'Reel', 'Carosello', 'Post Singolo'] as const;
export const SYSTEM_STATUSES: readonly (readonly [string, string])[] = [
    ['Bozza', 'bg-gray-100 text-gray-800'],
    ['Approvato', 'bg-blue-100 text-blue-800'],
    ['Pubblicato', 'bg-green-100 text-green-800'],
    ['In Approvazione Cliente', 'bg-purple-100 text-purple-800'],
];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export const isSystemRow = (row: { id: string }) => row.id.startsWith('virtual-');

export async function getEditorialFormats(): Promise<EditorialFormat[]> {
    const formats = await fetchCollection<EditorialFormat>('editorialFormats');
    for (const name of SYSTEM_FORMATS) {
        if (!formats.some(f => f.name === name)) formats.push({ id: `virtual-${slug(name)}`, name } as EditorialFormat);
    }
    return formats;
}

// Editorial Statuses
export async function getEditorialStatuses(): Promise<EditorialStatus[]> {
    const statuses = await fetchCollection<EditorialStatus>('editorialStatuses');
    for (const [name, color] of SYSTEM_STATUSES) {
        if (!statuses.some(s => s.name === name)) statuses.push({ id: `virtual-${slug(name)}`, name, color });
    }
    return statuses;
}

// Editorial Columns
export async function getEditorialColumns(): Promise<EditorialColumn[]> {
    return fetchCollection<EditorialColumn>('editorialColumns');
}

// Import Editorial Contents (batch import from CSV)
export async function importEditorialContents(contents: Omit<EditorialContent, 'id'>[]): Promise<{ count: number }> {
    let count = 0;
    for (const content of contents) {
        await addDoc(collection(db, 'editorialContents'), {
            ...cleanData(content),
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now(),
        });
        count++;
    }
    return { count };
}

// Recurring Tasks
export async function getRecurringTasks(): Promise<RecurringTask[]> {
    return fetchCollection<RecurringTask>('recurringTasks');
}

export async function addRecurringTask(data: Omit<RecurringTask, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'recurringTasks'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateRecurringTask(id: string, data: Partial<RecurringTask>): Promise<void> {
    await updateDoc(doc(db, 'recurringTasks', id), { ...cleanData(data), updatedAt: Timestamp.now() });
}

export async function deleteRecurringTask(id: string): Promise<void> {
    await deleteDoc(doc(db, 'recurringTasks', id));
}

// Recurring Projects
export async function getRecurringProjects(): Promise<RecurringProject[]> {
    return fetchCollection<RecurringProject>('recurringProjects');
}

export async function addRecurringProject(data: Omit<RecurringProject, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'recurringProjects'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateRecurringProject(id: string, data: Partial<RecurringProject>): Promise<void> {
    await updateDoc(doc(db, 'recurringProjects', id), cleanData(data));
}

export async function deleteRecurringProject(id: string): Promise<void> {
    await deleteDoc(doc(db, 'recurringProjects', id));
}

// Messages
// Messages
export async function sendMessage(
    conversationId: string,
    text: string,
    senderId: string,
    attachments: Attachment[] = [],
    replyTo?: { id: string; text: string; senderId: string; username?: string }
): Promise<string> {
    const messageData = {
        text,
        senderId,
        userId: senderId, // Alias for compatibility
        attachments,
        timestamp: Timestamp.now(),
        replyCount: 0,
        reactions: {},
        // Firestore rifiuta i campi `undefined`: un messaggio citato senza autore o testo non deve far fallire l'invio.
        replyTo: replyTo ? cleanData(replyTo) : null
    };

    const docRef = await addDoc(collection(db, 'conversations', conversationId, 'messages'), messageData);

    // Update conversation's lastMessage and updatedAt
    await updateDoc(doc(db, 'conversations', conversationId), {
        lastMessage: {
            ...messageData,
            id: docRef.id,
            timestamp: new Date().toISOString() // Store as string for data model compatibility if needed, or rely on converter
        },
        updatedAt: Timestamp.now()
    });

    // Send notifications to other conversation members
    try {
        const convRef = doc(db, 'conversations', conversationId);
        const convSnap = await getDoc(convRef);
        if (convSnap.exists()) {
            const convData = convSnap.data();
            const memberIds = (convData.memberIds || []) as string[];
            const sender = await getUser(senderId);
            const senderName = sender?.name || 'Un collega';

            // Notify all members except sender
            for (const memberId of memberIds) {
                if (memberId !== senderId) {
                    await notifyChatMessage(memberId, senderName, text, conversationId);
                }
            }
        }
    } catch (error) {
        console.error('Error sending chat notifications:', error);
    }

    return docRef.id;
}

/** Reazione con emoji: valida (non vuota, breve) e in transazione, così due persone che reagiscono insieme non si cancellano a vicenda. */
export async function toggleMessageReaction(
    conversationId: string,
    messageId: string,
    emoji: string,
    userId: string
): Promise<void> {
    // Un nome di campo vuoto o enorme non è valido su Firestore: si rifiuta prima di scrivere.
    if (!isValidReaction(emoji)) throw new Error('Emoji non valida');
    const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await runTransaction(db, async (tx) => {
        const snap = await tx.get(messageRef);
        if (!snap.exists()) return;
        tx.update(messageRef, { reactions: toggleReaction(snap.data().reactions, emoji, userId) });
    });
}

export async function deleteMessage(conversationId: string, messageId: string, userId: string): Promise<void> {
    const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(messageRef, {
        deleted: true,
        text: '🚫 Messaggio eliminato',
        deletedAt: new Date().toISOString(),
        // Clear attachments if necessary, or keep them? Usually delete removes content.
        attachments: []
    });
}

export async function editMessage(conversationId: string, messageId: string, newText: string, userId: string): Promise<void> {
    const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(messageRef, {
        text: newText,
        isEdited: true
    });
}

export async function createOrGetDirectConversation(
    userId1: string,
    userId2: string
): Promise<string> {
    // Cerca tra le chat dirette di userId1 quella con userId2. Prima si prendeva la PRIMA chat diretta di uno qualsiasi dei due
    // (array-contains-any + limit 1) e poteva uscire la chat con un terzo. userId1 è chi ha fatto l'accesso: la regola del database
    // consente solo ricerche limitate alle proprie conversazioni.
    const convRef = collection(db, 'conversations');
    const q = query(
        convRef,
        where('type', '==', 'direct'),
        where('memberIds', 'array-contains', userId1)
    );
    const existing = await getDocs(q);
    const found = existing.docs.find((d) => {
        const ids = (d.data().memberIds || []) as string[];
        return ids.length === 2 && ids.includes(userId2);
    });
    if (found) return found.id;

    const docRef = await addDoc(convRef, {
        memberIds: [userId1, userId2],
        type: 'direct',
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
    });
    return docRef.id;
}

// Create a group conversation with multiple members
export async function createGroupConversation(
    name: string,
    memberIds: string[],
    creatorId: string
): Promise<string> {
    const convRef = collection(db, 'conversations');
    const docRef = await addDoc(convRef, {
        name,
        memberIds: Array.from(new Set([...memberIds, creatorId])), // Ensure creator is included and no duplicates
        type: 'group_channel',
        createdBy: creatorId,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
    });
    return docRef.id;
}

// Create a client channel for a specific client
export async function createClientChannel(
    clientId: string,
    clientName: string,
    memberIds: string[],
    creatorId: string
): Promise<string> {
    // Check if a channel for this client already exists
    const convRef = collection(db, 'conversations');
    const q = query(
        convRef,
        where('type', '==', 'client_channel'),
        where('clientId', '==', clientId),
        limit(1)
    );
    const existing = await getDocs(q);

    if (!existing.empty) {
        // Update members if channel exists
        const docId = existing.docs[0].id;
        await updateDoc(doc(db, 'conversations', docId), {
            memberIds: Array.from(new Set([...memberIds, creatorId])),
            updatedAt: Timestamp.now()
        });
        return docId;
    }

    const docRef = await addDoc(convRef, {
        name: `📋 ${clientName}`,
        clientId,
        memberIds: Array.from(new Set([...memberIds, creatorId])),
        type: 'client_channel',
        createdBy: creatorId,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
    });
    return docRef.id;
}

// Departments
export async function getDepartments(): Promise<Department[]> { return fetchCollection<Department>('departments'); }
export async function addDepartment(data: Omit<Department, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'departments'), data); return docRef.id; }
export async function updateDepartment(id: string, data: Partial<Department>): Promise<void> { await updateDoc(doc(db, 'departments', id), data); }
export async function deleteDepartment(id: string): Promise<void> { await deleteDoc(doc(db, 'departments', id)); }

// Teams
export async function getTeams(): Promise<Team[]> { return fetchCollection<Team>('teams'); }
export async function addTeam(data: Omit<Team, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'teams'), data); return docRef.id; }
export async function updateTeam(id: string, data: Partial<Team>): Promise<void> { await updateDoc(doc(db, 'teams', id), data); }
export async function deleteTeam(id: string): Promise<void> { await deleteDoc(doc(db, 'teams', id)); }

// Role Permissions extra
export async function updateRolePermissions(roleId: string, permissions: string[]): Promise<void> { await setDoc(doc(db, 'rolePermissions', roleId), { permissions }, { merge: true }); }

// Editorial Pillars
export async function getEditorialPillars(): Promise<EditorialPillar[]> { return fetchCollection<EditorialPillar>('editorialPillars'); }
export async function addEditorialPillar(data: Omit<EditorialPillar, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'editorialPillars'), data); return docRef.id; }
export async function deleteEditorialPillar(id: string): Promise<void> { await deleteDoc(doc(db, 'editorialPillars', id)); }

// Editorial Formats extra
export async function addEditorialFormat(data: Omit<EditorialFormat, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'editorialFormats'), data); return docRef.id; }
export async function deleteEditorialFormat(id: string): Promise<void> { await deleteDoc(doc(db, 'editorialFormats', id)); }

// Editorial Statuses extra
export async function addEditorialStatus(data: Omit<EditorialStatus, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'editorialStatuses'), data); return docRef.id; }
export async function deleteEditorialStatus(id: string): Promise<void> { await deleteDoc(doc(db, 'editorialStatuses', id)); }

// Editorial Columns extra 
export async function addEditorialColumn(data: Omit<EditorialColumn, 'id'>): Promise<string> { const docRef = await addDoc(collection(db, 'editorialColumns'), data); return docRef.id; }
export async function deleteEditorialColumn(id: string): Promise<void> { await deleteDoc(doc(db, 'editorialColumns', id)); }

export async function markNotificationsAsRead(userId: string, notificationIds: string[]): Promise<void> {
    for (let i = 0; i < notificationIds.length; i += 500) {
        const batch = writeBatch(db);
        for (const id of notificationIds.slice(i, i + 500)) batch.update(doc(db, 'users', userId, 'notifications', id), { isRead: true });
        await batch.commit();
    }
}

// Attachments
export async function deleteAttachment(taskId: string, attachmentUrl: string): Promise<void> {
    const taskRef = doc(db, 'tasks', taskId);
    const taskSnap = await getDoc(taskRef);
    // ... (existing deleteAttachment)
    if (taskSnap.exists()) {
        const task = taskSnap.data() as Task;
        const attachments = (task.attachments || []).filter(a => a.url !== attachmentUrl);
        await updateDoc(taskRef, { attachments });
    }
}

export async function deleteReadNotifications(userId: string): Promise<void> {
    const notificationsRef = collection(db, 'users', userId, 'notifications');
    const q = query(notificationsRef, where('isRead', '==', true));
    const snapshot = await getDocs(q);
    await Promise.all(snapshot.docs.map(doc => deleteDoc(doc.ref)));
}

export async function addTaskComment(taskId: string, comment: { text: string; userId: string }): Promise<void> {
    const taskRef = doc(db, 'tasks', taskId);
    const taskSnap = await getDoc(taskRef);
    if (taskSnap.exists()) {
        const currentComments = taskSnap.data().comments || [];
        const newComment = {
            id: Math.random().toString(36).substr(2, 9),
            ...comment,
            timestamp: new Date().toISOString()
        };
        await updateDoc(taskRef, {
            comments: [...currentComments, newComment]
        });

        // Send notification to task assignee
        try {
            const task = { id: taskId, ...taskSnap.data() } as Task;
            const commenter = await getUser(comment.userId);
            await notifyTaskComment(task, comment.userId, commenter?.name || 'Un collega');
        } catch (error) {
            console.error('Error sending comment notification:', error);
        }
    }
}

export async function uploadFilesAndGetAttachments(files: File[], pathPrefix: string, userId: string): Promise<Attachment[]> {
    const storage = getStorage();
    const attachments: Attachment[] = [];

    for (const file of files) {
        const path = `${pathPrefix}/${Date.now()}_${file.name}`;
        const storageRef = ref(storage, path);
        const snapshot = await uploadBytes(storageRef, file);
        const url = await getDownloadURL(snapshot.ref);

        attachments.push({
            url,
            filename: file.name,
            type: file.type,
            size: file.size,
            date: new Date().toISOString(),
            userId,
            version: 1,
            documentType: 'Altro',
            description: ''
        });
    }

    return attachments;
}

// Briefs
export async function getBriefs(): Promise<Brief[]> {
    return fetchCollection<Brief>('briefs');
}

export async function addBrief(data: Omit<Brief, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'briefs'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });

    // Notify if brief has a client (contact person could be notified)
    // For now we log - could be extended to notify specific users
    console.log(`[BRIEF] New brief created: ${data.title || data.projectName}`);

    return docRef.id;
}

export async function updateBrief(id: string, data: Partial<Brief>): Promise<void> {
    // Get current brief for comparison
    const briefRef = doc(db, 'briefs', id);
    const briefSnap = await getDoc(briefRef);
    const currentBrief = briefSnap.exists() ? { id, ...briefSnap.data() } as Brief : null;

    const justDelivered = !!currentBrief && data.status === 'Consegnato' && currentBrief.status !== 'Consegnato';
    const updateData = {
        ...cleanData(data),
        // Quando è stato chiuso: serve a dire «consegnato il…» e a non riscrivere la data se si riapre e richiude
        ...(justDelivered && !currentBrief?.deliveredAt ? { deliveredAt: new Date().toISOString() } : {}),
        updatedAt: Timestamp.now()
    };
    await updateDoc(briefRef, updateData);

    // Chi ha inviato la richiesta (il cliente) viene avvisato quando è consegnata
    if (currentBrief && justDelivered) {
        try {
            await notifyBriefDelivered({ ...currentBrief, ...data } as Brief);
        } catch (error) {
            console.error('Error sending brief delivered notification:', error);
        }
    }

    // Send notification if status changed to approved
    if (currentBrief && data.status === 'Approvato' && currentBrief.status !== 'Approvato') {
        try {
            const updatedBrief = { ...currentBrief, ...data } as Brief;
            if (updatedBrief.createdBy) {
                await notifyBriefApproved(updatedBrief, updatedBrief.createdBy);
            }
        } catch (error) {
            console.error('Error sending brief notification:', error);
        }
    }
}

export async function deleteBrief(id: string): Promise<void> {
    await deleteDoc(doc(db, 'briefs', id));
}

export async function deleteConversation(conversationId: string): Promise<void> {
    await deleteDoc(doc(db, 'conversations', conversationId));
}

// =============== EMAIL TEMPLATES ===============

import type { EmailTemplate, NotificationType } from './data';

export async function getEmailTemplates(): Promise<EmailTemplate[]> {
    return fetchCollection<EmailTemplate>('emailTemplates');
}

export async function getEmailTemplate(id: string): Promise<EmailTemplate | null> {
    const docRef = doc(db, 'emailTemplates', id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } as EmailTemplate : null;
}

export async function getEmailTemplateByType(type: NotificationType): Promise<EmailTemplate | null> {
    const q = query(
        collection(db, 'emailTemplates'),
        where('type', '==', type),
        where('isActive', '==', true),
        limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() } as EmailTemplate;
}

export async function addEmailTemplate(template: Omit<EmailTemplate, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'emailTemplates'), {
        ...template,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateEmailTemplate(id: string, data: Partial<EmailTemplate>): Promise<void> {
    await updateDoc(doc(db, 'emailTemplates', id), {
        ...data,
        updatedAt: Timestamp.now(),
    });
}

export async function deleteEmailTemplate(id: string): Promise<void> {
    await deleteDoc(doc(db, 'emailTemplates', id));
}

// =============== TASK TEMPLATE BUNDLES ===============

import type { TaskTemplateBundle } from './data';

export async function getTaskTemplateBundles(): Promise<TaskTemplateBundle[]> {
    return fetchCollection<TaskTemplateBundle>('taskTemplateBundles');
}

export async function getTaskTemplateBundle(id: string): Promise<TaskTemplateBundle | null> {
    const docRef = doc(db, 'taskTemplateBundles', id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } as TaskTemplateBundle : null;
}

export async function addTaskTemplateBundle(data: Omit<TaskTemplateBundle, 'id'>): Promise<string> {
    const docRef = await addDoc(collection(db, 'taskTemplateBundles'), {
        ...cleanData(data),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    });
    return docRef.id;
}

export async function updateTaskTemplateBundle(id: string, data: Partial<TaskTemplateBundle>): Promise<void> {
    await updateDoc(doc(db, 'taskTemplateBundles', id), {
        ...cleanData(data),
        updatedAt: Timestamp.now(),
    });
}

export async function deleteTaskTemplateBundle(id: string): Promise<void> {
    await deleteDoc(doc(db, 'taskTemplateBundles', id));
}

// Apply a template bundle to create multiple tasks
export async function applyTaskTemplateBundle(
    bundleId: string,
    clientId: string,
    projectId: string | undefined,
    assignedUserId: string | undefined,
    createdBy: string,
    baseDate?: Date
): Promise<{ taskIds: string[], count: number }> {
    const bundle = await getTaskTemplateBundle(bundleId);
    if (!bundle) throw new Error('Template bundle not found');

    const taskIds: string[] = [];
    const startDate = baseDate || new Date();

    for (const template of bundle.tasks) {
        const dueDate = new Date(startDate);
        dueDate.setDate(dueDate.getDate() + (template.offsetDays || 0));

        const taskData = {
            title: template.title,
            description: template.description || '',
            priority: template.priority,
            status: 'Da Fare' as const,
            estimatedDuration: template.estimatedDuration,
            timeSpent: 0,
            clientId,
            projectId,
            assignedUserId: template.assignedUserId || assignedUserId,
            activityType: template.activityType,
            dueDate: dueDate.toISOString(),
            dependencies: [],
            attachments: [],
        };

        const result = await addTask(taskData, createdBy);
        taskIds.push(result.taskId);
    }

    return { taskIds, count: taskIds.length };
}

// Create a template bundle from an existing task
export async function createTemplateBundleFromTask(
    taskId: string,
    name: string,
    description: string,
    category: TaskTemplateBundle['category'],
    isPublic: boolean,
    createdBy: string
): Promise<string> {
    const task = await getTask(taskId);
    if (!task) throw new Error('Task not found');

    const template = {
        title: task.title,
        description: task.description,
        priority: task.priority,
        estimatedDuration: task.estimatedDuration,
        offsetDays: 0,
        activityType: task.activityType,
    };

    return addTaskTemplateBundle({
        name,
        description,
        category,
        tasks: [template],
        createdBy,
        isPublic,
    });
}

// Company Costs (Costi Aziendali)
export async function getCompanyCosts(): Promise<CompanyCosts | null> {
    const docRef = doc(db, 'settings', 'companyCosts');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        return { id: docSnap.id, ...convertTimestamps(docSnap.data()) } as CompanyCosts;
    }
    // Return default values if not set
    return {
        dirigenza: 0,
        struttura: 0,
        varie: 0
    };
}

export async function updateCompanyCosts(data: Partial<CompanyCosts>): Promise<void> {
    await setDoc(doc(db, 'settings', 'companyCosts'), {
        ...data,
        updatedAt: Timestamp.now()
    }, { merge: true });
}

// Calculate effective hourly rate including company overhead
export async function calculateEffectiveHourlyRate(
    baseHourlyRate: number,
    activeEmployeesCount: number,
    monthlyWorkHoursPerEmployee: number = 160 // Default ~160 ore/mese (8h x 20gg)
): Promise<{ effectiveRate: number; overhead: number }> {
    const costs = await getCompanyCosts();
    if (!costs || activeEmployeesCount === 0) {
        return { effectiveRate: baseHourlyRate, overhead: 0 };
    }

    const totalMonthlyCost = costs.dirigenza + costs.struttura + costs.varie;
    const costPerEmployee = totalMonthlyCost / activeEmployeesCount;
    const hourlyOverhead = costPerEmployee / monthlyWorkHoursPerEmployee;

    return {
        effectiveRate: baseHourlyRate + hourlyOverhead,
        overhead: hourlyOverhead
    };
}
