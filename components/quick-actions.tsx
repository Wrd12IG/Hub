'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, CheckSquare, MessageSquare, Plus, Search } from 'lucide-react';
import { NewTaskDialog } from '@/components/new-task-button';
import { localDay } from '@/lib/cruscotto';
import { cn } from '@/lib/utils';

/*
 * Il pallino delle azioni veloci: sempre in basso a destra, piccolo e semitrasparente finché non ci passi sopra.
 * Un clic apre un mini menù per fare al volo le cose semplici (nuovo task, nuova attività, cerca, chat) senza cambiare pagina.
 */
export function QuickActions({ onSearch }: { onSearch: () => void }) {
    const [open, setOpen] = useState(false);
    const [taskOpen, setTaskOpen] = useState(false);
    const router = useRouter();
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
        window.addEventListener('keydown', onKey); window.addEventListener('mousedown', onClick);
        return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick); };
    }, [open]);

    const items: { label: string; hint?: string; icon: React.ElementType; run: () => void }[] = [
        { label: 'Nuovo task', icon: CheckSquare, run: () => setTaskOpen(true) },
        { label: 'Nuova attività', hint: 'in calendario', icon: CalendarPlus, run: () => router.push(`/calendario?action=new-activity&day=${localDay(new Date())}`) },
        { label: 'Cerca o fai', hint: '⌘K', icon: Search, run: onSearch },
        { label: 'Chat', icon: MessageSquare, run: () => router.push('/chat') },
    ];

    return (
        <div ref={ref} data-paper-keep className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2 print:hidden">
            {open && (
                <div role="menu" aria-label="Azioni veloci" className="w-56 overflow-hidden rounded-2xl border border-[#2B2D33] bg-[#1C1E23] p-1.5 text-[#F3F1EB] shadow-xl">
                    {items.map((it) => (
                        <button key={it.label} type="button" role="menuitem" onClick={() => { setOpen(false); it.run(); }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-[#2B2D33] focus-visible:bg-[#2B2D33] focus-visible:outline-none">
                            <it.icon className="h-4 w-4 text-[#F5C518]" />{it.label}{it.hint && <span className="ml-auto text-xs font-medium text-[#7E818A]">{it.hint}</span>}
                        </button>
                    ))}
                </div>
            )}
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Azioni veloci" title="Azioni veloci"
                className={cn('flex h-11 w-11 items-center justify-center rounded-full bg-[#141518] text-[#F5C518] shadow-lg ring-1 ring-[#2B2D33] transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#F5C518]', open ? 'opacity-100' : 'opacity-60')}>
                <Plus className={cn('h-5 w-5 transition-transform', open && 'rotate-45')} />
            </button>
            <NewTaskDialog open={taskOpen} onClose={() => setTaskOpen(false)} />
        </div>
    );
}
