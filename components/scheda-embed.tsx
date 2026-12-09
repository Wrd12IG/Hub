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
    card: 'rounded-xl border border-[#DCD8CE] bg-white',
    h2: 'text-base font-semibold text-[#141518]',
    h3: 'text-sm font-semibold text-[#141518]',
    muted: 'text-xs text-[#5F626B]',
    section: 'space-y-3',
    pill: (on: boolean) => `rounded-full px-3 py-1 text-[13px] font-semibold transition-colors disabled:opacity-50 ${on ? 'bg-[#141518] text-white' : 'text-[#5F626B] hover:text-[#141518]'}`,
    pillGroup: 'inline-flex flex-wrap gap-1 rounded-full border border-[#DCD8CE] bg-white p-[3px]',
    button: 'inline-flex items-center gap-1.5 rounded-full border border-[#DCD8CE] bg-white px-3 py-1.5 text-xs font-semibold text-[#141518] hover:bg-[#F3F1EB] disabled:opacity-50',
} as const;

/** Colori dei grafici nello stile nuovo: nero, oro, verde, rosso, grigio. */
export const PAPER_CHART = {
    grid: '#ECE9E1',
    tick: '#7E818A',
    bar: '#F5C518',
    barSoft: '#ECE9E1',
    series: ['#141518', '#C9A100', '#1F8A5B', '#C4442A', '#7E818A'],
    positive: '#1F8A5B',
    negative: '#C4442A',
    tooltip: { borderRadius: '10px', border: '1px solid #DCD8CE', boxShadow: 'none', fontSize: 12 },
} as const;
