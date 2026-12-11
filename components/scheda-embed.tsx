'use client';

import React from 'react';

/*
 * Le pagine di dettaglio (Meta Ads, Instagram, GA4…) si vedono in due posti: da sole nell'interfaccia classica e
 * dentro la scheda cliente nuova come sotto-schede. Dentro la scheda prendono lo stile nuovo (carta, bordi caldi,
 * niente titolo proprio perché c'è già la sotto-scheda); da sole restano come prima.
 */
const InScheda = React.createContext(false);

export function SchedaEmbedProvider({ children }: { children: React.ReactNode }) {
    return <InScheda.Provider value={true}>{children}</InScheda.Provider>;
}

/** true se la pagina è mostrata dentro la scheda cliente nuova. */
export function useInScheda(): boolean {
    return React.useContext(InScheda);
}

/** Classi dello stile nuovo, usate dalle pagine quando sono nella scheda. */
export const PAPER = {
    card: 'rounded-xl border border-[#DEDAD0] bg-white',
    h2: 'text-base font-semibold text-[#0F0F0D]',
    h3: 'text-sm font-semibold text-[#0F0F0D]',
    muted: 'text-xs text-[#5A5850]',
    section: 'space-y-3',
    pill: (on: boolean) => `rounded-full px-3 py-1 text-[13px] font-semibold transition-colors disabled:opacity-50 ${on ? 'bg-[#0F0F0D] text-white' : 'text-[#5A5850] hover:text-[#0F0F0D]'}`,
    pillGroup: 'inline-flex flex-wrap gap-1 rounded-full border border-[#DEDAD0] bg-white p-[3px]',
    button: 'inline-flex items-center gap-1.5 rounded-full border border-[#DEDAD0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA] disabled:opacity-50',
} as const;

/** Colori dei grafici nello stile nuovo: nero, oro, verde, rosso, grigio. */
export const PAPER_CHART = {
    grid: '#ECE9E1',
    tick: '#77746B',
    bar: '#FFD21F',
    barSoft: '#ECE9E1',
    series: ['#0F0F0D', '#C9A100', '#1F8A5B', '#C4442A', '#77746B'],
    positive: '#1F8A5B',
    negative: '#C4442A',
    tooltip: { borderRadius: '10px', border: '1px solid #DEDAD0', boxShadow: 'none', fontSize: 12 },
} as const;
