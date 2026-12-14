'use client';

import { BriefTasksDialog } from '@/components/brief-tasks-dialog';
import { briefProgress } from '@/lib/brief-flow';
import { selectableClients } from '@/lib/client-archive';
import React, { useState, useMemo, useEffect } from 'react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FilterBar, PillSelect, ResetLink } from '@/components/filter-bar';
import { SortButton, ariaSort, useTableSort } from '@/components/table-sort';
import { Badge } from '@/components/ui/badge';
import { Filter, ChevronUp, ChevronDown, PlusCircle, BookOpen, Search, Eraser, Loader2, MoreHorizontal, FolderPlus, ListTodo, Eye, Trash2, ArrowRightCircle } from 'lucide-react';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';

import { Brief, Project, Task } from '@/lib/data';
import { getBriefs, deleteBrief, updateBrief } from '@/lib/actions';
import { STAFF_BRIEF_MOVES, type BriefStatus } from '@/lib/brief-status';
import BriefForm from '@/components/brief-form';
import Link from 'next/link';
import BriefToProjectForm from '@/components/brief-to-project-form';
import dynamic from 'next/dynamic';
const TaskForm = dynamic(() => import('@/components/task-form'), { ssr: false });

/** La lista dei brief. Con `clienteFisso` (scheda cliente) mostra solo i brief di quel cliente. */
export function BriefsPageContent({ clienteFisso }: { clienteFisso?: string } = {}) {
    const { clients, currentUser, briefServices, briefServiceCategories, refetchData: refetchLayoutData, allTasks } = useLayoutData();
    // Il flusso del brief (lib/brief-flow.ts): «Crea i task» propone un task per servizio; i task restano collegati al brief
    const [briefForTasks, setBriefForTasks] = useState<Brief | null>(null);
    const tasksByBrief = useMemo(() => {
        const map: Record<string, Task[]> = {};
        for (const t of allTasks) if (t.briefId) (map[t.briefId] ||= []).push(t);
        return map;
    }, [allTasks]);
    const [briefs, setBriefs] = useState<Brief[]>([]);

    const [isLoading, setIsLoading] = useState(true);
    const [isFiltersOpen, setIsFiltersOpen] = useState(true);

    // Modal States
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [editingBrief, setEditingBrief] = useState<Brief | undefined>(undefined);

    // Project Form Modal State (with brief context)
    const [isProjectFormOpen, setIsProjectFormOpen] = useState(false);
    const [selectedBriefForProject, setSelectedBriefForProject] = useState<Brief | null>(null);

    // Task Form Modal State (with pre-filled data)
    const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
    const [prefilledTask, setPrefilledTask] = useState<Task | null>(null);
    const [taskDefaultClientId, setTaskDefaultClientId] = useState<string | undefined>(undefined);

    // Service selection for task creation
    const [isServiceSelectorOpen, setIsServiceSelectorOpen] = useState(false);
    const [selectedBriefForTasks, setSelectedBriefForTasks] = useState<Brief | null>(null);

    // Filter State
    const [filters, setFilters] = useState({
        query: '',
        clientId: clienteFisso ?? 'all',
        status: 'all',
    });

    const fetchData = async () => {
        setIsLoading(true);
        try {
            const data = await getBriefs();
            setBriefs(data);
        } catch (error) {
            console.error("Failed to fetch briefs", error);
            toast.error("Errore nel caricamento dei brief.");
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleFilterChange = (key: string, value: any) => {
        setFilters(prev => ({ ...prev, [key]: value }));
    };

    const resetFilters = () => {
        setFilters({
            query: '',
            clientId: clienteFisso ?? 'all',
            status: 'all',
        });
    };

    const filteredBriefs = useMemo(() => {
        return briefs.filter(brief => {
            const matchesQuery = (brief.projectName || brief.title).toLowerCase().includes((filters?.query || "").toLowerCase());
            const matchesClient = filters.clientId === 'all' || brief.clientId === filters.clientId;
            const matchesStatus = filters.status === 'all' || brief.status === filters.status;
            return matchesQuery && matchesClient && matchesStatus;
        });
    }, [briefs, filters]);
    const briefTable = useTableSort(filteredBriefs, {
        project: { value: (b) => b.projectName || b.title },
        client: { value: (b) => clients.find((c) => c.id === b.clientId)?.name },
        services: { value: (b) => b.selectedServiceIds?.length ?? 0, numeric: true },
        status: { value: (b) => b.status },
        deadline: { value: (b) => (b.deadline ? new Date(b.deadline) : null), first: 'asc' },
    });

    const handleEdit = (brief: Brief) => {
        setEditingBrief(brief);
        setIsCreateModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsCreateModalOpen(false);
        setEditingBrief(undefined);
    };

    // ----------------------
    // DELETE BRIEF
    // ----------------------
    const handleDeleteBrief = async (brief: Brief) => {
        if (!confirm(`Sei sicuro di voler eliminare il brief "${brief.projectName || brief.title}"? Questa azione non può essere annullata.`)) {
            return;
        }

        try {
            await deleteBrief(brief.id);
            toast.success('Brief eliminato con successo');
            fetchData();
        } catch (error) {
            console.error('Failed to delete brief:', error);
            toast.error('Errore durante l\'eliminazione del brief');
        }
    };

    // ----------------------
    // CAMBIO STATO (valutazione → preso in carico → in lavorazione → consegnato)
    // ----------------------
    const handleMove = async (brief: Brief, to: BriefStatus, label: string) => {
        try {
            await updateBrief(brief.id, { status: to });
            toast.success(to === 'Consegnato' && brief.createdBy ? `${label}: il cliente è stato avvisato` : label);
            fetchData();
        } catch (error) {
            console.error('Failed to update brief status:', error);
            toast.error('Non sono riuscito a cambiare lo stato del brief');
        }
    };

    // ----------------------
    // OPEN PROJECT FORM PRE-FILLED
    // ----------------------
    const openProjectFormFromBrief = (brief: Brief) => {
        setSelectedBriefForProject(brief);
        setIsProjectFormOpen(true);
    };

    // ----------------------
    // OPEN TASK FORM PRE-FILLED (from service selection)
    // ----------------------
    const openServiceSelector = (brief: Brief) => {
        setSelectedBriefForTasks(brief);
        setIsServiceSelectorOpen(true);
    };

    const openTaskFormFromService = (serviceId: string) => {
        if (!selectedBriefForTasks) return;

        const service = briefServices.find(s => s.id === serviceId);
        if (!service) return;

        // Create a "fake" task object with data from the brief + service
        const taskData: Task = {
            id: '', // Empty = new task
            title: service.name,
            description: `Attività per: ${selectedBriefForTasks.projectName}\n\n Obiettivo: ${selectedBriefForTasks.mainObjective || 'N/A'}\n\n Messaggi chiave: ${selectedBriefForTasks.keyMessages || 'N/A'}\n\n Stile: ${selectedBriefForTasks.stylePreferences || 'N/A'}\n\n Formato: ${selectedBriefForTasks.formatDimensions || 'N/A'}`,
            status: 'Da Fare',
            priority: 'Media',
            clientId: selectedBriefForTasks.clientId,
            dueDate: selectedBriefForTasks.deadline,
            estimatedDuration: 60,
            timeSpent: 0,
        };

        setPrefilledTask(taskData);
        setTaskDefaultClientId(selectedBriefForTasks.clientId);
        setIsServiceSelectorOpen(false);
        setIsTaskFormOpen(true);
    };

    // Group services by category for selection modal
    const groupedServicesForModal = useMemo(() => {
        if (!selectedBriefForTasks) return [];
        return briefServiceCategories.map(cat => ({
            ...cat,
            services: briefServices.filter(s =>
                s.categoryId === cat.id &&
                (selectedBriefForTasks.selectedServiceIds || []).includes(s.id)
            )
        })).filter(group => group.services.length > 0);
    }, [selectedBriefForTasks, briefServices, briefServiceCategories]);

    const filtriAttivi = !!filters.query || filters.status !== 'all' || (!clienteFisso && filters.clientId !== 'all');
    const statiBrief = ['Bozza', 'Inviato', 'In Revisione', 'Approvato', 'In Lavorazione', 'Consegnato'];
    const nuovoBrief = (
        <button type="button" onClick={() => setIsCreateModalOpen(true)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-[#F5C518] px-3.5 text-[13px] font-bold text-[#141518] hover:bg-[#E9B800] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#141518]">
            <PlusCircle className="h-4 w-4" aria-hidden /> Nuovo brief
        </button>
    );

    return (
        <div className={clienteFisso ? 'space-y-4' : 'mx-auto w-full max-w-[1520px] space-y-5 px-4 py-6 sm:px-8 xl:px-12'}>
            {!clienteFisso && (
                <header className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#141518]">Brief</h1>
                        <p className="mt-1 text-sm text-[#5F626B]">Le richieste di lavorazione dei clienti e quelle create dal team.</p>
                    </div>
                    {nuovoBrief}
                </header>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <FilterBar>
                    <label className="relative inline-flex h-9 items-center">
                        <span className="sr-only">Cerca un brief</span>
                        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#7E818A]" aria-hidden />
                        <input
                            value={filters.query}
                            onChange={(e) => handleFilterChange('query', e.target.value)}
                            placeholder="Cerca progetto o titolo"
                            className="h-9 w-60 rounded-full border border-[#DCD8CE] bg-white pl-9 pr-3 text-[13px] text-[#141518] placeholder:text-[#7E818A] focus:border-[#141518] focus:outline-none"
                        />
                    </label>
                    {!clienteFisso && (
                        <PillSelect label="Cliente" value={filters.clientId} onChange={(v) => handleFilterChange('clientId', v || 'all')} allLabel="tutti"
                            options={selectableClients(clients, filters.clientId).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it')).map((c) => ({ value: c.id, label: c.name }))} />
                    )}
                    <PillSelect label="Stato" value={filters.status} onChange={(v) => handleFilterChange('status', v || 'all')} allLabel="tutti"
                        options={statiBrief.map((st) => ({ value: st, label: st === 'Approvato' ? 'Approvato (preso in carico)' : st }))} />
                    {filtriAttivi && <ResetLink onClick={() => setFilters({ query: '', clientId: clienteFisso ?? 'all', status: 'all' })} />}
                </FilterBar>
                <div className="flex items-center gap-3">
                    <span className="text-[13px] text-[#5F626B]">{filteredBriefs.length} {filteredBriefs.length === 1 ? 'brief' : 'brief'}</span>
                    {clienteFisso && nuovoBrief}
                </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#DCD8CE] bg-white">
                <div className="overflow-x-auto">
                    {isLoading ? (
                        <div className="flex justify-center py-12">
                            <Loader2 className="h-6 w-6 animate-spin text-[#7E818A]" />
                        </div>
                    ) : filteredBriefs.length > 0 ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead aria-sort={ariaSort(briefTable.sort, 'project')}><SortButton label="Progetto" sortKey="project" sort={briefTable.sort} onSort={briefTable.toggle} /></TableHead>
                                    <TableHead aria-sort={ariaSort(briefTable.sort, 'client')}><SortButton label="Cliente" sortKey="client" sort={briefTable.sort} onSort={briefTable.toggle} /></TableHead>
                                    <TableHead aria-sort={ariaSort(briefTable.sort, 'services')}><SortButton label="Servizi" sortKey="services" sort={briefTable.sort} onSort={briefTable.toggle} /></TableHead>
                                    <TableHead aria-sort={ariaSort(briefTable.sort, 'status')}><SortButton label="Stato" sortKey="status" sort={briefTable.sort} onSort={briefTable.toggle} /></TableHead>
                                    <TableHead aria-sort={ariaSort(briefTable.sort, 'deadline')}><SortButton label="Deadline" sortKey="deadline" sort={briefTable.sort} onSort={briefTable.toggle} /></TableHead>
                                    <TableHead className="text-right">Azioni</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {briefTable.view.map(brief => (
                                    <TableRow key={brief.id} className="group">
                                        <TableCell className="font-medium">
                                            <div>{brief.projectName}</div>
                                            <div className="text-xs text-muted-foreground">{brief.contactPerson}</div>
                                        </TableCell>
                                        <TableCell>{clients.find(c => c.id === brief.clientId)?.name || 'Sconosciuto'}</TableCell>
                                        <TableCell>
                                            <Badge variant="secondary">
                                                {(brief.selectedServiceIds || []).length} servizi
                                            </Badge>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={
                                                brief.status === 'Approvato' || brief.status === 'In Lavorazione' || brief.status === 'Consegnato' ? 'default' :
                                                    brief.status === 'Inviato' ? 'secondary' :
                                                        'outline'
                                            }>
                                                {brief.status}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{brief.deadline ? new Date(brief.deadline).toLocaleDateString() : '-'}</TableCell>
                                        <TableCell className="text-right whitespace-nowrap">
                                            {/* Il passo successivo del flusso, in vista: dal brief nascono i task (lib/brief-flow.ts) */}
                                            {(() => {
                                                const bt = tasksByBrief[brief.id] ?? [];
                                                if (bt.length) {
                                                    const p = briefProgress(bt);
                                                    return (
                                                        <span className="mr-2 inline-flex items-center gap-1.5 rounded-full bg-[#F3F1EA] px-2.5 py-1 text-[12px] font-semibold text-[#5A5850]" title={bt.map((t) => `${t.title}: ${t.status}`).join('\n')}>
                                                            <span className={`h-1.5 w-1.5 rounded-full ${p.done === p.total ? 'bg-[#1F8A5B]' : 'bg-[#FFD21F]'}`} />{p.done} di {p.total} task chiusi
                                                        </span>
                                                    );
                                                }
                                                return brief.status !== 'Bozza' && brief.status !== 'Consegnato' ? (
                                                    <Button size="sm" className="mr-1" onClick={() => setBriefForTasks(brief)}>Crea i task</Button>
                                                ) : null;
                                            })()}
                                            {brief.projectId && (
                                                <Button variant="outline" size="sm" className="mr-1" asChild>
                                                    <Link href={`/projects?projectId=${brief.projectId}`}>Apri progetto</Link>
                                                </Button>
                                            )}
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="sm">
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuItem onClick={() => handleEdit(brief)}>
                                                        <Eye className="mr-2 h-4 w-4" />
                                                        Visualizza/Modifica
                                                    </DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                    {STAFF_BRIEF_MOVES.filter(m => m.to !== brief.status).map(m => (
                                                        <DropdownMenuItem key={m.to} onClick={() => handleMove(brief, m.to, m.label)}>
                                                            <ArrowRightCircle className="mr-2 h-4 w-4" />
                                                            {m.label}
                                                        </DropdownMenuItem>
                                                    ))}
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem onClick={() => openProjectFormFromBrief(brief)}>
                                                        <FolderPlus className="mr-2 h-4 w-4" />
                                                        Crea Progetto
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => setBriefForTasks(brief)}>
                                                        <ListTodo className="mr-2 h-4 w-4" />
                                                        Crea i task
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => openServiceSelector(brief)}>
                                                        <ListTodo className="mr-2 h-4 w-4" />
                                                        Un task alla volta
                                                    </DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem
                                                        onClick={() => handleDeleteBrief(brief)}
                                                        className="text-red-600 focus:text-red-600 focus:bg-red-50"
                                                    >
                                                        <Trash2 className="mr-2 h-4 w-4" />
                                                        Elimina
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <div className="px-6 py-14 text-center">
                            <BookOpen className="mx-auto mb-3 h-8 w-8 text-[#DCD8CE]" aria-hidden />
                            <p className="text-sm font-semibold text-[#141518]">{filtriAttivi ? 'Nessun brief con questi filtri' : 'Ancora nessun brief'}</p>
                            <p className="mt-1 text-[13px] text-[#5F626B]">{filtriAttivi ? 'Prova ad azzerare i filtri.' : 'Quando un cliente chiede una lavorazione la trovi qui. Puoi anche crearne uno tu.'}</p>
                        </div>
                    )}
                </div>
            </div>

            {/* BRIEF EDIT/CREATE MODAL */}
            <Dialog open={isCreateModalOpen} onOpenChange={handleCloseModal}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingBrief ? 'Modifica Brief' : 'Crea un Nuovo Brief'}</DialogTitle>
                        <DialogDescription>
                            {editingBrief ? 'Modifica i dettagli del brief esistente.' : 'Compila i campi per avviare un nuovo progetto per conto di un cliente.'}
                        </DialogDescription>
                    </DialogHeader>
                    <BriefForm
                        clients={clients}
                        currentUser={currentUser}
                        services={briefServices}
                        categories={briefServiceCategories}
                        onSuccess={() => {
                            handleCloseModal();
                            fetchData();
                        }}
                        onCancel={handleCloseModal}
                        initialData={editingBrief}
                    />
                </DialogContent>
            </Dialog>

            {/* PROJECT FORM WITH SUGGESTED TASKS (from Brief) */}
            <Dialog open={isProjectFormOpen} onOpenChange={setIsProjectFormOpen}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <FolderPlus className="h-5 w-5" />
                            Crea Progetto da Brief
                        </DialogTitle>
                        <DialogDescription>
                            Crea il progetto e seleziona i task da generare automaticamente.
                        </DialogDescription>
                    </DialogHeader>
                    {selectedBriefForProject && (
                        <BriefToProjectForm
                            brief={selectedBriefForProject}
                            services={briefServices}
                            categories={briefServiceCategories}
                            onSuccess={() => {
                                setIsProjectFormOpen(false);
                                setSelectedBriefForProject(null);
                            }}
                            onCancel={() => {
                                setIsProjectFormOpen(false);
                                setSelectedBriefForProject(null);
                            }}
                        />
                    )}
                </DialogContent>
            </Dialog>

            {/* SERVICE SELECTOR MODAL */}
            <Dialog open={isServiceSelectorOpen} onOpenChange={setIsServiceSelectorOpen}>
                <DialogContent className="max-w-xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <ListTodo className="h-5 w-5" />
                            Seleziona Servizio per Task
                        </DialogTitle>
                        <DialogDescription>
                            Scegli un servizio dal brief per creare il task corrispondente.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4 max-h-[400px] overflow-y-auto">
                        {groupedServicesForModal.length > 0 ? (
                            groupedServicesForModal.map(category => (
                                <div key={category.id} className="space-y-2">
                                    <h4 className="font-medium text-sm text-muted-foreground">{category.name}</h4>
                                    <div className="grid gap-2 pl-2">
                                        {category.services.map(service => (
                                            <Button
                                                key={service.id}
                                                variant="outline"
                                                className="justify-start text-left h-auto py-3"
                                                onClick={() => openTaskFormFromService(service.id)}
                                            >
                                                <ListTodo className="mr-2 h-4 w-4 flex-shrink-0" />
                                                <span>{service.name}</span>
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                            ))
                        ) : (
                            <p className="text-center text-muted-foreground py-4">
                                Nessun servizio selezionato nel brief.
                            </p>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* TASK FORM MODAL (Pre-filled from Brief + Service) */}
            <Dialog open={isTaskFormOpen} onOpenChange={setIsTaskFormOpen}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <ListTodo className="h-5 w-5" />
                            Crea Task da Brief
                        </DialogTitle>
                        <DialogDescription>
                            I campi sono pre-compilati dal brief. Completa e modifica come preferisci.
                        </DialogDescription>
                    </DialogHeader>
                    <TaskForm
                        task={prefilledTask}
                        defaultClientId={taskDefaultClientId}
                        onSuccess={() => {
                            setIsTaskFormOpen(false);
                            setPrefilledTask(null);
                            setTaskDefaultClientId(undefined);
                            refetchLayoutData('tasks');
                            toast.success("Task creato con successo!");
                        }}
                        onCancel={() => {
                            setIsTaskFormOpen(false);
                            setPrefilledTask(null);
                            setTaskDefaultClientId(undefined);
                        }}
                    />
                </DialogContent>
            </Dialog>
            <BriefTasksDialog
                brief={briefForTasks}
                services={briefServices}
                open={!!briefForTasks}
                onOpenChange={(v) => { if (!v) setBriefForTasks(null); }}
                onCreated={() => { refetchLayoutData('tasks'); fetchData(); }}
            />
        </div>
    );
}
