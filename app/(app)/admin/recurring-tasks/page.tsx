'use client';
import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  getRecurringTasks,
  addRecurringTask,
  updateRecurringTask,
  deleteRecurringTask,
  addTask,
} from '@/lib/actions';
import type { RecurringTask, User, Client, Project, ActivityType, Task } from '@/lib/data';
import { allTaskPriorities } from '@/lib/data';
import { expandTitleTokens, sanitizeDueOffset, MAX_DUE_OFFSET_DAYS } from '@/lib/recurring-task';

const TITLE_TOKEN_HELP = 'Nel titolo puoi usare {mese} {periodo} {anno} {trimestre} {settimana}. Con uno scarto: {periodo-1} è il mese scorso, {periodo+1} il prossimo (un report si scrive dopo il mese).';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { PlusCircle, MoreVertical, Trash2, Edit, X, Loader2, Play, Calendar, User as UserIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useLayoutData, useTaskHistory } from '@/app/(app)/layout-context';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';


const daysOfWeek = [
  { value: 1, label: 'Lunedì' },
  { value: 2, label: 'Martedì' },
  { value: 3, label: 'Mercoledì' },
  { value: 4, 'label': 'Giovedì' },
  { value: 5, label: 'Venerdì' },
  { value: 6, label: 'Sabato' },
  { value: 0, label: 'Domenica' },
];

const weeksOfMonth = [
  { value: 1, label: 'Prima' },
  { value: 2, label: 'Seconda' },
  { value: 3, label: 'Terza' },
  { value: 4, label: 'Quarta' },
];

