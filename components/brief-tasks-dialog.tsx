'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SearchSelect } from '@/components/search-select';
import { useLayoutData } from '@/app/(app)/layout-context';
import { addTask, updateBrief } from '@/lib/actions';
import { groupByCategory } from '@/lib/activity-categories';
import { isPostActivity, proposeBriefTasks, type TaskProposal } from '@/lib/brief-flow';
import { paperBtn } from '@/components/paper';
import { cn } from '@/lib/utils';
import type { Brief, BriefService, Task } from '@/lib/data';

type Row = TaskProposal & { assignee: string; postTouched: boolean };

/**
 * «Crea i task dal brief»: l'Hub propone un task per ogni servizio scelto dal cliente (lib/brief-flow.ts), lo staff
 * sistema titolo, tipo, chi, scadenza e «post» e conferma. I task nascono collegati al brief (briefId): da lì il brief
 * segue i loro stati, i post approvati vanno sul PED e gli altri al cliente.
 */
export function BriefTasksDialog({ brief, services, open, onOpenChange, onCreated }: {
    brief: Brief | null; services: BriefService[]; open: boolean; onOpenChange: (v: boolean) => void; onCreated?: (n: number) => void;
}) {
    const { activityTypes, users, allTasks, currentUser, clientsById } = useLayoutData();
    const [rows, setRows] = useState<Row[]>([]);
    const [saving, setSaving] = useState(false);

    // Di partenza: il referente del cliente (Social Media Manager nella scheda), se c'è
    const defaultAssignee = (brief && (clientsById?.[brief.clientId] as any)?.socialManagerId) || '';
    useEffect(() => {
        if (!open || !brief) return;
        const props = proposeBriefTasks({ brief, services, activityTypes, pastTasks: allTasks });
        setRows(props.map((p) => ({ ...p, assignee: defaultAssignee, postTouched: false })));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, brief?.id]);

    const tipoGroups = useMemo(() => groupByCategory(activityTypes).map((g) => ({ heading: g.category, items: g.items.map((t) => ({ value: t.name, label: t.name, keywords: g.category })) })), [activityTypes]);
    const persone = useMemo(() => [{ items: users.filter((u) => u.role !== 'Cliente' && u.status !== 'Inattivo').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'it')).map((u) => ({ value: u.id, label: u.name, hint: u.role, keywords: u.email })) }], [users]);

    const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    const setTipo = (key: string, tipo: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, activityType: tipo, isPost: r.postTouched ? r.isPost : isPostActivity(tipo, activityTypes) } : r)));
    const addRow = () => setRows((rs) => [...rs, { key: `extra-${Date.now()}`, title: '', activityType: '', isPost: false, dueDate: rs[0]?.dueDate ?? '', description: rs[0]?.description ?? '', assignee: '', postTouched: false }]);

    const validi = rows.filter((r) => r.title.trim());
    const create = async () => {
        if (!brief || !currentUser || !validi.length || saving) return;
        setSaving(true);
        try {
            for (const r of validi) {
                const data: Omit<Task, 'id'> = {
                    title: r.title.trim(),
                    description: r.description,
                    status: 'Da Fare',
                    priority: 'Media',
                    clientId: brief.clientId,
                    ...(brief.projectId ? { projectId: brief.projectId } : {}),
                    ...(r.activityType ? { activityType: r.activityType } : {}),
                    ...(r.assignee ? { assignedUserId: r.assignee } : {}),
                    ...(r.dueDate ? { dueDate: new Date(`${r.dueDate}T17:00:00`).toISOString() } : {}),
                    estimatedDuration: 60,
                    timeSpent: 0,
                    briefId: brief.id,
                    isPost: r.isPost,
                };
                await addTask(data, currentUser.id);
            }
            if (brief.status !== 'In Lavorazione' && brief.status !== 'Bozza') await updateBrief(brief.id, { status: 'In Lavorazione' });
            toast.success(validi.length === 1 ? 'Creato 1 task dal brief' : `Creati ${validi.length} task dal brief`);
            onCreated?.(validi.length);
            onOpenChange(false);
        } catch (e) {
            console.error(e);
            toast.error('Non sono riuscito a creare tutti i task. Controlla in Lavoro quali ci sono.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
            <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Crea i task dal brief</DialogTitle>
                    <DialogDescription>
                        {brief ? <>Uno per ogni servizio chiesto in «{brief.title || brief.projectName}». Sistema chi, cosa e quando. I post, approvati, vanno sul PED; il resto, approvato, va al cliente.</> : null}
                    </DialogDescription>
                </DialogHeader>

                <ul className="flex flex-col gap-3">
                    {rows.map((r) => (
                        <li key={r.key} className="rounded-[14px] border border-[#DEDAD0] p-3">
                            <div className="flex items-start gap-2">
                                <input
                                    value={r.title}
                                    onChange={(e) => set(r.key, { title: e.target.value })}
                                    placeholder="Titolo del task"
                                    aria-label="Titolo del task"
                                    className="h-9 min-w-0 flex-1 rounded-full border border-[#DEDAD0] bg-white px-3 text-sm font-semibold outline-none focus:border-[#0F0F0D]"
                                />
                                <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="Togli questo task" className={paperBtn.icon}>
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                            <div className="mt-2 grid gap-2 sm:grid-cols-[1.2fr_1fr_150px_auto]">
                                <SearchSelect value={r.activityType} onChange={(v) => setTipo(r.key, v)} groups={tipoGroups} placeholder="Tipo di attività" searchPlaceholder="Cerca un tipo" emptyText="Nessun tipo" />
                                <SearchSelect value={r.assignee} onChange={(v) => set(r.key, { assignee: v })} groups={persone} placeholder="Assegna a" searchPlaceholder="Cerca una persona" emptyText="Nessuno" />
                                <input type="date" value={r.dueDate} onChange={(e) => set(r.key, { dueDate: e.target.value })} aria-label="Scadenza"
                                    className="h-10 rounded-full border border-[#DEDAD0] bg-white px-3 text-sm outline-none focus:border-[#0F0F0D]" />
                                <span role="group" aria-label="Dove va" className="inline-flex h-10 items-center rounded-full border border-[#DEDAD0] bg-white p-0.5">
                                    {[{ v: true, l: 'Post → PED' }, { v: false, l: 'Al cliente' }].map((o) => (
                                        <button key={o.l} type="button" aria-pressed={r.isPost === o.v} onClick={() => set(r.key, { isPost: o.v, postTouched: true })}
                                            className={cn('h-9 whitespace-nowrap rounded-full px-3 text-[12px] font-semibold', r.isPost === o.v ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>
                                            {o.l}
                                        </button>
                                    ))}
                                </span>
                            </div>
                        </li>
                    ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button type="button" onClick={addRow} className={paperBtn.secondary}><Plus className="h-4 w-4" /> Aggiungi un task</button>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => onOpenChange(false)} className={paperBtn.secondary} disabled={saving}>Annulla</button>
                        <button type="button" onClick={create} className={paperBtn.primary} disabled={saving || !validi.length}>
                            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                            {validi.length === 1 ? 'Crea 1 task' : `Crea ${validi.length} task`}
                        </button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
