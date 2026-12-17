'use client';

import React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

// Il modulo (con l'editor di testo) pesa parecchio: si scarica solo quando si apre la finestra, non con ogni pagina.
const TaskForm = dynamic(() => import('@/components/task-form'), {
    ssr: false,
    loading: () => <div className="flex h-40 items-center justify-center text-[#77746B]"><Loader2 className="h-5 w-5 animate-spin" /></div>,
});

/*
 * «Nuovo task» nella nuova interfaccia: apre il modulo in una finestra sopra la pagina, senza passare dalla lista classica.
 * Si usa in Lavagna, Oggi e Calendario; cambia solo l'aspetto del bottone.
 */
/** La sola finestra del nuovo task, aperta da fuori (es. il pallino delle azioni veloci). */
export function NewTaskDialog({ open, onClose, defaultClientId, initialDate }: { open: boolean; onClose: () => void; defaultClientId?: string; /** Scadenza già impostata (es. il giorno cliccato nel Calendario). */ initialDate?: Date }) {
    const { refetchData } = useLayoutData();
    const { toast } = useToast();
    if (!open) return null;
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                <DialogTitle>Nuovo task</DialogTitle>
                <TaskForm
                    defaultClientId={defaultClientId}
                    initialDate={initialDate}
                    onSuccess={() => { onClose(); void refetchData('tasks'); toast({ title: 'Task creato' }); }}
                    onCancel={onClose}
                />
            </DialogContent>
        </Dialog>
    );
}

export function NewTaskButton({ className, children = 'Nuovo task', defaultClientId }: { className?: string; children?: React.ReactNode; defaultClientId?: string }) {
    const [open, setOpen] = React.useState(false);
    const { refetchData } = useLayoutData();
    const { toast } = useToast();
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className={cn('inline-flex h-10 items-center rounded-[10px] bg-[#FFD21F] px-3.5 text-sm font-semibold text-[#0F0F0D] hover:bg-[#F0C30F]', className)}>
                {children}
            </button>
            {open && (
                <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
                    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                        <DialogTitle>Nuovo task</DialogTitle>
                        <TaskForm
                            defaultClientId={defaultClientId}
                            onSuccess={() => { setOpen(false); void refetchData('tasks'); toast({ title: 'Task creato' }); }}
                            onCancel={() => setOpen(false)}
                        />
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