function RecurringTasksPageInner() {
  const { users, clients, allProjects, activityTypes, allTasks, usersById, refetchData, currentUser } = useLayoutData();
  useTaskHistory(); // servono anche i task chiusi da più di 90 giorni
  const [recurringTasks, setRecurringTasks] = useState<RecurringTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState<'create' | 'edit' | null>(null);
  const [editingTask, setEditingTask] = useState<RecurringTask | null>(null);
  const searchParams = useSearchParams();
  const router = useRouter();

  // «Rendi ricorrente» da un task: si apre la creazione già compilata con i suoi dati
  useEffect(() => {
    const fromTask = searchParams.get('fromTask');
    if (!fromTask || allTasks.length === 0) return;
    const source = allTasks.find(t => t.id === fromTask);
    router.replace('/admin/recurring-tasks', { scroll: false });
    if (!source) return;
    setEditingTask({
      id: '',
      title: source.title,
      description: source.description,
      priority: source.priority,
      clientId: source.clientId,
      projectId: source.projectId,
      activityType: source.activityType,
      estimatedDuration: source.estimatedDuration || 60,
      assignedUserId: source.assignedUserId,
      recurrence: { type: 'monthly' } as RecurringTask['recurrence'],
      isActive: true,
    });
    setModalOpen('create');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, allTasks.length]);
  const [taskToDelete, setTaskToDelete] = useState<RecurringTask | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [isActiveForm, setIsActiveForm] = useState(true); // controlled state for Switch
  const { toast } = useToast();

  // Stato per generazione task per data specifica
  const [datePickerModalOpen, setDatePickerModalOpen] = useState(false);
  const [taskForDatePicker, setTaskForDatePicker] = useState<RecurringTask | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [isGenerating, setIsGenerating] = useState<string | null>(null);


  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const tasksData = await getRecurringTasks();
      setRecurringTasks(tasksData);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      toast({ title: 'Errore', description: 'Impossibile caricare i dati.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCloseModal = () => {
    setModalOpen(null);
    setEditingTask(null);
    setIsActiveForm(true);
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    const definition: Omit<RecurringTask, 'id' | 'createdAt'> = {
      title: formData.get('title') as string,
      description: (formData.get('description') as string) || undefined,
      priority: formData.get('priority') as Task['priority'],
      clientId: formData.get('clientId') as string,
      projectId: (formData.get('projectId') as string) || undefined,
      activityType: (formData.get('activityType') as string) || undefined,
      estimatedDuration: Number(formData.get('estimatedDuration')),
      dueOffsetDays: sanitizeDueOffset(formData.get('dueOffsetDays')),
      assignedUserId: (formData.get('assignedUserId') as string) || undefined,
      isActive: isActiveForm, // use React state — shadcn Switch doesn't submit via FormData
      recurrence: {
        type: formData.get('type') as RecurringTask['recurrence']['type'],
        time: formData.get('time') as string,
        dayOfWeek: formData.get('dayOfWeek') ? Number(formData.get('dayOfWeek')) : undefined,
        weekOfMonth: formData.get('weekOfMonth') ? Number(formData.get('weekOfMonth')) : undefined,
      },
    };

    try {
      if (modalOpen === 'create') {
        // Stessa ricorrenza per più clienti (es. «Grafica buon anno»): una definizione per cliente
        let extraIds: string[] = [];
        try { extraIds = JSON.parse((formData.get('extraClientIds') as string) || '[]'); } catch { extraIds = []; }
        const clientIds = Array.from(new Set([definition.clientId, ...extraIds.filter(Boolean)]));
        const now = new Date().toISOString();
        for (const cid of clientIds) {
          const isMain = cid === definition.clientId;
          const assignee = isMain ? definition.assignedUserId : (definition.assignedUserId || clients.find(c => c.id === cid)?.socialManagerId || undefined);
          await addRecurringTask({
            ...definition,
            clientId: cid,
            // il progetto appartiene al primo cliente: sugli altri non ha senso
            projectId: isMain ? definition.projectId : undefined,
            assignedUserId: assignee,
            createdAt: now,
          });
        }
        toast({ title: 'Successo', description: clientIds.length === 1 ? 'Task ricorrente creato.' : `Task ricorrente creato per ${clientIds.length} clienti.` });
      } else if (editingTask) {
        await updateRecurringTask(editingTask.id, definition);
        toast({ title: 'Successo', description: 'Task ricorrente aggiornato.' });
      }
      fetchData();
      handleCloseModal();
    } catch (error) {
      console.error('Failed to save recurring task:', error);
      toast({ title: 'Errore', description: 'Impossibile salvare il task ricorrente.', variant: 'destructive' });
    }
  };

  const handleDelete = async () => {
    if (!taskToDelete) return;
    try {
      await deleteRecurringTask(taskToDelete.id);
      toast({ title: 'Successo', description: 'Task ricorrente eliminato.' });
      setTaskToDelete(null);
      fetchData();
    } catch (e) {
      toast({ title: 'Errore', description: 'Impossibile eliminare il task.', variant: 'destructive' });
    }
  }

  const handleDeleteSelected = async () => {
    try {
      await Promise.all(selectedTaskIds.map(id => deleteRecurringTask(id)));
      toast({ title: 'Successo', description: `${selectedTaskIds.length} definizioni sono state eliminate.` });
      setSelectedTaskIds([]);
      fetchData();
    } catch (e) {
      toast({ title: 'Errore', description: 'Impossibile eliminare le definizioni selezionate.', variant: 'destructive' });
    }
  }

  const formatRecurrence = (recurrence: RecurringTask['recurrence']) => {
    const { type, time, dayOfWeek, weekOfMonth } = recurrence;
    const dayOfMonth = (recurrence as any).dayOfMonth;
    const rotationMonth = (recurrence as any).rotationMonth;

    if (type === 'daily') return `Ogni giorno lavorativo alle ${time}`;
    if (type === 'weekly') return `Ogni ${daysOfWeek.find(d => d.value === dayOfWeek)?.label} alle ${time}`;
    if (type === 'trimestrale') {
      const mesi = ['Gen/Apr/Lug/Ott', 'Feb/Mag/Ago/Nov', 'Mar/Giu/Set/Dic'];
      const rotLabel = rotationMonth ? (mesi[rotationMonth - 1] || `Mese ${rotationMonth}`) : '';
      return `Trimestrale (il ${dayOfMonth || 1}° giorno) - Rotazione: ${rotLabel} alle ${time}`;
    }
    if (type === 'monthly') {
      if (dayOfMonth !== undefined) {
        return `Il ${dayOfMonth} di ogni mese alle ${time}`;
      }
      return `Il ${weeksOfMonth.find(w => w.value === weekOfMonth)?.label} ${daysOfWeek.find(d => d.value === dayOfWeek)?.label} di ogni mese alle ${time}`;
    }
    return 'N/D';
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedTaskIds(recurringTasks.map(t => t.id));
    } else {
      setSelectedTaskIds([]);
    }
  };

  const handleSelectOne = (taskId: string, checked: boolean) => {
    if (checked) {
      setSelectedTaskIds(prev => [...prev, taskId]);
    } else {
      setSelectedTaskIds(prev => prev.filter(id => id !== taskId));
    }
  };

  // Handler per aprire il modal di selezione data
  const handleOpenDatePicker = (template: RecurringTask) => {
    setTaskForDatePicker(template);
    setSelectedDate(new Date());
    setDatePickerModalOpen(true);
  };

  // Genera task per data specifica
  const handleGenerateForDate = async () => {
    if (!taskForDatePicker) return;
    setIsGenerating(taskForDatePicker.id);

    try {
      const dueDateISO = selectedDate.toISOString();
      const dueDatePrefix = dueDateISO.substring(0, 10); // yyyy-MM-dd

      // ── Deduplicazione client-side: cerca task già generato oggi per questo template ──
      const duplicate = allTasks.find(t =>
        (t as any).recurringTaskId === taskForDatePicker.id &&
        t.dueDate?.startsWith(dueDatePrefix)
      );
      if (duplicate) {
        toast({
          title: 'Task già esistente',
          description: `Esiste già un task "${taskForDatePicker.title}" per il ${format(selectedDate, 'dd/MM/yyyy')}. Verifica nella lista task.`,
          variant: 'destructive',
        });
        setIsGenerating(null);
        return;
      }

      const newTask: Omit<Task, 'id'> = {
        // I segnaposto del titolo si risolvono con il giorno scelto
        title: expandTitleTokens(taskForDatePicker.title, selectedDate),
        description: expandTitleTokens(taskForDatePicker.description || '', selectedDate),
        priority: taskForDatePicker.priority,
        clientId: taskForDatePicker.clientId,
        projectId: taskForDatePicker.projectId,
        status: 'Da Fare',
        dueDate: dueDateISO,
        assignedUserId: taskForDatePicker.assignedUserId || clients.find(c => c.id === taskForDatePicker.clientId)?.socialManagerId || undefined,
        estimatedDuration: taskForDatePicker.estimatedDuration,
        actualDuration: 0,
        timeSpent: 0,
        attachments: [],
        comments: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        activityType: taskForDatePicker.activityType,
        recurringTaskId: taskForDatePicker.id, // per deduplicazione futura
      } as any;

      await addTask(newTask, currentUser?.id || 'system');

      toast({ title: 'Successo', description: `Task "${taskForDatePicker.title}" creato per ${format(selectedDate, 'dd/MM/yyyy')}` });
      await refetchData('tasks');
      fetchData();
    } catch (error: any) {
      console.error(error);
      toast({ title: 'Errore', description: `Errore: ${error.message}`, variant: 'destructive' });
    } finally {
      setIsGenerating(null);
      setDatePickerModalOpen(false);
      setTaskForDatePicker(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold font-headline">Task Ricorrenti</h1>
          <p className="text-muted-foreground">Crea e gestisci task che si ripetono automaticamente.</p>
        </div>
        <Button onClick={() => setModalOpen('create')}>
          <PlusCircle className="mr-2 h-4 w-4" />
          Nuovo Task Ricorrente
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Elenco Task Ricorrenti</CardTitle>
          {selectedTaskIds.length > 0 ? (
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">{selectedTaskIds.length} selezionat{selectedTaskIds.length > 1 ? 'i' : 'o'}</p>
              <div className="space-x-2">
                <Button variant="outline" size="sm" disabled>
                  <Edit className="mr-2 h-4 w-4" /> Modifica Selezionati
                </Button>
                <Button variant="destructive" size="sm" onClick={handleDeleteSelected}>
                  <Trash2 className="mr-2 h-4 w-4" /> Elimina Selezionati
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedTaskIds([])}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <CardDescription>Visualizza e gestisci tutte le definizioni di task ricorrenti.</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[50px]">
                  <Checkbox
                    onCheckedChange={(checked) => handleSelectAll(!!checked)}
                    checked={selectedTaskIds.length === recurringTasks.length && recurringTasks.length > 0}
                    aria-label="Seleziona tutto"
                  />
                </TableHead>
                <TableHead>Titolo Task</TableHead>
                <TableHead>Ricorrenza</TableHead>
                <TableHead>Assegnato a</TableHead>
                <TableHead>Ultima gen.</TableHead>
                <TableHead>Prossima</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead className="text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                [...Array(3)].map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-5 w-5" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-48" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-8 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : recurringTasks.length > 0 ? (
                recurringTasks.map(task => (
                  <TableRow key={task.id} data-state={selectedTaskIds.includes(task.id) && "selected"}>
                    <TableCell>
                      <Checkbox
                        onCheckedChange={(checked) => handleSelectOne(task.id, !!checked)}
                        checked={selectedTaskIds.includes(task.id)}
                        aria-label={`Seleziona task ${task.title}`}
                      />
                    </TableCell>
                    <TableCell>{task.title}</TableCell>
                    <TableCell>{formatRecurrence(task.recurrence)}</TableCell>
                    <TableCell>{task.assignedUserId ? usersById[task.assignedUserId]?.name || task.assignedUserId : 'N/D'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {task.lastRun ? format(new Date(task.lastRun), 'dd/MM/yy HH:mm') : '—'}
                    </TableCell>
                    <TableCell className="text-xs">
                      {task.nextRunDate ? format(new Date(task.nextRunDate), 'dd/MM/yyyy') : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={task.isActive ? 'default' : 'secondary'}>{task.isActive ? 'Attivo' : 'Inattivo'}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon"><MoreVertical className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onClick={() => { setEditingTask(task); setModalOpen('edit'); }}>
                            <Edit className="mr-2 h-4 w-4" /> Modifica
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleOpenDatePicker(task)}>
                            <Calendar className="mr-2 h-4 w-4" /> Genera per data
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => setTaskToDelete(task)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Elimina
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center h-24">Nessun task ricorrente trovato.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

        <RecurringTaskForm
          isOpen={!!modalOpen}
          onClose={handleCloseModal}
          onSubmit={handleFormSubmit}
          task={editingTask}
          users={users}
          clients={clients}
          projects={allProjects}
          activityTypes={activityTypes}
          allTasks={allTasks}
          isActive={isActiveForm}
          onIsActiveChange={setIsActiveForm}
        />
      <AlertDialog open={!!taskToDelete} onOpenChange={() => setTaskToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sei sicuro?</AlertDialogTitle>
            <AlertDialogDescription>Questa azione non può essere annullata. Questo eliminerà permanentemente la definizione del task ricorrente.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setTaskToDelete(null)}>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">Elimina</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal per selezione data di generazione */}
      <Dialog open={datePickerModalOpen} onOpenChange={setDatePickerModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Genera task per data specifica</DialogTitle>
            <DialogDescription>
              Seleziona la data di scadenza per il task &quot;{taskForDatePicker?.title}&quot;.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 flex flex-col items-center">
            <Label className="mb-2 self-start">Data di scadenza</Label>
            <CalendarComponent
              mode="single"
              selected={selectedDate}
              onSelect={(date) => date && setSelectedDate(date)}
              locale={it}
              className="rounded-md border"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Data selezionata: <strong>{format(selectedDate, 'dd MMMM yyyy', { locale: it })}</strong>
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDatePickerModalOpen(false)}>Annulla</Button>
            <Button onClick={handleGenerateForDate} disabled={isGenerating === taskForDatePicker?.id}>
              {isGenerating === taskForDatePicker?.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              Genera Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface RecurringTaskFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  task: RecurringTask | null;
  users: User[];
  clients: Client[];
  projects: Project[];
  activityTypes: ActivityType[];
  allTasks: Task[];
  isActive: boolean;
  onIsActiveChange: (v: boolean) => void;
}

function RecurringTaskForm({ isOpen, onClose, onSubmit, task, users, clients, projects, activityTypes, allTasks, isActive, onIsActiveChange }: RecurringTaskFormProps) {
  const [recurrenceType, setRecurrenceType] = useState<'daily' | 'weekly' | 'monthly'>((task?.recurrence.type as any) || 'daily');
  const [selectedClientId, setSelectedClientId] = useState<string>(task?.clientId || '');
  const [selectedAssignedUserId, setSelectedAssignedUserId] = useState<string>(task?.assignedUserId || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isNew = !task?.id;
  const [extraClientIds, setExtraClientIds] = useState<string[]>([]);
  useEffect(() => { setExtraClientIds([]); }, [task, isOpen]);

  useEffect(() => {
    if (task) {
      setRecurrenceType(task.recurrence.type as any);
      setSelectedClientId(task.clientId || '');
      setSelectedAssignedUserId(task.assignedUserId || '');
      onIsActiveChange(task.isActive);
    } else {
      setRecurrenceType('daily');
      setSelectedClientId('');
      setSelectedAssignedUserId('');
      onIsActiveChange(true);
    }
  }, [task]);

  const handleClientSelect = (cId: string) => {
    setSelectedClientId(cId);
    const selectedClient = clients.find(c => c.id === cId);
    if (selectedClient?.socialManagerId) {
      setSelectedAssignedUserId(selectedClient.socialManagerId);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    setIsSubmitting(true);
    await onSubmit(e);
    setIsSubmitting(false);
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isNew ? 'Crea Nuovo Task Ricorrente' : 'Modifica Task Ricorrente'}</DialogTitle>
          <DialogDescription>Compila i dettagli per definire la creazione automatica del task.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6 pt-4 max-h-[80vh] overflow-y-auto pr-4">
          {/* Sezione Definizione */}
          <Card>
            <CardHeader><CardTitle>Impostazioni</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-end">
                <div className="flex items-center space-x-2">
                  <Switch
                    id="isActive"
                    checked={isActive}
                    onCheckedChange={onIsActiveChange}
                  />
                  <Label htmlFor="isActive">Attivo</Label>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Dettagli Task</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div><Label htmlFor="title">Titolo Task</Label><Input id="title" name="title" required defaultValue={task?.title} /><p className="mt-1 text-xs text-muted-foreground">{TITLE_TOKEN_HELP}</p></div>
              <div><Label htmlFor="description">Descrizione</Label><Textarea id="description" name="description" defaultValue={task?.description} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label htmlFor="priority">Priorità</Label><Select name="priority" required defaultValue={task?.priority}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{allTaskPriorities.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select></div>
                <div><Label htmlFor="estimatedDuration">Durata Stimata (min)</Label><Input id="estimatedDuration" name="estimatedDuration" type="number" required defaultValue={task?.estimatedDuration} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="dueOffsetDays">Scade dopo (giorni lavorativi)</Label>
                  <Input id="dueOffsetDays" name="dueOffsetDays" type="number" min={0} max={MAX_DUE_OFFSET_DAYS} step={1} defaultValue={task?.dueOffsetDays ?? 0} />
                </div>
                <p className="self-end pb-2 text-xs text-muted-foreground">0 = scade il giorno in cui nasce. Con 2, nato lunedì scade mercoledì (sabato e domenica non contano).</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="clientId">Cliente</Label>
                  <Select name="clientId" required value={selectedClientId} onValueChange={handleClientSelect}>
                    <SelectTrigger><SelectValue placeholder="Seleziona cliente..." /></SelectTrigger>
                    <SelectContent>{[...clients].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="projectId">Progetto (Opzionale)</Label><Select name="projectId" defaultValue={task?.projectId || undefined}><SelectTrigger><SelectValue placeholder="Nessun Progetto" /></SelectTrigger><SelectContent>{[...projects].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {isNew && (
                <div>
                  <Label>Anche per altri clienti (opzionale)</Label>
                  <p className="text-xs text-muted-foreground mb-2">Per i lavori uguali su più clienti, come gli auguri di fine anno: si crea una ricorrenza per ognuno.</p>
                  <input type="hidden" name="extraClientIds" value={JSON.stringify(extraClientIds)} />
                  <div className="max-h-40 overflow-y-auto rounded-md border p-2 grid grid-cols-2 gap-1.5">
                    {[...clients].filter(c => c.id !== selectedClientId && !(c as any).archived).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => (
                      <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={extraClientIds.includes(c.id)}
                          onCheckedChange={(v) => setExtraClientIds(cur => v ? [...cur, c.id] : cur.filter(x => x !== c.id))}
                        />
                        <span className="truncate">{c.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div><Label htmlFor="activityType">Tipo Attività</Label><Select name="activityType" required defaultValue={task?.activityType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[...activityTypes].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(at => <SelectItem key={at.id} value={at.name}>{at.name}</SelectItem>)}</SelectContent></Select></div>
                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="assignedUserId">Assegna a (Opzionale)</Label>
                    {selectedClientId && clients.find(c => c.id === selectedClientId)?.socialManagerId && (
                      <span className="text-xs text-primary font-medium inline-flex items-center gap-1">
                        <UserIcon className="h-3 w-3 text-primary" /> Auto (Social Manager)
                      </span>
                    )}
                  </div>
                  <Select name="assignedUserId" value={selectedAssignedUserId} onValueChange={setSelectedAssignedUserId}>
                    <SelectTrigger><SelectValue placeholder="Nessun utente assegnato" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Nessun utente assegnato</SelectItem>
                      {[...users].filter(u => u.role !== 'Cliente' || u.id === selectedAssignedUserId).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Sezione Ricorrenza */}
          <Card>
            <CardHeader><CardTitle>Ricorrenza</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="type">Tipo di Ricorrenza</Label>
                <Select name="type" required value={recurrenceType} onValueChange={(v) => setRecurrenceType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">Giornaliera</SelectItem>
                    <SelectItem value="weekly">Settimanale</SelectItem>
                    <SelectItem value="monthly">Mensile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {recurrenceType === 'weekly' || recurrenceType === 'monthly' ? (
                  <div>
                    <Label htmlFor="dayOfWeek">Giorno della settimana</Label>
                    <Select name="dayOfWeek" required defaultValue={task?.recurrence.dayOfWeek?.toString()}>
                      <SelectTrigger><SelectValue placeholder="Seleziona..." /></SelectTrigger>
                      <SelectContent>{daysOfWeek.map(d => <SelectItem key={d.value} value={d.value.toString()}>{d.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ) : <div />}
                <div>
                  <Label htmlFor="time">Orario</Label>
                  <Input id="time" name="time" type="time" required defaultValue={task?.recurrence.time || '09:00'} />
                </div>
              </div>
              {recurrenceType === 'monthly' && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="weekOfMonth">Settimana del mese</Label>
                    <Select name="weekOfMonth" required defaultValue={task?.recurrence.weekOfMonth?.toString()}>
                      <SelectTrigger><SelectValue placeholder="Seleziona..." /></SelectTrigger>
                      <SelectContent>{weeksOfMonth.map(w => <SelectItem key={w.value} value={w.value.toString()}>{w.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Annulla</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {task ? 'Salva Modifiche' : 'Crea Task Ricorrente'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}


// useSearchParams (link «Rendi ricorrente» da un task) richiede un confine Suspense in Next 14
export default function RecurringTasksPage() {
  return (
    <Suspense fallback={null}>
      <RecurringTasksPageInner />
    </Suspense>
  );
}
