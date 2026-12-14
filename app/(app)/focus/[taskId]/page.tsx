'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLayoutData, useTaskHistory } from '@/app/(app)/layout-context';
import { Play, Pause, RotateCcw, ArrowLeft, Send } from 'lucide-react';
import { htmlToPlain, looksLikeHtml, textToHtml } from '@/lib/html-plain';
import { sanitizeHtml } from '@/lib/sanitize-html';
import { cn } from '@/lib/utils';
import { paperBtn } from '@/components/paper';
import { Task } from '@/lib/data';
import { updateTask } from '@/lib/actions';

export default function FocusModePage() {
    const params = useParams();
    const taskId = params.taskId as string;
    const { allTasks, currentUser } = useLayoutData();
    useTaskHistory(); // servono anche i task chiusi da più di 90 giorni
    const router = useRouter();

    const task = allTasks.find((t: Task) => t.id === taskId);

    const [timeLeft, setTimeLeft] = useState(25 * 60); // 25 min
    const [isActive, setIsActive] = useState(false);
    const [preset, setPreset] = useState<'focus' | 'short' | 'long'>('focus');
    const [sending, setSending] = useState(false);

    useEffect(() => {
        let interval: NodeJS.Timeout;
        if (isActive && timeLeft > 0) {
            interval = setInterval(() => {
                setTimeLeft((prev) => prev - 1);
            }, 1000);
        } else if (timeLeft === 0) {
            setIsActive(false);
            // Play alarm sound (mock)
            const audio = new Audio('/sounds/notification.mp3'); // Mock path
            audio.play().catch(() => { });
        }
        return () => clearInterval(interval);
    }, [isActive, timeLeft]);

    if (!task) return null;

    const toggleTimer = () => setIsActive(!isActive);
    const PRESETS = { focus: { label: 'Concentrazione', min: 25 }, short: { label: 'Pausa breve', min: 5 }, long: { label: 'Pausa lunga', min: 15 } } as const;
    const choose = (k: keyof typeof PRESETS) => { setPreset(k); setIsActive(false); setTimeLeft(PRESETS[k].min * 60); };
    const resetTimer = () => { setIsActive(false); setTimeLeft(PRESETS[preset].min * 60); };

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    // Finito il lavoro si manda in approvazione, come dalla Lavagna («Completato» non è uno stato dei task)
    const handleSend = async () => {
        if (!currentUser || sending) return;
        setSending(true);
        try {
            await updateTask(task.id, { status: 'In Approvazione' }, currentUser.id);
            window.dispatchEvent(new Event('taskCompleted'));
            router.push('/lavoro');
        } finally { setSending(false); }
    };

    const desc = htmlToPlain(task.description);
    const descHtml = desc ? sanitizeHtml(looksLikeHtml(task.description) ? task.description! : textToHtml(task.description)) : '';
    const total = PRESETS[preset].min * 60;
    const progress = 1 - timeLeft / total;

    return (
        <div className="font-instrument fixed inset-0 z-[100] flex flex-col bg-[#F3F1EA] text-[#0F0F0D] animate-in fade-in duration-300">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DEDAD0] bg-white px-6 py-4">
                <button type="button" className={paperBtn.secondary} onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" /> Esci
                </button>
                <div className="min-w-0 text-center">
                    <span className="block text-[13px] text-[#77746B]">Concentrazione su</span>
                    <span className="block truncate font-semibold">{task.title}</span>
                </div>
                <button type="button" className={paperBtn.primary} onClick={handleSend} disabled={sending || task.status === 'In Approvazione' || task.status === 'Approvato'}>
                    <Send className="h-4 w-4" /> {task.status === 'In Approvazione' ? 'Già in approvazione' : 'Manda in approvazione'}
                </button>
            </header>

            <main className="flex flex-1 flex-col overflow-hidden md:flex-row">
                <section className="flex flex-1 flex-col items-center justify-center gap-8 p-10" aria-label="Timer">
                    <span role="group" className="inline-flex h-9 items-center rounded-full border border-[#DEDAD0] bg-white p-0.5">
                        {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => (
                            <button key={k} type="button" onClick={() => choose(k)} aria-pressed={preset === k}
                                className={cn('h-8 rounded-full px-3.5 text-[13px] font-semibold', preset === k ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]')}>
                                {PRESETS[k].label}
                            </button>
                        ))}
                    </span>
                    <div className="text-[112px] font-semibold leading-none tracking-[-4px] tabular-nums" aria-live="polite">{formatTime(timeLeft)}</div>
                    <div className="h-1.5 w-64 overflow-hidden rounded-full bg-[#DEDAD0]" aria-hidden="true">
                        <div className="h-full rounded-full bg-[#FFD21F] transition-[width] duration-1000" style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
                    </div>
                    <div className="flex items-center gap-3">
                        <button type="button" onClick={toggleTimer} aria-label={isActive ? 'Metti in pausa' : 'Avvia'}
                            className="inline-flex h-14 w-32 items-center justify-center rounded-full bg-[#0F0F0D] text-white hover:bg-[#2A2A26]">
                            {isActive ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
                        </button>
                        <button type="button" onClick={resetTimer} aria-label="Ricomincia" className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[#DEDAD0] bg-white text-[#5A5850] hover:border-[#B8B5AC] hover:text-[#0F0F0D]">
                            <RotateCcw className="h-5 w-5" />
                        </button>
                    </div>
                </section>

                <section className="flex w-full flex-col overflow-y-auto border-t border-[#DEDAD0] bg-white p-8 md:max-w-xl md:border-l md:border-t-0">
                    <h2 className="text-[22px] font-semibold leading-tight tracking-tight">{task.title}</h2>
                    {desc ? (
                        <div
                            className="mt-4 break-words text-sm leading-relaxed text-[#3F3D38] [&_a]:font-medium [&_a]:text-[#8A6A00] [&_a]:underline [&_b]:font-semibold [&_em]:italic [&_h1]:mt-3 [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p:empty]:hidden [&_p]:my-2 [&_strong]:font-semibold [&_u]:underline [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
                            dangerouslySetInnerHTML={{ __html: descHtml }}
                            onClick={(e) => { const el = (e.target as HTMLElement).closest('a'); if (el && el.getAttribute('href')) { e.preventDefault(); window.open(el.getAttribute('href')!, '_blank', 'noopener,noreferrer'); } }}
                        />
                    ) : (
                        <p className="mt-4 text-sm text-[#77746B]">Questo task non ha una descrizione.</p>
                    )}
                </section>
            </main>
        </div>
    );
}
