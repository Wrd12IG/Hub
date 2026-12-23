'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, ClipboardList, FilePlus2, Home as HomeIcon, LineChart, LogOut, MessageCircle, PackageCheck } from 'lucide-react';
import { CONSEGNE_VISIBILI_AI_CLIENTI } from '@/lib/brief-flow';
import { useLayoutData } from '@/app/(app)/layout-context';
import { useClientTodo } from '@/hooks/use-client-todo';
import { BrandWordmark } from '@/components/brand-wordmark';
import { AnteprimaClienteBanner } from '@/components/anteprima-cliente-banner';
import { cn } from '@/lib/utils';
import { PED_VISIBILE_AI_CLIENTI } from '@/lib/client-ped';

/*
 * La cornice dell'area cliente nello stile nuovo: barra laterale scura come quella dello staff (su telefono barra in alto)
 * con il marchio, il nome del cliente e le pagine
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
        ...(clientsById[clientId]?.marketingPlanVisible ? [{ href: `${home}/piano-marketing`, label: 'Piano marketing' }] : []),
        ...(PED_VISIBILE_AI_CLIENTI ? [{ href: `${home}/editorial-plan`, label: 'Contenuti', badge: toApprove }] : []),
        { href: `${home}/briefs`, label: 'Richieste' },
        // Le consegne dei brief: per ora le vede solo lo staff in anteprima (lib/brief-flow.ts)
        ...(CONSEGNE_VISIBILI_AI_CLIENTI || anteprimaCliente ? [{ href: `${home}/consegne`, label: 'Consegne' }] : []),
        { href: `${home}/chat`, label: 'Chat' },
    ];
    const attiva = (v: { href: string; exact?: boolean }) => (v.exact ? pathname === v.href : pathname === v.href || pathname.startsWith(`${v.href}/`));
    const nome = clientsById[clientId]?.name;

    const icone: Record<string, React.ReactNode> = { Home: <HomeIcon />, Risultati: <LineChart />, 'Piano marketing': <ClipboardList />, Contenuti: <CalendarDays />, Richieste: <FilePlus2 />, Consegne: <PackageCheck />, Chat: <MessageCircle /> };

    return (
        <div className="min-h-screen bg-[#F3F1EA] text-[#0F0F0D] md:flex">
            {/* Barra laterale (da tablet in su), come quella dello staff */}
            <aside aria-label="Area cliente" className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col gap-1 bg-[#0F0F0D] px-3 py-[18px] text-[#F3F1EA] md:flex">
                <Link href={home} className="mb-4 block rounded-[10px] px-2.5 pt-1.5 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]">
                    <span className="block text-base font-bold tracking-tight">W<span className="text-[#FFD21F]">[r]</span>Digital</span>
                    {nome && <span className="mt-1 block truncate text-[13px] text-[#B8B5AC]" title={nome}>{nome}</span>}
                </Link>
                {voci.map((v) => {
                    const on = attiva(v);
                    return (
                        <Link key={v.href} href={v.href} aria-current={on ? 'page' : undefined}
                            className={cn('flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F] [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:shrink-0',
                                on ? 'bg-[#2A2A26] font-semibold text-white' : 'font-medium text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white')}>
                            <span aria-hidden className={on ? 'text-[#FFD21F]' : 'text-[#77746B]'}>{icone[v.label]}</span>
                            {v.label}
                            {!!v.badge && <span className="ml-auto rounded-full bg-[#FFD21F] px-1.5 text-[11px] font-bold text-[#0F0F0D]">{v.badge}</span>}
                        </Link>
                    );
                })}
                {!anteprimaCliente && (
                    <button type="button" onClick={handleLogout} className="mt-auto flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-sm font-medium text-[#B8B5AC] hover:bg-[#1C1C19] hover:text-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]">
                        <LogOut className="h-[18px] w-[18px] text-[#77746B]" aria-hidden />Esci
                    </button>
                )}
            </aside>

            <div className="min-w-0 flex-1">
                {/* Striscia dell'anteprima e, su telefono, la barra con le voci: fisse in alto */}
                <div className="sticky top-0 z-40">
                    <AnteprimaClienteBanner />
                    <header className="border-b border-[#DEDAD0] bg-white md:hidden">
                        <div className="flex items-center gap-3 px-4 py-3">
                            <Link href={home} className="flex min-w-0 items-center gap-3">
                                <BrandWordmark className="shrink-0 text-[15px] text-[#0F0F0D]" />
                                {nome && <span className="truncate border-l border-[#DEDAD0] pl-3 text-sm text-[#5A5850]">{nome}</span>}
                            </Link>
                            {!anteprimaCliente && (
                                <button type="button" onClick={handleLogout} aria-label="Esci" className="ml-auto inline-flex items-center rounded-full p-1.5 text-[#5A5850] hover:text-[#0F0F0D]">
                                    <LogOut className="h-4 w-4" aria-hidden />
                                </button>
                            )}
                        </div>
                        <nav aria-label="Area cliente" className="flex gap-1 overflow-x-auto border-t border-[#ECE9E1] px-4 py-2">
                            {voci.map((v) => (
                                <Link key={v.href} href={v.href} aria-current={attiva(v) ? 'page' : undefined}
                                    className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold', attiva(v) ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850]')}>
                                    {v.label}{!!v.badge && <span className="rounded-full bg-[#FFD21F] px-1.5 text-[11px] font-bold text-[#0F0F0D]">{v.badge}</span>}
                                </Link>
                            ))}
                        </nav>
                    </header>
                </div>
                <main>{children}</main>
            </div>
        </div>
    );
}
