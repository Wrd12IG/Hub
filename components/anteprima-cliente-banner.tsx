'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Eye, X } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { impostaAnteprima } from '@/lib/anteprima-cliente';

/** Striscia in alto durante l'anteprima «come lo vede il cliente»: dice di chi è la vista e permette di uscire. */
export function AnteprimaClienteBanner() {
    const { anteprimaCliente, clientsById } = useLayoutData();
    const router = useRouter();
    if (!anteprimaCliente) return null;
    const nome = clientsById[anteprimaCliente]?.name ?? 'il cliente';
    const esci = () => {
        impostaAnteprima(null);
        router.push(`/clienti/${anteprimaCliente}`);
    };
    return (
        <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#141518] px-4 py-2.5 text-sm text-white">
            <Eye className="h-4 w-4 shrink-0 text-[#F5C518]" aria-hidden />
            <p className="min-w-0 flex-1">
                <strong className="font-semibold">Anteprima: stai vedendo l'Hub come lo vede {nome}.</strong>{' '}
                <span className="text-white/70">Solo per guardare: non approvare, commentare o inviare niente da qui, risulterebbe fatto da te.</span>
            </p>
            <button type="button" onClick={esci} className="inline-flex items-center gap-1.5 rounded-full bg-[#F5C518] px-3 py-1 text-xs font-semibold text-[#141518] hover:bg-[#FFD84D]">
                <X className="h-3.5 w-3.5" aria-hidden />Esci dall'anteprima
            </button>
        </div>
    );
}
