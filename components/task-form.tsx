"use client"

import { selectableClients } from '@/lib/client-archive';
import { isSocialContentActivity } from '@/lib/social-activity'
import NextLink from 'next/link'
import * as React from "react"
import { useForm, useFieldArray } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { format } from "date-fns"
import { it } from "date-fns/locale"
import { CalendarIcon, PlusCircle, Link as LinkIcon, FileText, Check, X, Upload, File as FileIcon, Zap, Trash2, AlertCircle, Plus, Loader2, ChevronDown } from "lucide-react"
import { useRouter } from 'next/navigation';

import { Button } from "@/components/ui/button"
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
    FormDescription,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectSeparator,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard"
import { useFormDraft } from "@/hooks/use-form-draft"
import { useDebounce } from "@/hooks/use-debounce"
import { useLayoutData } from "@/app/(app)/layout-context"
import DatePickerDialog from "@/components/ui/date-picker-dialog"
import { Task, User, allTaskPriorities } from "@/lib/data"
import { FLOW_STATUSES, ARCHIVED_STATUS, ARCHIVE_ACTION_LABEL, PRIORITY_RULES, statusLabel } from "@/lib/task-model"
import { addTask, updateTask, uploadFilesAndGetAttachments } from "@/lib/actions"
import { useToast } from "@/hooks/use-toast"
import { WorkloadSphere } from "@/components/WorkloadSphere"
import { UserWorkloadPreview } from "@/components/UserWorkloadPreview"
import { motion } from "framer-motion"
import { useAuthToken } from "@/hooks/use-auth-token"
import { getAttachmentUrl } from "@/lib/attachment-url"
import { RichTextEditor } from "@/components/ui/rich-text-editor"
import { duplicateFields } from "@/lib/task-people"
import { suggestActivities } from "@/lib/activity-suggest"
import { groupByCategory } from "@/lib/activity-categories"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"

const formSchema = z.object({
    title: z.string().min(2, {
        message: "Il titolo deve essere di almeno 2 caratteri.",
    }),
    description: z.string().optional(),
    status: z.enum(['Da Fare', 'In Lavorazione', 'In Approvazione', 'In Approvazione Cliente', 'Approvato', 'Annullato']),
    priority: z.enum(['Bassa', 'Media', 'Alta', 'Critica']),
    dueDate: z.date().optional(),
    estimatedDuration: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
        message: "Inserisci un numero valido di ore.",
    }),
    clientId: z.string().min(1, "Seleziona un cliente"),
    projectId: z.string().optional(),
    assignedUserId: z.string().optional(),
    assignedUserIds: z.array(z.string()).optional(),
    activityType: z.string().min(1, "Seleziona un'attività"),
    attachments: z.array(z.object({
        url: z.string(), // Removed .url() validation to allow placeholders or local paths
        filename: z.string().optional(),
        documentType: z.string().optional(),
        // Campi interni per il tracking dell'upload — passthrough li preserva invece di stripparli
        _pendingUpload: z.boolean().optional(),
        _fileIndex: z.number().optional(),
    }).passthrough()).optional(),
    dependencies: z.array(z.string()).optional(),
    requiresTwoStepApproval: z.boolean().optional(),
    skipAttachmentOnApproval: z.boolean().optional(),
    sendEmailNotification: z.boolean().optional(),
})

interface TaskFormProps {
    task?: Task | null
    /** Duplica: il modulo parte precompilato da questo task (senza storia) e crea un task nuovo al salvataggio. */
    copyOf?: Task | null
    defaultClientId?: string
    initialDate?: Date
    onSuccess?: () => void
    onCancel?: () => void
}

