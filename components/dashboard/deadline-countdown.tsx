'use client';

import { useEffect, useState } from 'react';
import { Task } from '@/lib/data';
import { Clock } from 'lucide-react';
import { formatDistanceToNow, parseISO, differenceInHours, differenceInDays } from 'date-fns';
import { it } from 'date-fns/locale';
import { cn } from '@/lib/utils';

interface DeadlineCountdownWidgetProps {
    tasks: Task[];
    onTaskClick?: (taskId: string) => void;
}

export function DeadlineCountdownWidget({ tasks, onTaskClick }: DeadlineCountdownWidgetProps) {
    const [urgentTasks, setUrgentTasks] = useState<Array<Task & { hoursUntil: number; daysUntil: number }>>([]);
    const [currentTime, setCurrentTime] = useState(new Date());

    // Aggiorna ogni minuto per countdown in tempo reale
    useEffect(() => {
        const interval = setInterval(() => {
            setCurrentTime(new Date());
        }, 60000); // 1 minuto

        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const now = currentTime;

        const tasksWithDeadline = tasks
            .filter(task =>
                task.dueDate &&
                task.status !== 'Approvato' &&
                task.status !== 'Annullato'
            )
            .map(task => {
                const deadline = parseISO(task.dueDate!);
                const hoursUntil = differenceInHours(deadline, now);
                const daysUntil = differenceInDays(deadline, now);

                return {
                    ...task,
                    hoursUntil,
                    daysUntil
                };
            })
            .filter(task => task.hoursUntil >= -24 && task.hoursUntil <= 72) // Da 24h scadute a 72h future
            .sort((a, b) => a.hoursUntil - b.hoursUntil)
            .slice(0, 5); // Massimo 5

        setUrgentTasks(tasksWithDeadline);
    }, [tasks, currentTime]);

    if (urgentTasks.length === 0) {
        return null;
    }

    const formatTimeUntil = (hoursUntil: number, daysUntil: number) => {
        if (hoursUntil < 0) {
            const hoursOverdue = Math.abs(hoursUntil);
            if (hoursOverdue < 24) {
                return `${hoursOverdue}h in ritardo`;
            }
            return `${Math.abs(daysUntil)}gg in ritardo`;
        }

        if (hoursUntil < 1) {
            return 'Meno di 1h';
        }

        if (hoursUntil < 24) {
            return `${hoursUntil}h`;
        }

        if (daysUntil === 1) {
            return 'Domani';
        }

        return `${daysUntil} giorni`;
    };

    // Stile carta (nuova interfaccia): sezione bianca, righe divise; il colore resta solo sul tempo che manca
    const timeTone = (h: number) => (h < 0 || h <= 3 ? 'text-[#C4442A]' : h <= 24 ? 'text-[#8A6A00]' : 'text-[#5A5850]');
    const late = urgentTasks.filter(t => t.hoursUntil < 0).length;
    return (
        <section className="rounded-[14px] border border-[#DEDAD0] bg-white">
            <div className="flex items-center gap-2 px-5 pb-2 pt-4">
                <h3 className="text-base font-semibold text-[#0F0F0D]">Scadenze vicine</h3>
                {late > 0 && <span className="ml-auto rounded-full bg-[#FBEFEC] px-2 py-0.5 text-[12px] font-semibold text-[#C4442A]">{late} in ritardo</span>}
            </div>
            <ul>
                {urgentTasks.map((task) => (
                    <li key={task.id}>
                        <button
                            type="button"
                            onClick={() => onTaskClick?.(task.id)}
                            className="flex w-full items-start justify-between gap-3 border-t border-[#ECE9E1] px-5 py-3 text-left transition-colors hover:bg-[#FAF9F5]"
                        >
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-[#0F0F0D]">{task.title}</span>
                                <span className="block text-[12px] text-[#77746B]">{task.assignedUserId ? 'Assegnato' : 'Non assegnato'} · {task.priority}</span>
                            </span>
                            <span className="shrink-0 text-right">
                                <span className={cn('block text-[13px] font-semibold', timeTone(task.hoursUntil))}>{formatTimeUntil(task.hoursUntil, task.daysUntil)}</span>
                                <span className="block text-[12px] text-[#77746B]">
                                    {task.dueDate && formatDistanceToNow(parseISO(task.dueDate), { addSuffix: true, locale: it })}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/**
 * Versione compatta per sidebar
 */
export function DeadlineCountdownCompact({ tasks, onTaskClick }: DeadlineCountdownWidgetProps) {
    const [urgentCount, setUrgentCount] = useState(0);
    const [overdueCount, setOverdueCount] = useState(0);

    useEffect(() => {
        const now = new Date();

        const urgent = tasks.filter(task => {
            if (!task.dueDate || task.status === 'Approvato' || task.status === 'Annullato') {
                return false;
            }
            const hoursUntil = differenceInHours(parseISO(task.dueDate), now);
            return hoursUntil >= 0 && hoursUntil <= 24;
        }).length;

        const overdue = tasks.filter(task => {
            if (!task.dueDate || task.status === 'Approvato' || task.status === 'Annullato') {
                return false;
            }
            const hoursUntil = differenceInHours(parseISO(task.dueDate), now);
            return hoursUntil < 0;
        }).length;

        setUrgentCount(urgent);
        setOverdueCount(overdue);
    }, [tasks]);

    if (urgentCount === 0 && overdueCount === 0) {
        return null;
    }

    return (
        <div className="flex items-center gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-950/20 rounded-md border border-orange-200 dark:border-orange-800">
            <Clock className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <div className="flex-1 text-sm">
                {overdueCount > 0 && (
                    <span className="font-semibold text-red-600 dark:text-red-400">
                        {overdueCount} in ritardo
                    </span>
                )}
                {overdueCount > 0 && urgentCount > 0 && <span className="mx-1">•</span>}
                {urgentCount > 0 && (
                    <span className="font-medium text-orange-600 dark:text-orange-400">
                        {urgentCount} urgenti
                    </span>
                )}
            </div>
        </div>
    );
}
