'use client';
import React, { useEffect, useState } from 'react';
import { useLayoutData } from "@/app/(app)/layout-context";
import { auth } from '@/lib/firebase';
import { usePathname } from 'next/navigation';
import { SidebarNav } from "@/components/sidebar-nav";
import { Loader2 } from "lucide-react";
import { useRouter } from 'next/navigation';
import { SidebarInset } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { Toaster } from 'sonner';
import { CommandMenuProvider } from '@/components/command-menu';
import { useKonamiCodeToggle } from '@/hooks/useKonamiCode';
import { BrandWordmark } from '@/components/brand-wordmark';
import { PageTransition } from '@/components/PageTransition';



import dynamic from 'next/dynamic';

// Tutto ciò che non serve a disegnare la pagina (la ricerca, i cronometri, le sorprese, la grafica della vecchia
// interfaccia) si scarica a parte, dopo: la prima apertura dell'HUB resta leggera.
const Header = dynamic(() => import('@/components/header').then((m) => m.Header), { ssr: false });
const TimersPanel = dynamic(() => import('@/components/pomodoro-timer'), { ssr: false });
const CommandMenu = dynamic(() => import('@/components/command-menu'), { ssr: false });
const MotivationalQuote = dynamic(() => import('@/components/motivational-quote'), { ssr: false });
const LoveHeartAnimation = dynamic(() => import('@/components/love-heart-animation').then((m) => m.LoveHeartAnimation), { ssr: false });
const DynamicIcons = dynamic(() => import('@/components/dynamic-icons'), { ssr: false });
const BukowskiMode = dynamic(() => import('@/components/easter-eggs/bukowski-mode').then((m) => m.BukowskiMode), { ssr: false });
const BukowskiConfetti = dynamic(() => import('@/components/easter-eggs/bukowski-mode').then((m) => m.BukowskiConfetti), { ssr: false });
const BirthdayCelebration = dynamic(() => import('@/components/birthday-celebration').then((m) => m.BirthdayCelebration), { ssr: false });
const FloatingNetworkBackground = dynamic(() => import('@/components/FloatingNetworkBackground'), { ssr: false });
const FloatingCommandDock = dynamic(() => import('@/components/floating-command-dock'), { ssr: false });
const GlassSkinToggle = dynamic(() => import('@/components/glass-skin-toggle'), { ssr: false });

import { TranslationProvider } from '@/hooks/useTranslation';
import { isClientAreaPath } from '@/lib/client-area';
import { StaffShell, useNuovaInterfacciaSwitch } from '@/components/staff-shell';
import { inPilota, paginaClassicaPer, paginaNuovaPer, usaNuovaInterfaccia } from '@/lib/nuova-interfaccia';
import { AnteprimaClienteBanner } from '@/components/anteprima-cliente-banner';
import { AreaClienteShell } from '@/components/area-cliente/shell';