export default function TaskForm({ task, copyOf, defaultClientId, initialDate, onSuccess, onCancel }: TaskFormProps) {
    // I valori di partenza: il task da modificare, oppure la copia (nuovo task) di un altro
    const seed: Partial<Task> | null = task ?? (copyOf ? duplicateFields(copyOf) : null)
    const { clients, allProjects: projects, users, currentUser, activityTypes, allTasks, calendarActivities, taskPrioritySettings } = useLayoutData()
    const { toast } = useToast()
    const router = useRouter()
    const authToken = useAuthToken()
    const [isLoading, setIsLoading] = React.useState(false)
    const [newAttachmentUrl, setNewAttachmentUrl] = React.useState("")
    const fileInputRef = React.useRef<HTMLInputElement>(null)
    const [pendingFiles, setPendingFiles] = React.useState<{ file: File; url: string }[]>([])
    const [isUploading, setIsUploading] = React.useState(false)
    const [useAutoDueDate, setUseAutoDueDate] = React.useState(!seed && !initialDate) // Auto scadenza per nuovi task
    const [suggestedDuration, setSuggestedDuration] = React.useState<number | null>(null)

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            title: seed?.title || "",
            description: seed?.description || "",
            status: seed?.status ? seed.status : "Da Fare",
            priority: seed?.priority ? seed.priority : "Media",
            dueDate: seed?.dueDate ? new Date(seed.dueDate) : initialDate,
            estimatedDuration: seed?.estimatedDuration?.toString() || "0",
            clientId: seed?.clientId || defaultClientId || "",
            projectId: seed?.projectId || "nessuno",
            assignedUserId: seed?.assignedUserId || "nessuno",
            assignedUserIds: seed?.assignedUserIds || [],
            activityType: seed?.activityType || "",
            attachments: (seed?.attachments || []) as any,
            dependencies: seed?.dependencies || [],
            requiresTwoStepApproval: seed?.requiresTwoStepApproval || false,
            skipAttachmentOnApproval: seed?.skipAttachmentOnApproval || false,
            sendEmailNotification: true, // Default true come richiesto
        },
    })

    /**
     * Rete di sicurezza contro la perdita di lavoro: finché ci sono modifiche
     * non salvate, il browser chiede conferma prima di ricaricare o chiudere.
     *
     * `form.reset()` viene chiamato in fondo a onSubmit, quindi dopo un
     * salvataggio riuscito `isDirty` torna false e la guardia si disarma da
     * sé. Durante il salvataggio `isLoading` la tiene spenta, così il reload
     * che segue un successo non viene intercettato.
     *
     * `pendingFiles` entra nel conto perché sono allegati già caricati ma non
     * ancora associati al task: react-hook-form non li vede, ma perderli è
     * perdere lavoro.
     */
    useUnsavedGuard((form.formState.isDirty || pendingFiles.length > 0) && !isLoading)

    /* ── Bozza in localStorage ──────────────────────────────────────────────
       La guardia qui sopra chiede conferma, ma se si clicca "esci" il lavoro è
       perso comunque, e non copre un crash del browser né la batteria a zero.

       ⚠️ Gli allegati in attesa NON entrano nella bozza. Sono oggetti `File`
       con un url da `URL.createObjectURL()`: non sono serializzabili e quel
       blob muore al reload. Ripristinarli darebbe allegati che puntano al
       nulla — peggio del problema. Si salvano i nomi e si dice quali
       riallegare. */
    const draftKey = currentUser?.id
        ? `task:${currentUser.id}:${task?.id ?? (copyOf ? `copy:${copyOf.id}` : `new:${defaultClientId ?? '-'}`)}`
        : null
    const { draft, save: saveDraft, clear: clearDraft, dismiss: dismissDraft } = useFormDraft<Record<string, any>>(draftKey)
    const [draftRestored, setDraftRestored] = React.useState(false)

    /* ⚠️ In debounce va una STRINGA, non l'oggetto di form.watch().
       useDebounce ha `value` fra le dipendenze del suo effetto, e watch()
       restituisce un oggetto nuovo a ogni render: confrontato per identità
       cambia sempre, l'effetto si riattiva, setDebouncedValue fa ri-renderizzare
       e si ottiene un ciclo infinito ogni 800 ms che scrive su localStorage
       senza sosta. Una stringa si confronta per valore e si ferma quando il
       contenuto è davvero fermo. */
    const watchedJson = JSON.stringify(form.watch())
    const debouncedJson = useDebounce(watchedJson, 800)

    React.useEffect(() => {
        if (!draftKey || isLoading) return
        if (!form.formState.isDirty) return
        const values = form.getValues() as Record<string, any>
        const attachments = (values.attachments ?? []) as any[]
        const dropped = attachments.filter((a) => a?._pendingUpload).map((a) => a?.filename).filter(Boolean)
        saveDraft(
            {
                ...values,
                // Date → ISO: JSON non conserva i tipi, e al ripristino va rivissuta.
                dueDate: values.dueDate instanceof Date ? values.dueDate.toISOString() : values.dueDate,
                attachments: attachments.filter((a) => !a?._pendingUpload),
            },
            dropped.length > 0
                ? [`${dropped.length === 1 ? 'Il file' : 'I file'} ${dropped.join(', ')} ${dropped.length === 1 ? 'va' : 'vanno'} riallegat${dropped.length === 1 ? 'o' : 'i'}: i file non si possono salvare in una bozza.`]
                : undefined
        )
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [debouncedJson, draftKey, isLoading, saveDraft])

    const restoreDraft = () => {
        if (!draft) return
        const v = draft.values
        form.reset({
            ...(form.getValues() as any),
            ...v,
            dueDate: v.dueDate ? new Date(v.dueDate) : undefined,
        }, { keepDefaultValues: true })
        setDraftRestored(true)
        dismissDraft()
        toast({
            title: "Bozza ripresa",
            description: draft.notes?.[0] ?? "Hai ritrovato quello che avevi scritto.",
        })
    }

    const { fields: attachmentFields, append: appendAttachment, remove: removeAttachment } = useFieldArray({
        control: form.control,
        name: "attachments",
    })

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files && files.length > 0) {
            const newFiles = Array.from(files);
            const newPending = newFiles.map(file => ({
                file,
                url: URL.createObjectURL(file)
            }));

            setPendingFiles(prev => [...prev, ...newPending]);

            newPending.forEach(item => {
                appendAttachment({
                    url: item.url,
                    documentType: item.file.type.startsWith('image/') ? 'Image' : 'File',
                    filename: item.file.name,
                    _pendingUpload: true,
                } as any);
            });

            toast({
                title: newFiles.length === 1 ? "File Selezionato" : `${newFiles.length} File Selezionati`,
                description: newFiles.length === 1 
                    ? `Il file ${newFiles[0].name} verrà caricato al salvataggio.`
                    : "I file verranno caricati al salvataggio.",
            });

            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    }

    const handleRemoveAttachment = (index: number) => {
        const att = attachmentFields[index] as any;
        if (att?._pendingUpload) {
            setPendingFiles(prev => prev.filter(p => p.url !== att.url));
        }
        removeAttachment(index);
    }

    const isImage = (url: string, type?: string) => {
        if (type === 'Image') return true;
        return url.match(/\.(jpeg|jpg|gif|png|webp)$/i) != null;
    }

    // Filter projects and tasks based on selected client
    const watchedClientId = form.watch("clientId")
    // Live preview for workload bars
    const watchedDuration = form.watch("estimatedDuration")
    const watchedDueDate  = form.watch("dueDate")

    // Reset form solo quando si passa a modificare un task diverso (edit mode).
    // NON resettare durante la creazione: l'onSnapshot del parent ricostruisce
    // l'oggetto `task` ad ogni aggiornamento Firestore, causando la perdita dei
    // dati non salvati. Usiamo task.id come dipendenza stabile invece di `task`.
    const taskId = task?.id;
    React.useEffect(() => {
        if (!taskId) return; // modalità creazione → non toccare il form
        form.reset({
            title: task!.title || "",
            description: task!.description || "",
            status: task!.status,
            priority: task!.priority,
            dueDate: task!.dueDate ? new Date(task!.dueDate) : undefined,
            estimatedDuration: task!.estimatedDuration?.toString() || "0",
            clientId: task!.clientId || "",
            projectId: task!.projectId || "nessuno",
            assignedUserId: task!.assignedUserId || "nessuno",
            assignedUserIds: task!.assignedUserIds || [],
            activityType: task!.activityType || "",
            attachments: (task!.attachments || []) as any,
            dependencies: task!.dependencies || [],
            requiresTwoStepApproval: task!.requiresTwoStepApproval || false,
            skipAttachmentOnApproval: task!.skipAttachmentOnApproval || false,
            sendEmailNotification: true,
        })
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskId]) // dipendenza stabile: si attiva solo se cambia l'ID del task


    // Sorted clients alphabetically
    const sortedClients = React.useMemo(() => {
        // Gli archiviati non si scelgono più, ma un task di un cliente archiviato deve riaprirsi con il suo cliente.
        return selectableClients(clients, watchedClientId).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }));
    }, [clients, watchedClientId]);

    // Filter activity types based on selected client
    const filteredActivityTypes = React.useMemo(() => {
        let types = [...activityTypes];

        if (watchedClientId) {
            const client = clients.find(c => c.id === watchedClientId);
            // Check if allowedActivityTypeIds exists and is an array
            if (client?.allowedActivityTypeIds && Array.isArray(client.allowedActivityTypeIds)) {
                if (client.allowedActivityTypeIds.length > 0) {
                    types = types.filter(t => client.allowedActivityTypeIds?.includes(t.id));
                } else if (client.allowedActivityTypeIds.length === 0) {
                    // Explicitly empty allowed list means NO activities allowed (if that's the logic intended)
                    // Or, assuming empty array means "no restrictions"? 
                    // The original code implied empty array -> empty list. 
                    // "Explicitly empty allowed list means NO activities allowed"
                    types = [];
                }
            }
            // If property is missing, we assume all activities are allowed (standard behavior)
        }

        return types.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }));
    }, [activityTypes, watchedClientId, clients]);

    const filteredProjects = React.useMemo(() => {
        if (!watchedClientId) return [];
        return projects
            .filter(p => p.clientId === watchedClientId)
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }));
    }, [projects, watchedClientId]);

    const filteredDependencyTasks = React.useMemo(() => {
        if (!watchedClientId) return [];
        return allTasks
            .filter(t =>
                t.clientId === watchedClientId &&
                t.id !== task?.id && // Exclude self
                t.status !== 'Approvato' &&
                t.status !== 'Annullato'
            )
            .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'it', { sensitivity: 'base' }));
    }, [allTasks, watchedClientId, task?.id]);

    // Tipi di attività suggeriti dal titolo e dai task già fatti (in cima al menu e come scorciatoie sotto il campo)
    const watchedTitleForActivity = useDebounce(form.watch("title") || '', 250)
    const suggestedActivities = React.useMemo(
        () => suggestActivities({ title: watchedTitleForActivity, clientId: watchedClientId, tasks: allTasks, available: filteredActivityTypes.map((t) => t.name) }),
        [watchedTitleForActivity, watchedClientId, allTasks, filteredActivityTypes],
    )
    const [activityOpen, setActivityOpen] = React.useState(false)

    //  AI: Calcola tempo suggerito basato su task simili (stesso tipo attività e cliente)
    const watchedActivityType = form.watch("activityType")
    const watchedPriority = form.watch("priority")

    React.useEffect(() => {
        if (!watchedActivityType || !watchedClientId || task) {
            setSuggestedDuration(null);
            return;
        }

        // Trova task completati con stesso tipo attività e cliente
        const similarTasks = allTasks.filter(t =>
            t.activityType === watchedActivityType &&
            t.clientId === watchedClientId &&
            t.status === 'Approvato' &&
            t.timeSpent && t.timeSpent > 0
        );

        if (similarTasks.length >= 1) {
            // Calcola media del tempo effettivo (in minuti)
            const avgTimeSpent = similarTasks.reduce((sum, t) => sum + (t.timeSpent || 0), 0) / similarTasks.length;
            // Converti da secondi a minuti
            const avgMinutes = Math.round(avgTimeSpent / 60);
            setSuggestedDuration(avgMinutes);
        } else {
            // Se non ci sono task simili con stesso cliente, prova solo per tipo attività
            const typeOnlyTasks = allTasks.filter(t =>
                t.activityType === watchedActivityType &&
                t.status === 'Approvato' &&
                t.timeSpent && t.timeSpent > 0
            );
            if (typeOnlyTasks.length >= 1) {
                const avgTimeSpent = typeOnlyTasks.reduce((sum, t) => sum + (t.timeSpent || 0), 0) / typeOnlyTasks.length;
                const avgMinutes = Math.round(avgTimeSpent / 60);
                setSuggestedDuration(avgMinutes);
            } else {
                setSuggestedDuration(null);
            }
        }
    }, [watchedActivityType, watchedClientId, allTasks, task]);

    //  Calcola scadenza automatica basata su priorità
    React.useEffect(() => {
        if (!task && useAutoDueDate && taskPrioritySettings && watchedPriority) {
            const daysToAdd = taskPrioritySettings[watchedPriority] || 7;
            const newDueDate = new Date();
            newDueDate.setDate(newDueDate.getDate() + daysToAdd);
            form.setValue('dueDate', newDueDate);
        }
    }, [watchedPriority, useAutoDueDate, taskPrioritySettings, task, form]);


    const handleAddAttachment = () => {
        if (!newAttachmentUrl) return;
        try {
            // Basic URL validation
            new URL(newAttachmentUrl);
            appendAttachment({ url: newAttachmentUrl, documentType: 'Link', filename: '' });
            setNewAttachmentUrl("");
        } catch (e) {
            toast({
                title: "URL non valido",
                description: "Inserisci un URL valido (es. https://example.com)",
                variant: "destructive"
            })
        }
    }

    async function onSubmit(values: z.infer<typeof formSchema>) {
        if (!currentUser) return;
        setIsLoading(true)

        try {
            // Upload pending files to Firebase Storage
            let finalAttachments = [...(values.attachments || [])];

            if (pendingFiles.length > 0) {
                setIsUploading(true);
                toast({
                    title: "Caricamento file...",
                    description: `Caricamento di ${pendingFiles.length} file in corso...`,
                });

                try {
                    const uploadedAttachments = await uploadFilesAndGetAttachments(
                        pendingFiles.map(p => p.file),
                        `tasks/${values.clientId}`,
                        currentUser.id
                    );

                    // Replace pending attachments with uploaded ones
                    finalAttachments = finalAttachments.map((att: any) => {
                        if (att._pendingUpload) {
                            const pendingIndex = pendingFiles.findIndex(p => p.url === att.url);
                            if (pendingIndex !== -1 && pendingIndex < uploadedAttachments.length) {
                                const uploaded = uploadedAttachments[pendingIndex];
                                return {
                                    url: uploaded.url,
                                    filename: uploaded.filename,
                                    type: uploaded.type,
                                    size: uploaded.size,
                                    documentType: att.documentType === 'Image' ? 'Image' : 'File',
                                    date: uploaded.date,
                                    userId: uploaded.userId,
                                };
                            }
                        }
                        return att;
                    });

                    // Clean up any remaining pending markers
                    finalAttachments = finalAttachments.filter((att: any) => !att._pendingUpload);

                } catch (uploadError) {
                    console.error('Error uploading files:', uploadError);
                    toast({
                        title: "Errore caricamento file",
                        description: "Non è stato possibile caricare alcuni file. Riprova.",
                        variant: "destructive"
                    });
                    setIsLoading(false);
                    setIsUploading(false);
                    return;
                }
                setIsUploading(false);
            }

            // Clean attachments from internal markers before saving
            const cleanedAttachments = finalAttachments.map((att: any) => {
                const { _pendingUpload, _fileIndex, ...clean } = att;
                return clean;
            });

            //  Rimuovi allegati con blob: URL — sono temporanei e non accessibili ad altri utenti.
            // Questo può succedere se l'utente ha aggiunto un file ma non è stato caricato correttamente.
            const invalidBlobs = cleanedAttachments.filter((att: any) => att.url?.startsWith('blob:'));
            const validAttachments = cleanedAttachments.filter((att: any) => !att.url?.startsWith('blob:'));

            if (invalidBlobs.length > 0) {
                toast({
                    title: ` ${invalidBlobs.length} file non caricato`,
                    description: 'Alcuni file non erano stati caricati correttamente e sono stati rimossi. Aggiungili di nuovo.',
                    variant: 'destructive',
                });
            }

            const taskData: any = {
                title: values.title,
                description: values.description,
                status: values.status,
                priority: values.priority,
                dueDate: values.dueDate ? values.dueDate.toISOString() : undefined,
                estimatedDuration: Number(values.estimatedDuration),
                clientId: values.clientId,
                projectId: values.projectId === "nessuno" ? undefined : values.projectId,
                assignedUserId: values.assignedUserId === "nessuno" ? undefined : values.assignedUserId,
                assignedUserIds: (values.assignedUserIds || []).filter((id) => id && id !== values.assignedUserId),
                activityType: values.activityType,
                attachments: validAttachments,
                dependencies: values.dependencies,
                requiresTwoStepApproval: values.requiresTwoStepApproval,
                skipAttachmentOnApproval: values.skipAttachmentOnApproval,
            }

            if (task) {
                await updateTask(task.id, taskData, currentUser.id)
                toast({ title: "Task aggiornato", description: "Le modifiche sono state salvate." })
            } else {
                await addTask(taskData, currentUser.id)
                toast({ title: "Task creato", description: "Il nuovo task è stato aggiunto." })
            }

            // Reset state
            setPendingFiles([]);
            form.reset()
            clearDraft()   // il task è salvato: la bozza non serve più
            onSuccess?.()
        } catch (error) {
            console.error(error)
            toast({
                title: "Errore",
                description: "Si è verificato un errore durante il salvataggio.",
                variant: "destructive"
            })
        } finally {
            setIsLoading(false)
            setIsUploading(false)
        }
    }

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4 max-h-[80vh] overflow-y-auto pr-4">
                {/* Propone la bozza, non la impone: su un task esistente
                    sovrascrivere in silenzio i valori del server con una bozza
                    di tre giorni prima sarebbe peggio del problema. */}
                {draft && !draftRestored && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-foreground">
                                Hai una bozza non salvata
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Da {new Date(draft.savedAt).toLocaleString('it-IT', {
                                    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                                })}
                                {draft.notes?.[0] ? ` — ${draft.notes[0]}` : ''}
                            </p>
                        </div>
                        <div className="flex gap-2">
                            <Button type="button" size="sm" onClick={restoreDraft}>
                                Riprendi
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={clearDraft}>
                                Scarta
                            </Button>
                        </div>
                    </div>
                )}
                {task && (
                    <div className="flex justify-end mb-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="bg-yellow-50 border-yellow-200 hover:bg-yellow-100 hover:text-yellow-700 text-yellow-600"
                            onClick={() => router.push(`/focus/${task.id}`)}
                        >
                            <Zap className="h-4 w-4 mr-2" /> Focus Mode
                        </Button>
                    </div>
                )}
                <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Titolo</FormLabel>
                            <FormControl>
                                <Input className="rounded-full" placeholder="Titolo del task" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                        <FormItem>
                            <div className="flex justify-between items-center">
                                <FormLabel>Descrizione</FormLabel>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 text-xs text-purple-600 hover:text-purple-700 hover:bg-purple-50"
                                    onClick={() => {
                                        const current = form.getValues('description') || '';
                                        const suggestion = '<p><strong> Suggerimento AI:</strong></p><ul><li>Obiettivo: </li><li>Passaggi: </li><li>Scadenza: </li></ul>';
                                        form.setValue('description', current + (current ? '<br/>' : '') + suggestion);
                                        toast({ title: "AI Assist", description: "Suggerimento generato!" });
                                    }}
                                >
                                     AI Assist
                                </Button>
                            </div>
                            <FormControl>
                                <RichTextEditor value={field.value || ''} onChange={field.onChange} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />

                <div className="grid grid-cols-2 gap-4">
                    <FormField
                        control={form.control}
                        name="clientId"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Cliente</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl>
                                        <SelectTrigger className="rounded-full">
                                            <SelectValue placeholder="Seleziona un cliente" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {sortedClients.map((client) => (
                                            <SelectItem key={client.id} value={client.id}>
                                                {client.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="projectId"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Progetto</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value} disabled={!watchedClientId}>
                                    <FormControl>
                                        <SelectTrigger className="rounded-full">
                                            <SelectValue placeholder="Nessun progetto" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        <SelectItem value="nessuno">Nessun progetto</SelectItem>
                                        {filteredProjects.map((project) => (
                                            <SelectItem key={project.id} value={project.id}>
                                                {project.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <FormField
                        control={form.control}
                        name="priority"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Priorità</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl>
                                        <SelectTrigger className="rounded-full">
                                            <SelectValue placeholder="Seleziona una priorità" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {allTaskPriorities.map((priority) => (
                                            <SelectItem key={priority} value={priority}>
                                                {priority}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {/* Quando usare ogni priorità: la regola della priorità scelta, in una riga */}
                                <p className="text-xs text-muted-foreground">{PRIORITY_RULES[field.value as keyof typeof PRIORITY_RULES]}</p>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="status"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Stato</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl>
                                        <SelectTrigger className="rounded-full">
                                            <SelectValue placeholder="Seleziona stato" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {FLOW_STATUSES.map((status) => (
                                            <SelectItem key={status} value={status}>
                                                {statusLabel(status)}
                                            </SelectItem>
                                        ))}
                                        {/* L'archivio non è uno dei cinque stati: sta a parte, come azione */}
                                        <SelectSeparator />
                                        <SelectItem value={ARCHIVED_STATUS}>
                                            {field.value === ARCHIVED_STATUS ? statusLabel(ARCHIVED_STATUS) : ARCHIVE_ACTION_LABEL}
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <FormField
                        control={form.control}
                        name="dueDate"
                        render={({ field }) => {
                            return (
                                <FormItem className="flex flex-col">
                                    <FormLabel>Data Scadenza</FormLabel>
                                    <FormControl>
                                        <DatePickerDialog
                                            value={field.value}
                                            onChange={(date) => {
                                                field.onChange(date);
                                                if (date) setUseAutoDueDate(false);
                                            }}
                                            label="Seleziona Data"
                                            minDate={new Date("1900-01-01")}
                                        />
                                    </FormControl>
                                    {!task && (
                                        <div className="flex items-center gap-2 mt-1">
                                            <Checkbox
                                                id="useAutoDueDate"
                                                checked={useAutoDueDate}
                                                onCheckedChange={(checked) => {
                                                    setUseAutoDueDate(!!checked);
                                                    if (!checked) {
                                                        form.setValue('dueDate', undefined);
                                                    }
                                                }}
                                            />
                                            <label htmlFor="useAutoDueDate" className="text-xs text-muted-foreground cursor-pointer">
                                                Auto ({taskPrioritySettings?.[watchedPriority] || 7} giorni per priorità {watchedPriority})
                                            </label>
                                        </div>
                                    )}
                                    <FormMessage />
                                </FormItem>
                            );
                        }}
                    />

                    <FormField
                        control={form.control}
                        name="estimatedDuration"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel className="flex items-center gap-2">
                                    Durata Stimata (min)
                                    {suggestedDuration && (
                                        <Badge variant="secondary" className="text-xs bg-primary/20 text-primary border-primary/30">
                                            <Zap className="h-3 w-3 mr-1" />
                                            AI: ~{suggestedDuration} min
                                        </Badge>
                                    )}
                                </FormLabel>
                                <div className="flex gap-2">
                                    <FormControl>
                                        <Input type="number" step="0.5" min="0" className="rounded-full flex-1" {...field} />
                                    </FormControl>
                                    {suggestedDuration && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="rounded-full text-primary border-primary/30 hover:bg-primary/10"
                                            onClick={() => form.setValue('estimatedDuration', suggestedDuration.toString())}
                                        >
                                            <Zap className="h-4 w-4 mr-1" />
                                            Usa
                                        </Button>
                                    )}
                                </div>
                                {suggestedDuration && (
                                    <FormDescription className="text-xs text-primary">
                                         Suggerito in base a task simili completati
                                    </FormDescription>
                                )}
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <FormField
                        control={form.control}
                        name="activityType"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tipo di Attività</FormLabel>
                                <Popover open={activityOpen} onOpenChange={setActivityOpen}>
                                    <PopoverTrigger asChild>
                                        <FormControl>
                                            <Button type="button" variant="outline" role="combobox" aria-expanded={activityOpen} disabled={!watchedClientId}
                                                className={cn("w-full justify-between rounded-full font-normal", !field.value && "text-muted-foreground")}>
                                                <span className="truncate">{field.value || (!watchedClientId ? "Seleziona prima un cliente" : "Scrivi o scegli un'attività")}</span>
                                                <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden />
                                            </Button>
                                        </FormControl>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start">
                                        <Command>
                                            <CommandInput placeholder="Scrivi per cercare (es. banner, articolo, video)…" />
                                            <CommandList className="max-h-[300px]">
                                                <CommandEmpty>{watchedClientId ? "Nessuna attività con questo nome" : "Seleziona un cliente"}</CommandEmpty>
                                                {suggestedActivities.length > 0 && (
                                                    <CommandGroup heading="Suggerite per questo task">
                                                        {suggestedActivities.map((name) => (
                                                            <CommandItem key={`s-${name}`} value={`suggerita ${name}`} onSelect={() => { field.onChange(name); setActivityOpen(false) }}>
                                                                <Zap className="mr-2 h-3.5 w-3.5 text-amber-500" aria-hidden />{name}
                                                                {field.value === name && <Check className="ml-auto h-4 w-4" aria-hidden />}
                                                            </CommandItem>
                                                        ))}
                                                    </CommandGroup>
                                                )}
                                                {groupByCategory(filteredActivityTypes).map((g) => (
                                                    <CommandGroup key={g.category} heading={g.category}>
                                                        {g.items.map((type) => (
                                                            <CommandItem key={type.name} value={`${type.name} ${g.category}`} onSelect={() => { field.onChange(type.name); setActivityOpen(false) }}>
                                                                {type.name}
                                                                {field.value === type.name && <Check className="ml-auto h-4 w-4" aria-hidden />}
                                                            </CommandItem>
                                                        ))}
                                                    </CommandGroup>
                                                ))}
                                            </CommandList>
                                        </Command>
                                    </PopoverContent>
                                </Popover>
                                {!field.value && suggestedActivities.length > 0 && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                        <span className="text-xs text-muted-foreground">Suggerite:</span>
                                        {suggestedActivities.map((name) => (
                                            <button key={name} type="button" onClick={() => field.onChange(name)}
                                                className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs hover:border-foreground">
                                                {name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {/* Task social creato a mano: il suo posto è il Piano editoriale, da cui nascono i task di produzione */}
                                {!task?.id && !task?.editorialContentId && watchedClientId && isSocialContentActivity(field.value) && (
                                    <p className="text-xs text-muted-foreground mt-1.5">
                                        È un contenuto social? Crealo nel{' '}
                                        <NextLink href={`/clients/${watchedClientId}/editorial-plan`} className="underline font-medium text-foreground">
                                            Piano editoriale
                                        </NextLink>
                                        : avrà data di uscita, canali e approvazione cliente, e i task di produzione nascono da lì.
                                    </p>
                                )}
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    <FormField
                        control={form.control}
                        name="assignedUserId"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Assegna a</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl>
                                        <SelectTrigger className="rounded-full">
                                            <SelectValue placeholder="Seleziona un utente" />
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        <SelectItem value="nessuno">Nessuno</SelectItem>
                                        {[...users].filter(u => u.role !== 'Cliente' || u.id === field.value).sort((a, b) => (a.name || "").localeCompare(b.name || "", "it")).map((user: User) => (
                                            <SelectItem key={user.id} value={user.id}>
                                                {user.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>

                                <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>

                {/* «Con chi» (altre persone sul task) non si mostra più nel modulo: un task ha un assegnatario.
                    Il campo assignedUserIds resta nei dati per i task che già lo avevano. */}

                {/* ─── Workload 3-day + week/month — full width ─── */}
                <UserWorkloadPreview
                    userId={form.watch("assignedUserId")}
                    selectedDate={watchedDueDate || new Date()}
                    previewHours={Math.max(0, (parseFloat(watchedDuration) || 0) / 60)}
                    excludeTaskId={task?.id}
                    allTasks={allTasks}
                    calendarActivities={calendarActivities}
                />

                <div className="space-y-2 pt-4 border-t">
                    <FormLabel className="text-base font-semibold">Allegati</FormLabel>
                    <div className="flex gap-2">
                        <Input
                            value={newAttachmentUrl}
                            onChange={(e) => setNewAttachmentUrl(e.target.value)}
                            placeholder="Incolla un link qui..."
                            className="rounded-full flex-1"
                        />
                        <Button type="button" onClick={handleAddAttachment} className="rounded-full">
                            <PlusCircle className="h-4 w-4 mr-2" />
                            Link
                        </Button>
                        <Input
                            type="file"
                            className="hidden"
                            ref={fileInputRef}
                            onChange={handleFileUpload}
                            multiple
                        />
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => fileInputRef.current?.click()}
                            className="rounded-full"
                        >
                            <Upload className="h-4 w-4 mr-2" />
                            Carica File
                        </Button>
                    </div>
                    <div className="space-y-2">
                        {attachmentFields.map((field, index) => {
                            const attachment = field as any;
                            const isImg = isImage(attachment.url, attachment.documentType);

                            return (
                                <div key={field.id} className="flex items-center justify-between p-2 bg-secondary rounded-md">
                                    <div className="flex items-center gap-3 overflow-hidden">
                                        {isImg && !attachment.url?.startsWith('blob:') ? (
                                            <div className="h-10 w-10 flex-shrink-0 rounded-md overflow-hidden bg-background border">
                                                <img src={getAttachmentUrl(attachment.url, authToken)} alt="anteprima" className="h-full w-full object-cover" />
                                            </div>
                                        ) : (
                                            attachment.documentType === 'File' ? <FileIcon className="h-4 w-4 flex-shrink-0" /> : <LinkIcon className="h-4 w-4 flex-shrink-0" />
                                        )}

                                        {attachment.url?.startsWith('blob:') ? (
                                            <span className="text-sm text-amber-500 truncate flex items-center gap-1">
                                                 File non disponibile — carica di nuovo
                                            </span>
                                        ) : (
                                            <a href={getAttachmentUrl(attachment.url, authToken)} target="_blank" rel="noopener noreferrer" className="text-sm truncate hover:underline underline-offset-4 decoration-primary">
                                                {attachment.filename || attachment.url}
                                            </a>
                                        )}
                                    </div>
                                    <Button type="button" variant="ghost" size="sm" onClick={() => handleRemoveAttachment(index)}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            )
                        })}
                    </div>
                </div>

                <div className="space-y-2 pt-4 border-t">
                    <FormLabel className="text-base font-semibold flex items-center gap-2">
                        <LinkIcon className="h-4 w-4" /> Dipendenze
                    </FormLabel>
                    <p className="text-sm text-muted-foreground">Seleziona i task che devono essere completati prima di questo.</p>

                    <ScrollArea className="h-40 w-full rounded-md border p-2">
                        {filteredDependencyTasks.length > 0 ? (
                            <div className="space-y-2">
                                {filteredDependencyTasks.map(depTask => (
                                    <FormField
                                        key={depTask.id}
                                        control={form.control}
                                        name="dependencies"
                                        render={({ field }) => {
                                            return (
                                                <FormItem
                                                    key={depTask.id}
                                                    className="flex flex-row items-start space-x-3 space-y-0"
                                                >
                                                    <FormControl>
                                                        <Checkbox
                                                            checked={field.value?.includes(depTask.id)}
                                                            onCheckedChange={(checked) => {
                                                                return checked
                                                                    ? field.onChange([...(field.value || []), depTask.id])
                                                                    : field.onChange(
                                                                        field.value?.filter(
                                                                            (value) => value !== depTask.id
                                                                        )
                                                                    )
                                                            }}
                                                        />
                                                    </FormControl>
                                                    <FormLabel className="font-normal flex items-center justify-between w-full">
                                                        <span>{depTask.title}</span>
                                                        <Badge variant="secondary" className="text-xs">{statusLabel(depTask.status)}</Badge>
                                                    </FormLabel>
                                                </FormItem>
                                            )
                                        }}
                                    />
                                ))}
                            </div>
                        ) : (
                            <p className="text-center text-muted-foreground p-4">Nessun altro task disponibile per questo cliente.</p>
                        )}
                    </ScrollArea>
                </div>

                <div className="space-y-4 pt-4 border-t">
                    <FormLabel className="text-base font-semibold">Opzioni di Approvazione</FormLabel>
                    <FormField
                        control={form.control}
                        name="requiresTwoStepApproval"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                <FormControl>
                                    <Checkbox
                                        checked={field.value}
                                        onCheckedChange={field.onChange}
                                    />
                                </FormControl>
                                <FormLabel className="text-sm font-normal">
                                    Richiedi Approvazione a 2 Livelli
                                </FormLabel>
                            </FormItem>
                        )}
                    />
                    {currentUser?.role === 'Amministratore' && (
                        <FormField
                            control={form.control}
                            name="skipAttachmentOnApproval"
                            render={({ field }) => (
                                <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                    <FormControl>
                                        <Checkbox
                                            checked={field.value}
                                            onCheckedChange={field.onChange}
                                        />
                                    </FormControl>
                                    <FormLabel className="text-sm font-normal text-muted-foreground">
                                        Salta allegato in approvazione (solo admin)
                                    </FormLabel>
                                </FormItem>
                            )}
                        />
                    )}
                </div>

                <div className="space-y-4 pt-4 border-t">
                    <FormLabel className="text-base font-semibold">Notifiche</FormLabel>
                    <FormField
                        control={form.control}
                        name="sendEmailNotification"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                <FormControl>
                                    <Checkbox
                                        checked={field.value}
                                        onCheckedChange={field.onChange}
                                    />
                                </FormControl>
                                <FormLabel className="text-sm font-normal">
                                    Invia notifica email all'utente assegnato
                                </FormLabel>
                            </FormItem>
                        )}
                    />
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 pt-4">
                    {onCancel && (
                        <Button type="button" variant="ghost" onClick={onCancel} disabled={isLoading} className="rounded-full hover:bg-accent hover:text-accent-foreground">
                            Annulla
                        </Button>
                    )}
                    <Button type="submit" disabled={isLoading || isUploading} className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 gap-2">
                        {(isLoading || isUploading) && <Loader2 className="h-4 w-4 animate-spin" />}
                        {isUploading ? "Caricamento file..." : isLoading ? "Salvataggio..." : (task ? "Salva Modifiche" : copyOf ? "Crea la copia" : "Crea Task")}
                    </Button>
                </div>
            </form>
        </Form>
    )
}
