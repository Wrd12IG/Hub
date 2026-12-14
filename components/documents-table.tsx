
'use client';

import { FilterBar, PillSelect, ResetLink } from '@/components/filter-bar';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { deleteAttachment } from '@/lib/actions';
import type { Task, Attachment, Client, Project, User, ActivityType } from '@/lib/data';
import { Download, FileText, Trash2 } from 'lucide-react';
import { useState, useMemo, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useLayoutData, useTaskHistory } from '@/app/(app)/layout-context';
import { Skeleton } from '@/components/ui/skeleton';
import { displayAttachmentName } from '@/lib/attachment-name';
import { SortButton, TableSearch, ariaSort, useTableSort } from '@/components/table-sort';

/** La data di un allegato: stringa ISO, Timestamp di Firestore ({ seconds }) o niente. null se non si capisce (niente «Invalid Date»). */
function dataDi(v: unknown): Date | null {
  if (!v) return null;
  if (typeof v === 'object' && v !== null && 'seconds' in (v as any)) return new Date((v as any).seconds * 1000);
  if (typeof v === 'object' && v !== null && typeof (v as any).toDate === 'function') return (v as any).toDate();
  const d = new Date(v as any);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function DocumentsTable() {
  const {
    clients,
    users,
    allTasks,
    allProjects,
    activityTypes,
    clientsById,
    isLoadingLayout
  } = useLayoutData();
  useTaskHistory(); // servono anche i task chiusi da più di 90 giorni


  const [attachmentToDelete, setAttachmentToDelete] = useState<{ taskId: string, url: string, filename: string } | null>(null);

  const [filters, setFilters] = useState({
    clientId: 'all',
    projectId: 'all',
    userId: 'all',
    activityType: 'all',
  });


  const { toast } = useToast();

  const allAttachments = useMemo(() =>
    allTasks.flatMap((task) =>
      (task.attachments || []).map((att) => ({
        ...att,
        taskTitle: task.title,
        taskId: task.id,
        clientId: task.clientId,
        projectId: task.projectId,
        assignedUserId: task.assignedUserId,
        activityType: task.activityType,
      }))
    ).sort((a, b) => (dataDi(b.date)?.getTime() ?? 0) - (dataDi(a.date)?.getTime() ?? 0)), [allTasks]);

  const filteredAttachments = useMemo(() => {
    return allAttachments.filter(att => {
      const clientMatch = filters.clientId === 'all' || att.clientId === filters.clientId;
      const projectMatch = filters.projectId === 'all' || att.projectId === filters.projectId;
      const userMatch = filters.userId === 'all' || att.assignedUserId === filters.userId;
      const activityMatch = filters.activityType === 'all' || att.activityType === filters.activityType;
      return clientMatch && projectMatch && userMatch && activityMatch;
    });
  }, [allAttachments, filters]);

  const docSort = useTableSort(filteredAttachments, {
    name: { value: (a) => displayAttachmentName(a as any) },
    where: { value: (a) => `${clientsById[a.clientId as string]?.name ?? ''} ${a.taskTitle ?? ''}` },
    date: { value: (a) => dataDi(a.date), numeric: true },
  }, { search: (a) => [displayAttachmentName(a as any), a.taskTitle, clientsById[a.clientId as string]?.name, (a as any).description] });
  const docHead = (key: string, label: string) => <SortButton label={label} sortKey={key} sort={docSort.sort} onSort={docSort.toggle} />;

  const handleFilterChange = (filterName: keyof typeof filters, value: string) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
  };

  const resetFilters = () => {
    setFilters({
      clientId: 'all',
      projectId: 'all',
      userId: 'all',
      activityType: 'all',
    });
  };

  const handleDeleteAttachment = async () => {
    if (!attachmentToDelete) return;
    const { taskId, url, filename } = attachmentToDelete;

    try {
      await deleteAttachment(taskId, url);
      toast({ title: 'File eliminato', description: `"${filename}" è stato rimosso.` });
    } catch (error) {
      console.error("Failed to delete attachment:", error);
      toast({ title: 'Errore', description: 'Impossibile eliminare il file.', variant: 'destructive' });
    } finally {
      setAttachmentToDelete(null);
    }
  };

  if (isLoadingLayout) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const projectsForFilter = filters.clientId === 'all'
    ? allProjects
    : allProjects.filter(p => p.clientId === filters.clientId);

  return (
    <div className="space-y-6">
      <FilterBar>
        <PillSelect label="Cliente" value={filters.clientId} onChange={(v) => handleFilterChange('clientId', v || 'all')} allLabel="tutti"
          options={[...clients].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: c.name }))} />
        <PillSelect label="Progetto" value={filters.projectId} onChange={(v) => handleFilterChange('projectId', v || 'all')} allLabel="tutti"
          options={[...projectsForFilter].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(p => ({ value: p.id, label: p.name }))} />
        <PillSelect label="Persona" value={filters.userId} onChange={(v) => handleFilterChange('userId', v || 'all')} allLabel="tutte"
          options={[...users].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(u => ({ value: u.id, label: u.name }))} />
        <PillSelect label="Attività" value={filters.activityType} onChange={(v) => handleFilterChange('activityType', v || 'all')} allLabel="tutte"
          options={[...activityTypes].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(a => ({ value: a.name, label: a.name }))} />
        {(filters.clientId !== 'all' || filters.projectId !== 'all' || filters.userId !== 'all' || filters.activityType !== 'all') && <ResetLink onClick={resetFilters} />}
      </FilterBar>

      <Card>
        <CardHeader>
          <CardTitle>Archivio</CardTitle>
          <CardDescription>
            {filteredAttachments.length} {filteredAttachments.length === 1 ? 'file' : 'file'} con questi filtri.
          </CardDescription>
          <TableSearch className="pt-2" value={docSort.query} onChange={docSort.setQuery} placeholder="Cerca file, task o cliente" count={docSort.view.length} total={filteredAttachments.length} />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[80px]">Tipo</TableHead>
                <TableHead aria-sort={ariaSort(docSort.sort, 'name')}>{docHead('name', 'Nome file')}</TableHead>
                <TableHead className="hidden sm:table-cell" aria-sort={ariaSort(docSort.sort, 'where')}>{docHead('where', 'Cliente · Task')}</TableHead>
                <TableHead className="hidden md:table-cell" aria-sort={ariaSort(docSort.sort, 'date')}>{docHead('date', 'Caricato il')}</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Azioni</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docSort.view.map((att, index) => (
                <TableRow key={`${att.taskId}-${index}`}>
                  <TableCell>
                    <FileText className="w-6 h-6 text-muted-foreground" />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium break-all">{displayAttachmentName(att)}</div>
                    {((att as any).description || (att as any).documentType) && (
                      <div className="text-sm text-muted-foreground">
                        {(att as any).description || (att as any).documentType}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {att.clientId && clientsById[att.clientId] && (
                      <div className="text-xs font-semibold text-muted-foreground uppercase">{clientsById[att.clientId].name}</div>
                    )}
                    <div>{att.taskTitle}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {dataDi(att.date)?.toLocaleDateString('it-IT') ?? '—'}
                  </TableCell>
                  <TableCell className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" asChild>
                      <a href={att.url} target="_blank" rel="noopener noreferrer">
                        <Download className="w-4 h-4 mr-2" />
                        Visualizza
                      </a>
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Elimina allegato" title="Elimina allegato" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => setAttachmentToDelete({ taskId: att.taskId, url: att.url, filename: displayAttachmentName(att) })}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filteredAttachments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    Nessun documento trovato per i filtri selezionati.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AlertDialog open={!!attachmentToDelete} onOpenChange={() => setAttachmentToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sei sicuro?</AlertDialogTitle>
            <AlertDialogDescription>
              Questa azione non può essere annullata. Questo eliminerà permanentemente il file <span className="font-bold">"{attachmentToDelete?.filename}"</span> dal task associato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setAttachmentToDelete(null)}>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAttachment} className="bg-destructive hover:bg-destructive/90">
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
