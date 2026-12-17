import { selectableClients } from '@/lib/client-archive';
import React, { useState, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { X, Check, ChevronsUpDown } from 'lucide-react';
import { Client, User } from '@/lib/data';
// Remove complex UI imports to simplify debugging and fix crash

import { useLayoutData } from '@/app/(app)/layout-context';
import { useSharedCalendars } from '@/hooks/useSharedCalendars';
import { addCalendarActivity, updateCalendarActivity } from '@/lib/actions';
import { useToast } from '@/hooks/use-toast';
import { CalendarActivity } from '@/lib/data';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { UserWorkloadPreview } from '@/components/UserWorkloadPreview';
import { activityPeople, isAllDay, peopleFields, resourceConflicts } from '@/lib/activity-people';
import { dayLoadHours } from '@/lib/calendario';
import { MAX_PALETTE, DEFAULT_PALETTE, isDefaultPalette, normalizePalette, userPalette } from '@/lib/palette';
import { updateUser } from '@/lib/actions';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getInitials, getUserAvatar } from '@/lib/utils';
import { addDays, differenceInCalendarDays } from 'date-fns';

const ClientMultiSelect = ({ value = [], onChange, clients }: { value?: string[]; onChange: (value: string[]) => void; clients: Client[] }) => {
    const [open, setOpen] = useState(false);

    // Sort clients alphabetically
    const sortedClients = selectableClients(clients, ...(value || [])).sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }),
    );

    const toggleClient = (clientId: string) => {
        const current = value || [];
        let newValue;
        if (current.includes(clientId)) {
            newValue = current.filter((id) => id !== clientId);
        } else {
            newValue = [...current, clientId];
        }

        // Update state in next tick to avoid potential synchronous loops in RHF
        setTimeout(() => onChange(newValue), 0);
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between h-auto min-h-10 py-2 px-3 text-left font-normal bg-background"
                >
                    <div className="flex flex-wrap gap-1">
                        {value && value.length > 0 ? (
                            value.map((id) => {
                                const client = clients.find((c) => c.id === id);
                                return (
                                    <Badge key={id} variant="secondary" className="mr-1 mb-1">
                                        {client?.name || id}
                                    </Badge>
                                );
                            })
                        ) : (
                            <span className="text-muted-foreground">Seleziona clienti...</span>
                        )}
                    </div>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[400px] p-0" align="start">
                <Command>
                    <CommandInput placeholder="Cerca cliente..." />
                    <CommandList>
                        <CommandEmpty>Nessun cliente trovato.</CommandEmpty>
                        <CommandGroup className="max-h-[200px] overflow-auto">
                            {sortedClients.map((client) => {
                                const isSelected = value?.includes(client.id);
                                return (
                                    <CommandItem
                                        key={client.id}
                                        value={client.name || client.id}
                                        onSelect={() => toggleClient(client.id)}
                                        className="cursor-pointer"
                                    >
                                        <div
                                            className={cn(
                                                'mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary',
                                                isSelected ? 'bg-primary text-primary-foreground' : 'opacity-50 [&_svg]:invisible',
                                            )}
                                        >
                                            <Check className={cn('h-4 w-4', isSelected ? 'opacity-100' : 'opacity-0')} />
                                        </div>
                                        <span>{client.name}</span>
                                    </CommandItem>
                                );
                            })}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

/** «Chi»: tendina con ricerca, più persone, i nomi scelti come badge (la prima è la referente). */
const PeopleMultiSelect = ({ value = [], onChange, users }: { value?: string[]; onChange: (v: string[]) => void; users: User[] }) => {
    const [open, setOpen] = useState(false);
    const toggle = (id: string) => {
        const cur = value || [];
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        setTimeout(() => onChange(next), 0);
    };
    const avatar = (u: User, size = 'h-5 w-5') => (
        <Avatar className={size}>
            <AvatarImage src={getUserAvatar(u)} alt="" />
            <AvatarFallback className="text-[9px]">{getInitials(u.name || '?')}</AvatarFallback>
        </Avatar>
    );
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between h-auto min-h-10 py-1.5 px-3 text-left font-normal bg-background"
                >
                    <div className="flex flex-wrap gap-1">
                        {value && value.length > 0 ? (
                            value.map((id, i) => {
                                const u = users.find((x) => x.id === id);
                                return (
                                    <Badge key={id} variant="secondary" className="gap-1.5 pl-0.5 pr-2 font-medium">
                                        {u && avatar(u)}
                                        {u?.name || id}
                                        {i === 0 && value.length > 1 && <span className="text-[10px] font-normal opacity-70">referente</span>}
                                        <span
                                            role="button"
                                            aria-label={`Togli ${u?.name ?? ''}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                toggle(id);
                                            }}
                                            className="ml-0.5 rounded-full hover:bg-black/10"
                                        >
                                            <X className="h-3 w-3" />
                                        </span>
                                    </Badge>
                                );
                            })
                        ) : (
                            <span className="text-muted-foreground">Scegli chi partecipa…</span>
                        )}
                    </div>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[360px] p-0" align="start">
                <Command>
                    <CommandInput placeholder="Cerca persona…" />
                    <CommandList>
                        <CommandEmpty>Nessuno con questo nome.</CommandEmpty>
                        <CommandGroup className="max-h-[240px] overflow-auto">
                            {users.map((u) => {
                                const on = value?.includes(u.id);
                                return (
                                    <CommandItem key={u.id} value={u.name || u.id} onSelect={() => toggle(u.id)} className="cursor-pointer gap-2">
                                        <div
                                            className={cn(
                                                'flex h-4 w-4 items-center justify-center rounded-sm border border-primary',
                                                on ? 'bg-primary text-primary-foreground' : 'opacity-50 [&_svg]:invisible',
                                            )}
                                        >
                                            <Check className="h-4 w-4" />
                                        </div>
                                        {avatar(u, 'h-6 w-6')}
                                        <span>{u.name}</span>
                                        <span className="ml-auto text-xs text-muted-foreground">{u.role}</span>
                                    </CommandItem>
                                );
                            })}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};

const formSchema = z
    .object({
        presetId: z.string().optional(),
        calendarId: z.string().optional(),
        resource: z.string().optional(),
        title: z.string().min(1, 'Il titolo è obbligatorio'),
        userIds: z.array(z.string()).min(1, 'Scegli almeno una persona'),
        allDay: z.boolean().optional(),
        clientIds: z.array(z.string()).optional(),
        startDate: z.string().min(1, 'Data inizio richiesta'),
        startTime: z.string().min(1, 'Ora inizio richiesta'),
        endDate: z.string().min(1, 'Data fine richiesta'),
        endTime: z.string().min(1, 'Ora fine richiesta'),
        color: z.string().optional(),
        notes: z.string().optional(),
    })
    .superRefine((data, ctx) => {
        // Cross-field validation: endDate+endTime must be strictly after startDate+startTime
        if (data.allDay) return; // tutto il giorno: le ore le mettiamo noi
        if (data.startDate && data.startTime && data.endDate && data.endTime) {
            const start = new Date(`${data.startDate}T${data.startTime}`);
            const end = new Date(`${data.endDate}T${data.endTime}`);
            if (end <= start) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "L'ora di fine deve essere successiva all'ora di inizio",
                    path: ['endTime'],
                });
            }
        }
    });

interface CalendarActivityFormProps {
    activity?: CalendarActivity | null;
    /** Duplica: il modulo parte precompilato da questa attività e al salvataggio ne crea una nuova. */
    copyFrom?: CalendarActivity | null;
    initialDate?: Date;
    /** Calendario condiviso preselezionato (es. da «Nuova attività» nella pagina del calendario Shooting). */
    defaultCalendarId?: string;
    onSuccess?: () => void;
    onCancel?: () => void;
}

export function CalendarActivityForm({ activity, copyFrom, initialDate, defaultCalendarId, onSuccess, onCancel }: CalendarActivityFormProps) {
    const { users, clients, calendarActivityPresets, refetchData, currentUser, allTasks, calendarActivities } = useLayoutData();
    const [titleFocus, setTitleFocus] = useState(false);
    // Palette personale (lib/palette.ts): quella dell'utente, con una copia locale perché il profilo arrivi anche dopo
    const [paletteOverride, setPaletteOverride] = useState<string[] | null>(null);
    const palette = paletteOverride ?? userPalette(currentUser);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [paletteDraft, setPaletteDraft] = useState<string[]>([]);
    const [paletteSaving, setPaletteSaving] = useState(false);
    const savePalette = async (colors: string[]) => {
        if (!currentUser) return;
        const clean = normalizePalette(colors);
        setPaletteSaving(true);
        try {
            await updateUser(currentUser.id, { colorPalette: clean });
            setPaletteOverride(clean.length > 0 ? clean : DEFAULT_PALETTE.map((c) => c.toLowerCase()));
            setPaletteOpen(false);
            toast({ title: clean.length > 0 ? 'Palette salvata' : 'Palette di base ripristinata' });
        } catch {
            toast({ title: 'Non sono riuscito a salvare la palette', variant: 'destructive' });
        } finally {
            setPaletteSaving(false);
        }
    };
    const { calendars: sharedCalendars } = useSharedCalendars();
    const { toast } = useToast();

    // Initial values - supporta sia startTime/endTime che start/end (legacy)
    const src = activity ?? copyFrom ?? null;
    const activityStart = src?.startTime || src?.start;
    const activityEnd = src?.endTime || src?.end;

    const defaultValues = src
        ? {
              presetId: src.presetId || '',
              calendarId: src.calendarId || 'personale',
              resource: src.resource || '',
              title: src.title,
              userIds: activityPeople(src),
              allDay: isAllDay(activityStart, activityEnd),
              clientIds: src.clientIds || (src.clientId ? [src.clientId] : []),
              startDate: activityStart ? format(new Date(activityStart), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
              startTime: activityStart ? format(new Date(activityStart), 'HH:mm') : '09:00',
              endDate: activityEnd ? format(new Date(activityEnd), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
              endTime: activityEnd ? format(new Date(activityEnd), 'HH:mm') : '10:00',
              color: src.color || '#FBBF24',
              notes: src.description || src.notes || '',
          }
        : {
              presetId: '',
              calendarId: defaultCalendarId || 'personale',
              resource: '',
              title: '',
              userIds: currentUser && currentUser.role !== 'Cliente' ? [currentUser.id] : [],
              allDay: false,
              clientIds: [],
              startDate: format(initialDate || new Date(), 'yyyy-MM-dd'),
              startTime: '09:00',
              endDate: format(initialDate || new Date(), 'yyyy-MM-dd'),
              endTime: '10:00',
              color: '#FBBF24',
              notes: '',
          };

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues,
    });

    const watchedUserIds = form.watch('userIds');
    const watchedAllDay = form.watch('allDay');
    const watchedCalendarId = form.watch('calendarId');
    /** Il calendario «personale» porta il nome di chi è scelto in «Chi»: «Personale di Giada», «di Giada e Valeria». */
    const personalLabel = React.useMemo(() => {
        const names = (watchedUserIds || []).map((id) => users.find((u) => u.id === id)?.name?.split(' ')[0]).filter(Boolean) as string[];
        if (names.length === 0) return 'Personale (la vede chi ci lavora)';
        if (names.length <= 2) return `Personale di ${names.join(' e ')}`;
        return `Personale di ${names.slice(0, 2).join(', ')} e altri ${names.length - 2}`;
    }, [watchedUserIds, users]);
    // Se l'elenco delle persone non è ancora arrivato (o manca chi sta scrivendo, visto su Safari), chi scrive c'è sempre:
    // nel campo «Chi» compare il suo nome invece del codice.
    const staffUsers = React.useMemo(() => {
        const list = users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo');
        if (currentUser && currentUser.role !== 'Cliente' && !list.some((u) => u.id === currentUser.id)) list.push(currentUser);
        return list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }));
    }, [users, currentUser]);
    /** Cambiando la data di inizio, la fine la segue (stessa distanza di prima): niente «fine prima dell'inizio». */
    const onStartDateChange = (next: string) => {
        const prevStart = form.getValues('startDate');
        const prevEnd = form.getValues('endDate');
        form.setValue('startDate', next);
        if (!next) return;
        const gap = prevStart && prevEnd ? Math.max(0, differenceInCalendarDays(new Date(prevEnd), new Date(prevStart))) : 0;
        form.setValue('endDate', format(addDays(new Date(next), gap), 'yyyy-MM-dd'));
    };
    /** Durata al volo: fine = inizio + minuti. */
    const setDuration = (minutes: number) => {
        const d = form.getValues('startDate');
        const t = form.getValues('startTime') || '09:00';
        if (!d) return;
        const end = new Date(`${d}T${t}`);
        end.setMinutes(end.getMinutes() + minutes);
        form.setValue('endDate', format(end, 'yyyy-MM-dd'));
        form.setValue('endTime', format(end, 'HH:mm'), { shouldValidate: true });
        form.setValue('allDay', false);
    };
    const watchedStartDate = form.watch('startDate');
    const watchedStartTime = form.watch('startTime');
    const watchedEndDate = form.watch('endDate');
    const watchedEndTime = form.watch('endTime');
    const watchedResource = form.watch('resource');
    const currentCalendar = sharedCalendars.find((c) => c.id === watchedCalendarId);
    const resourceOptions = currentCalendar?.resources ?? [];
    /** La risorsa scelta è già prenotata in questo orario da un'altra attività dello stesso calendario? */
    const conflicts = React.useMemo(() => {
        if (!currentCalendar || !watchedResource || !watchedStartDate) return [];
        const allDay = form.getValues('allDay');
        const s = new Date(`${watchedStartDate}T${allDay ? '00:00' : (watchedStartTime || '00:00')}`);
        const e = new Date(`${watchedEndDate || watchedStartDate}T${allDay ? '23:59' : (watchedEndTime || '23:59')}`);
        return resourceConflicts(calendarActivities, { calendarId: currentCalendar.id, resource: watchedResource, start: s, end: e, excludeId: activity?.id });
    }, [currentCalendar, watchedResource, watchedStartDate, watchedStartTime, watchedEndDate, watchedEndTime, watchedAllDay, calendarActivities, activity?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const previewHours = React.useMemo(() => {
        if (watchedAllDay) return 8 * (1 + Math.max(0, differenceInCalendarDays(new Date(watchedEndDate || watchedStartDate), new Date(watchedStartDate))));
        if (!watchedStartDate || !watchedStartTime || !watchedEndDate || !watchedEndTime) return 0;
        try {
            const start = new Date(`${watchedStartDate}T${watchedStartTime}`).getTime();
            const end = new Date(`${watchedEndDate}T${watchedEndTime}`).getTime();
            if (isNaN(start) || isNaN(end) || end <= start) return 0;
            return (end - start) / (1000 * 3600);
        } catch {
            return 0;
        }
    }, [watchedStartDate, watchedStartTime, watchedEndDate, watchedEndTime, watchedAllDay]);
    const [showLoad, setShowLoad] = React.useState(false);
    const fmtH = (h: number) => (h % 1 === 0 ? String(h) : h.toFixed(1).replace('.', ','));
    /** Una riga sola: quante ore ha già ciascuna persona scelta nel giorno dell'attività. */
    const loadHints = React.useMemo(
        () =>
            (watchedUserIds || [])
                .map((id) => {
                    const u = users.find((x) => x.id === id);
                    if (!u || !watchedStartDate) return null;
                    const h = dayLoadHours(allTasks, calendarActivities, id, watchedStartDate, activity?.id);
                    const tot = h + (previewHours || 0);
                    return { id, name: (u.name || '').split(' ')[0], hours: fmtH(h), color: tot < 5 ? '#1F8A5B' : tot < 7 ? '#FFD21F' : '#C4442A' };
                })
                .filter(Boolean) as { id: string; name: string; hours: string; color: string }[],
        [watchedUserIds, watchedStartDate, users, allTasks, calendarActivities, activity?.id, previewHours],
    );

    const onSubmit = async (values: z.infer<typeof formSchema>) => {
        try {
            // «Tutto il giorno» = dalle 00:00 del primo giorno alle 23:59 dell'ultimo, così resta leggibile anche dalle pagine vecchie
            const startDateTime = new Date(`${values.startDate}T${values.allDay ? '00:00' : values.startTime}`);
            const endDateTime = new Date(`${values.endDate}T${values.allDay ? '23:59' : values.endTime}`);

            const activityData = {
                title: values.title,
                description: values.notes,
                startTime: startDateTime.toISOString(),
                endTime: endDateTime.toISOString(),
                color: values.color,
                presetId: values.presetId,
                calendarId: values.calendarId && values.calendarId !== 'personale' ? values.calendarId : null,
                resource: values.calendarId && values.calendarId !== 'personale' && values.resource ? values.resource : null,
                ...peopleFields(values.userIds),
                clientIds: values.clientIds || [],
            };

            if (activity) {
                await updateCalendarActivity(activity.id, activityData);
                toast({ title: 'Attività aggiornata con successo' });
            } else {
                await addCalendarActivity(activityData, currentUser?.id);
                toast({ title: copyFrom ? 'Copia creata' : 'Attività creata con successo' });
            }

            // La finestra si chiude subito; il calendario si aggiorna appena arrivano i dati
            void refetchData('calendarActivities');
            if (onSuccess) onSuccess();
        } catch (error) {
            console.error('Error saving activity:', error);
            toast({
                title: 'Errore',
                description: "Si è verificato un errore durante il salvataggio dell'attività.",
                variant: 'destructive',
            });
        }
    };

    return (
        <div className="flex flex-col space-y-1.5 text-center sm:text-left">
            <h2 className="text-lg font-semibold leading-none tracking-tight mb-4">{activity ? 'Modifica Attività' : copyFrom ? 'Duplica attività' : 'Crea Nuova Attività'}</h2>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <FormField
                        control={form.control}
                        name="title"
                        render={({ field }) => {
                            // Titolo e tipo in un campo solo: scrivendo compaiono i tipi che combaciano, sceglierne uno
                            // mette nome, colore e tipo; scrivere altro lascia un'attività libera.
                            const q = (field.value || '').trim().toLowerCase();
                            const suggestions = [...calendarActivityPresets]
                                .filter((p) => !q || (p.name || '').toLowerCase().includes(q))
                                .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it', { sensitivity: 'base' }))
                                .slice(0, 8);
                            const exact = calendarActivityPresets.some((p) => (p.name || '').toLowerCase() === q);
                            const open = titleFocus && suggestions.length > 0 && !exact;
                            return (
                                <FormItem>
                                    <FormLabel>Titolo</FormLabel>
                                    <div className="relative">
                                        <FormControl>
                                            <Input
                                                {...field}
                                                autoComplete="off"
                                                className="rounded-full"
                                                placeholder="Titolo o tipo di attività (es. Shooting, Riunione…)"
                                                onFocus={() => setTitleFocus(true)}
                                                onBlur={() => setTimeout(() => setTitleFocus(false), 120)}
                                                onChange={(e) => {
                                                    field.onChange(e);
                                                    if (form.getValues('presetId') && form.getValues('presetId') !== 'none') form.setValue('presetId', 'none');
                                                }}
                                            />
                                        </FormControl>
                                        {open && (
                                            <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border bg-popover shadow-md">
                                                <div className="px-3 pt-2 text-[11px] text-muted-foreground">Tipi di attività</div>
                                                <ul className="max-h-56 overflow-auto py-1">
                                                    {suggestions.map((p) => (
                                                        <li key={p.id}>
                                                            <button
                                                                type="button"
                                                                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted"
                                                                onMouseDown={(e) => e.preventDefault()}
                                                                onClick={() => {
                                                                    form.setValue('title', p.name, { shouldDirty: true });
                                                                    form.setValue('presetId', p.id);
                                                                    if (p.color) form.setValue('color', p.color);
                                                                    setTitleFocus(false);
                                                                }}
                                                            >
                                                                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color || '#B8B5AC' }} />
                                                                <span className="truncate">{p.name}</span>
                                                                {p.defaultDuration ? <span className="ml-auto text-xs text-muted-foreground">{p.defaultDuration} min</span> : null}
                                                            </button>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                    <FormMessage />
                                </FormItem>
                            );
                        }}
                    />

                    <div className="rounded-xl border p-3 space-y-3">
                        <div className="flex flex-wrap items-end gap-3">
                            <FormField
                                control={form.control}
                                name="startDate"
                                render={({ field }) => (
                                    <FormItem className="flex-1 min-w-[150px]">
                                        <FormLabel>Giorno</FormLabel>
                                        <FormControl>
                                            <Input {...field} onChange={(e) => onStartDateChange(e.target.value)} type="date" className="rounded-full" />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            {!watchedAllDay && (
                                <>
                                    <FormField
                                        control={form.control}
                                        name="startTime"
                                        render={({ field }) => (
                                            <FormItem className="w-[120px]">
                                                <FormLabel>Dalle</FormLabel>
                                                <FormControl>
                                                    <Input {...field} type="time" className="rounded-full" />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name="endTime"
                                        render={({ field }) => (
                                            <FormItem className="w-[120px]">
                                                <FormLabel>Alle</FormLabel>
                                                <FormControl>
                                                    <Input {...field} type="time" className="rounded-full" />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </>
                            )}
                            <FormField
                                control={form.control}
                                name="allDay"
                                render={({ field }) => (
                                    <FormItem className="flex h-10 items-center gap-2 space-y-0">
                                        <FormControl>
                                            <Checkbox checked={!!field.value} onCheckedChange={(v) => field.onChange(!!v)} />
                                        </FormControl>
                                        <FormLabel className="font-normal">Tutto il giorno</FormLabel>
                                    </FormItem>
                                )}
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-muted-foreground mr-1">Durata:</span>
                            {[
                                [30, '30 min'],
                                [60, '1 h'],
                                [120, '2 h'],
                                [240, 'mezza giornata'],
                            ].map(([m, l]) => (
                                <button key={m} type="button" onClick={() => setDuration(Number(m))} className="h-7 rounded-full border px-2.5 hover:bg-muted">
                                    {l}
                                </button>
                            ))}
                            <button type="button" onClick={() => form.setValue('allDay', true)} className="h-7 rounded-full border px-2.5 hover:bg-muted">
                                giornata intera
                            </button>
                            <span className="ml-auto text-muted-foreground">
                                {previewHours > 0
                                    ? `${previewHours % 1 === 0 ? previewHours : previewHours.toFixed(1)} h${(watchedUserIds || []).length > 1 ? ` × ${(watchedUserIds || []).length} persone` : ''}`
                                    : ''}
                            </span>
                        </div>
                        <FormField
                            control={form.control}
                            name="endDate"
                            render={({ field }) => (
                                <FormItem className="flex flex-wrap items-center gap-2 space-y-0">
                                    <FormLabel className="text-muted-foreground font-normal">Finisce un altro giorno?</FormLabel>
                                    <FormControl>
                                        <Input {...field} type="date" min={watchedStartDate} className="h-8 w-[160px] rounded-full" />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>

                    <FormField
                        control={form.control}
                        name="userIds"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>
                                    Chi
                                </FormLabel>
                                <PeopleMultiSelect value={field.value || []} onChange={field.onChange} users={staffUsers} />
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    {loadHints.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">Quel giorno:</span>
                            {loadHints.map((h) => (
                                <span key={h.id} className="inline-flex items-center gap-1.5">
                                    <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />
                                    {h.name} {h.hours}
                                    {previewHours > 0 ? ` +${fmtH(previewHours)}` : ''} h
                                </span>
                            ))}
                            <button type="button" onClick={() => setShowLoad((v) => !v)} className="ml-auto underline">
                                {showLoad ? 'nascondi' : 'dettagli'}
                            </button>
                        </div>
                    )}
                    {showLoad &&
                        (watchedUserIds || [])
                            .slice(0, 1)
                            .map((uid) => (
                                <UserWorkloadPreview
                                    key={uid}
                                    userId={uid}
                                    selectedDate={watchedStartDate || new Date()}
                                    previewHours={previewHours}
                                    excludeActivityId={activity?.id}
                                    allTasks={allTasks}
                                    calendarActivities={calendarActivities}
                                />
                            ))}

                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="calendarId"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Calendario</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || 'personale'}>
                                        <FormControl>
                                            <SelectTrigger className="rounded-full">
                                                <SelectValue placeholder="Personale" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="personale">{personalLabel}</SelectItem>
                                            {sharedCalendars.map((c) => (
                                                <SelectItem key={c.id} value={c.id}>
                                                    <span className="inline-flex items-center gap-2">
                                                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c.color || '#B8B5AC' }} />
                                                        {c.name} · condiviso
                                                    </span>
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
                            name="clientIds"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Clienti (opzionale)</FormLabel>
                                    <ClientMultiSelect value={field.value || []} onChange={field.onChange} clients={clients} />
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>

                    {resourceOptions.length > 0 && (
                        <FormField
                            control={form.control}
                            name="resource"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{currentCalendar?.resourceLabel || 'Risorsa'}</FormLabel>
                                    <div className="flex flex-wrap gap-1.5">
                                        {resourceOptions.map((r) => {
                                            const busy = resourceConflicts(calendarActivities, { calendarId: currentCalendar!.id, resource: r, start: new Date(`${watchedStartDate}T${watchedAllDay ? '00:00' : (watchedStartTime || '00:00')}`), end: new Date(`${watchedEndDate || watchedStartDate}T${watchedAllDay ? '23:59' : (watchedEndTime || '23:59')}`), excludeId: activity?.id }).length > 0;
                                            const on = field.value === r;
                                            return (
                                                <button key={r} type="button" onClick={() => field.onChange(on ? '' : r)} aria-pressed={on}
                                                    className={cn('inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm', on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted', busy && !on && 'border-dashed text-muted-foreground')}>
                                                    {r}{busy && <span className={cn('h-2 w-2 rounded-full', on ? 'bg-[#FFD21F]' : 'bg-[#C4442A]')} title="Già prenotata in questo orario" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {conflicts.length > 0 && (
                                        <div className="rounded-lg border border-[#E8B4A6] bg-[#FBEFEC] px-3 py-2 text-xs text-[#C4442A]">
                                            <b>{watchedResource}</b> è già prenotata in questo orario:
                                            <ul className="mt-1 list-disc pl-4">
                                                {conflicts.map((c) => <li key={c.id}>{c.title} · {new Date(c.start).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}–{new Date(c.end).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}{c.userIds.length ? ` (${c.userIds.map((id) => users.find((u) => u.id === id)?.name?.split(' ')[0]).filter(Boolean).join(', ')})` : ''}</li>)}
                                            </ul>
                                            Puoi salvare lo stesso, ma mettetevi d'accordo.
                                        </div>
                                    )}
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    )}

                    <details
                        className="group rounded-xl border"
                        open={!!(activity?.notes || copyFrom?.notes || copyFrom?.description)}
                    >
                        <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-muted-foreground group-open:border-b">
                            Altro: colore, note
                        </summary>
                        <div className="space-y-4 p-3">
                            <FormField
                                control={form.control}
                                name="color"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Colore</FormLabel>
                                        <FormControl>
                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    {palette.map((c) => (
                                                        <button
                                                            key={c}
                                                            type="button"
                                                            onClick={() => field.onChange(c)}
                                                            aria-label={`Colore ${c}`}
                                                            className={cn(
                                                                'h-7 w-7 rounded-full border-2',
                                                                field.value?.toLowerCase() === c.toLowerCase() ? 'border-foreground' : 'border-transparent',
                                                            )}
                                                            style={{ background: c }}
                                                        />
                                                    ))}
                                                    <Input {...field} type="color" className="h-8 w-10 rounded-full p-0.5" aria-label="Altro colore" />
                                                    <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
                                                        {watchedCalendarId &&
                                                            watchedCalendarId !== 'personale' &&
                                                            sharedCalendars.find((c) => c.id === watchedCalendarId)?.color && (
                                                                <button type="button" className="underline" onClick={() => field.onChange(sharedCalendars.find((c) => c.id === watchedCalendarId)!.color)}>
                                                                    colore del calendario
                                                                </button>
                                                            )}
                                                        {currentUser && (
                                                            <button type="button" className="underline" onClick={() => { setPaletteDraft(palette); setPaletteOpen((v) => !v); }}>
                                                                {paletteOpen ? 'chiudi' : 'la mia palette'}
                                                            </button>
                                                        )}
                                                    </span>
                                                </div>
                                                {paletteOpen && (
                                                    <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                                                        <p className="text-xs text-muted-foreground">
                                                            I colori che vedi qui sopra sono i tuoi: cambiali, toglili o aggiungine (fino a {MAX_PALETTE}). Valgono solo per te.
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {paletteDraft.map((c, i) => (
                                                                <span key={`${c}-${i}`} className="relative">
                                                                    <input
                                                                        type="color"
                                                                        value={c}
                                                                        aria-label={`Colore ${i + 1} della palette`}
                                                                        className="h-8 w-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
                                                                        onChange={(e) => setPaletteDraft((d) => d.map((x, j) => (j === i ? e.target.value : x)))}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        aria-label="Togli colore"
                                                                        className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-foreground text-[10px] leading-none text-background"
                                                                        onClick={() => setPaletteDraft((d) => d.filter((_, j) => j !== i))}
                                                                    >
                                                                        ×
                                                                    </button>
                                                                </span>
                                                            ))}
                                                            {paletteDraft.length < MAX_PALETTE && (
                                                                <button
                                                                    type="button"
                                                                    className="h-8 rounded-full border border-dashed px-2.5 text-xs text-muted-foreground"
                                                                    onClick={() => setPaletteDraft((d) => [...d, DEFAULT_PALETTE.find((x) => !d.includes(x.toLowerCase()))?.toLowerCase() || '#888888'])}
                                                                >
                                                                    + aggiungi
                                                                </button>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <Button type="button" size="sm" className="rounded-full" disabled={paletteSaving || normalizePalette(paletteDraft).length === 0} onClick={() => void savePalette(paletteDraft)}>
                                                                {paletteSaving ? 'Salvo…' : 'Salva la mia palette'}
                                                            </Button>
                                                            {!isDefaultPalette(palette) && (
                                                                <Button type="button" size="sm" variant="ghost" className="rounded-full" disabled={paletteSaving} onClick={() => void savePalette([])}>
                                                                    Torna a quella di base
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            <FormField
                                control={form.control}
                                name="notes"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Note</FormLabel>
                                        <FormControl>
                                            <Textarea {...field} className="min-h-[80px]" />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>
                    </details>

                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="ghost" className="rounded-full" onClick={onCancel}>
                            Annulla
                        </Button>
                        <Button type="submit" className="rounded-full">
                            {activity ? 'Salva Modifiche' : copyFrom ? 'Crea copia' : 'Salva Attività'}
                        </Button>
                    </div>
                </form>
            </Form>
        </div>
    );
}

export default CalendarActivityForm;