/** Pagine che riempiono lo schermo da sole: uno spazio in fondo le farebbe scorrere senza motivo. */
const FULL_HEIGHT_PAGES = ['/chat', '/focus'];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { currentUser, isLoadingLayout, timerTasks, stopTimer, users } = useLayoutData();
  const router = useRouter();
  const pathname = usePathname();
  const isFullHeightPage = FULL_HEIGHT_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const [isMounted, setIsMounted] = useState(false);
  const [bukowskiMode, toggleBukowskiMode] = useKonamiCodeToggle();
  // Nuova interfaccia dello staff (lib/nuova-interfaccia.ts): sempre sul Cruscotto, altrove con l'interruttore
  const [nuovaOn, setNuovaOn, nuovaReady] = useNuovaInterfacciaSwitch();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    // `auth.currentUser` c'è già appena Firebase ha accettato la password, un attimo prima che il profilo sia caricato:
    // senza questo controllo quell'attimo bastava a rimandare al login (toast «Login effettuato» e di nuovo l'accesso).
    if (isMounted && !isLoadingLayout && !currentUser && !auth.currentUser) {
      router.replace('/login');
    }
  }, [currentUser, isLoadingLayout, router, isMounted]);

  useEffect(() => {
    if (isMounted && !isLoadingLayout && currentUser?.role === 'Cliente' && currentUser.clientId && !isClientAreaPath(pathname, currentUser.clientId)) {
      // Gli avvisi della chat portano a /chat: per il cliente la chat è nella sua area.
      router.replace(pathname === '/chat' ? `/clients/${currentUser.clientId}/chat` : `/clients/${currentUser.clientId}`);
    }
  }, [currentUser, isLoadingLayout, router, isMounted, pathname]);


  // Accesso «Cliente»: le pagine del proprio cliente (home, risultati, PED, brief, chat). Qualunque altro indirizzo riporta alla home
  // (e intanto non si mostra niente). Le API fanno comunque il loro controllo: questa è la parte di navigazione.
  // Lo spinner va solo mentre si reindirizza: prima valeva per ogni pagina diversa dai risultati, anche per PED e Brief.
  const redirectingClient = currentUser?.role === 'Cliente' && !!currentUser.clientId && !isClientAreaPath(pathname, currentUser.clientId);

  // Nuova interfaccia in prova: chi non è nel pilota (lib/nuova-interfaccia.ts) resta sulla classica, e una pagina
  // solo-nuova (Cruscotto, Oggi, Lavagna, Clienti, Calendario) lo riporta alla gemella classica.
  const pilota = inPilota(currentUser);
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const classicTwin = currentUser && currentUser.role !== 'Cliente'
    ? (pilota ? paginaNuovaPer(pathname, search) : paginaClassicaPer(pathname, search))
    : null;
  useEffect(() => {
    if (isMounted && !isLoadingLayout && classicTwin) router.replace(classicTwin);
  }, [classicTwin, isMounted, isLoadingLayout, router]);

  if (!isMounted || !nuovaReady || isLoadingLayout || !currentUser || redirectingClient || classicTwin) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <div className="w-14 h-14 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-6 h-6 rounded-full bg-primary/10 animate-pulse" />
            </div>
          </div>
          <div className="flex flex-col items-center gap-1">
            <BrandWordmark className="text-base text-foreground/80 animate-pulse" />
            <span className="text-xs text-muted-foreground">Caricamento HUB…</span>
          </div>
        </div>
      </div>
    );
  }

  // Accesso «Cliente» (e anteprima «Vedi come il cliente»): la sua area, nello stile nuovo.
  if (currentUser.role === 'Cliente') {
    return (
      <TranslationProvider>
        <AreaClienteShell>
          <PageTransition key={pathname}>{children}</PageTransition>
        </AreaClienteShell>
        <Toaster richColors position="top-right" />
      </TranslationProvider>
    );
  }

  if (usaNuovaInterfaccia(pathname, { switchOn: nuovaOn, isClientUser: false, inPilota: pilota })) {
    return (
      <TranslationProvider>
        <CommandMenuProvider>
          <StaffShell switchOn={nuovaOn} onSwitch={setNuovaOn}>
            <PageTransition key={pathname} fullHeight={isFullHeightPage}>
              {children}
            </PageTransition>
          </StaffShell>
          <CommandMenu />
          <Toaster richColors position="top-right" />
          <TimersPanel tasks={timerTasks} onStop={stopTimer} />
          <DynamicIcons />
          <BirthdayCelebration users={users} />
        </CommandMenuProvider>
      </TranslationProvider>
    );
  }

  return (
    <TranslationProvider>
      <CommandMenuProvider>
        <div className="flex h-screen w-full bg-transparent">
          <React.Suspense fallback={null}>
            <GlassSkinToggle />
          </React.Suspense>
          <FloatingNetworkBackground />

          {/* Menu Globale a sinistra nascosto: Navigazione spostata nel Floating Command Dock e Header */}
          {/* <SidebarNav /> */}
          <SidebarInset className="relative isolate">
            <AnteprimaClienteBanner />
            <Header />
            {/* Pagine a tutta altezza (es. la chat): niente spazio in fondo al contenuto, quindi il margine sta qui, nel padding di <main>.
                Senza, la barra flottante copre la casella di scrittura. */}
            <main className={cn('flex-1 overflow-auto p-4 sm:px-6 sm:py-6 w-full min-w-0', isFullHeightPage && 'pb-24 sm:pb-24')}>
              <PageTransition key={pathname} fullHeight={isFullHeightPage}>
                {children}
                {/* Spazio sotto l'ultima riga, per la barra flottante. Sta DENTRO il contenitore della pagina: il padding di
                    <main> non conta, perché PageTransition è alto il 100% e il contenuto più lungo ne esce (misurato: 0 px
                    sotto il contenuto col padding, 111 px con questo spazio). Non nelle pagine a tutta altezza. */}
                {!isFullHeightPage && (
                  <div aria-hidden="true" className="h-28 shrink-0" />
                )}
              </PageTransition>
            </main>
            <CommandMenu />
            <FloatingCommandDock />
          </SidebarInset>
          <Toaster richColors position="top-right" />
          {/* Cronometri in corso: più task possono essere cronometrati insieme */}
          <TimersPanel tasks={timerTasks} onStop={stopTimer} />
          <DynamicIcons />
          {/* Le frasi motivazionali, il Konami, i cuori e i compleanni dei colleghi sono del team: il cliente ha la sua
              area (AreaClienteShell, sopra) e non arriva mai qui. */}
          {(
            <>
              <MotivationalQuote />
              <LoveHeartAnimation />
              <BukowskiMode active={bukowskiMode} onClose={toggleBukowskiMode} />
              <BukowskiConfetti />
              <BirthdayCelebration users={users} />
            </>
          )}

        </div>
      </CommandMenuProvider>
    </TranslationProvider>
  );
}
