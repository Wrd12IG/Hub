'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useClientTodo } from '@/hooks/use-client-todo';
import { BrandWordmark } from '@/components/brand-wordmark';
import { AnteprimaClienteBanner } from '@/components/anteprima-cliente-banner';
import { cn } from '@/lib/utils';
import { PED_VISIBILE_AI_CLIENTI } from '@/lib/client-ped';

/*
 * La cornice dell'area cliente nello stile nuovo: barra in alto con il marchio, il nome del cliente e le tre pagine
 * (home, risultati, contenuti da approvare, richieste). Niente menu dello staff, niente barra flottante.
 */
export function AreaClienteShell({ children }: { children: React.ReactNode }) {
    const { currentUser, clientsById, handleLogout, anteprimaCliente } = useLayoutData();
    const pathname = usePathname();
    const clientId = currentUser?.clientId ?? '';
    const home = `/clients/${clientId}`;
    const { toApprove } = useClientTodo(clientId || null, pathname);
    const voci = [
        { href: home, label: 'Home', exact: true },
        { href: `${home}/risultati`, label: 'Risultati' },
        ...(PED_VISIBILE_AI_CLIENTI ? [{ href: `${home}/editorial-plan`, label: 'Contenuti', badge: toApprove }] : []),
        { href: `${home}/briefs`, label: 'Richieste' },
        { href: `${home}/chat`, label: 'Chat' },
    ];
    const attiva = (v: { href: string; exact?: boolean }) => (v.exact ? pathname === v.href : pathname === v.href || pathname.startsWith(`${v.href}/`));
    const nome = clientsById[clientId]?.name;

    return (
        <div className="min-h-screen bg-[#F3F1EB] text-[#141518]">
            {/* Striscia dell'anteprima e barra stanno nello stesso blocco fisso: separati, scorrendo la barra spariva. */}
            <div className="sticky top-0 z-40">
            <AnteprimaClienteBanner />
            <header className="border-b border-[#DCD8CE] bg-white">
                <div className="mx-auto flex max-w-[1520px] items-center gap-4 px-4 py-3 sm:px-8 xl:px-12">
                    <Link href={home} className="flex min-w-0 items-center gap-3">
                        <BrandWordmark className="shrink-0 text-[15px] text-[#141518]" />
                        {nome && <span className="hidden truncate border-l border-[#DCD8CE] pl-3 text-sm text-[#5F626B] sm:inline">{nome}</span>}
                    </Link>
                    <nav aria-label="Area cliente" className="ml-auto hidden items-center gap-1 md:flex">
                        {voci.map((v) => (
                            <Link key={v.href} href={v.href} aria-current={attiva(v) ? 'page' : undefined}
                                className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold', attiva(v) ? 'bg-[#141518] text-white' : 'text-[#5F626B] hover:text-[#141518]')}>
                                {v.label}{!!v.badge && <span className="rounded-full bg-[#F5C518] px-1.5 text-[11px] font-bold text-[#141518]">{v.badge}</span>}
                            </Link>
                        ))}
                    </nav>
                    {!anteprimaCliente && (
                        <button type="button" onClick={handleLogout} className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[#5F626B] hover:text-[#141518] md:ml-2">
                            <LogOut className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">Esci</span>
                        </button>
                    )}
                </div>
                <nav aria-label="Area cliente" className="flex gap-1 overflow-x-auto border-t border-[#ECE9E1] px-4 py-2 md:hidden">
                    {voci.map((v) => (
                        <Link key={v.href} href={v.href} aria-current={attiva(v) ? 'page' : undefined}
                            className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold', attiva(v) ? 'bg-[#141518] text-white' : 'text-[#5F626B]')}>
                            {v.label}{!!v.badge && <span className="rounded-full bg-[#F5C518] px-1.5 text-[11px] font-bold text-[#141518]">{v.badge}</span>}
                        </Link>
                    ))}
                </nav>
            </header>
            </div>
            <main>{children}</main>
        </div>
    );
}
