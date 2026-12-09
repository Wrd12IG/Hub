'use client';

import React from 'react';
import { Info } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { spiegazione } from '@/lib/glossario';
import { cn } from '@/lib/utils';

/**
 * Il pulsantino «i» accanto a una voce di report: cliccandolo si apre la spiegazione in parole semplici (cosa misura,
 * come leggerla). Se la voce non ha una spiegazione non mostra niente. Pensato soprattutto per i clienti.
 */
export function Spiega({ label, className }: { label: string | null | undefined; className?: string }) {
    const voce = spiegazione(label);
    if (!voce) return null;
    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={`Cosa vuol dire ${voce.titolo}?`}
                    onClick={stop}
                    onKeyDown={stop}
                    className={cn('inline-flex shrink-0 items-center justify-center rounded-full align-middle opacity-50 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1', className)}
                >
                    <Info className="h-3.5 w-3.5" aria-hidden />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-1.5 rounded-xl p-3.5 text-left" onClick={stop}>
                <p className="text-[13px] font-semibold leading-snug">{voce.titolo}</p>
                <p className="text-[13px] font-normal leading-relaxed">{voce.cosa}</p>
                {voce.lettura && <p className="text-xs font-normal leading-relaxed text-muted-foreground"><span className="font-semibold">Come leggerlo:</span> {voce.lettura}</p>}
            </PopoverContent>
        </Popover>
    );
}
