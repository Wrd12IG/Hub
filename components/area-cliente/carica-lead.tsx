'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { previousMonthKey } from '@/lib/manual-kpis';
import { cn } from '@/lib/utils';

type Mese = { month: string; lead: number; preventivo: number; vendita: number; importedAt: string; fileName: string };

const meseLabel = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
const giorno = (iso: string) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '');

/** I mesi già caricati e il caricamento, condivisi tra il riquadro dei risultati e il promemoria della home. */
function useCaricaLead(clientId: string) {
    const { authFetch } = useAuthFetch();
    const [mesi, setMesi] = useState<Mese[] | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(async () => {
        try {
            const r = await authFetch(`/api/clients/${clientId}/dealer-kpi/import`);
            const j = await r.json();
            setMesi(r.ok ? j.months ?? [] : []);
        } catch { setMesi([]); }
    }, [authFetch, clientId]);
    useEffect(() => { void load(); }, [load]);
    const carica = async (file: File) => {
        if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { toast.error('Serve il file CSV esportato dal gestionale.'); return; }
        setBusy(true);
        try {
            const csv = await file.text();
            const r = await authFetch(`/api/clients/${clientId}/dealer-kpi/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv, fileName: file.name }) });
            const j = await r.json();
            if (!r.ok) throw new Error(j?.error || 'Caricamento non riuscito.');
            const ms = j.months as Mese[];
            toast.success(`Caricato ${ms.map((m) => `${meseLabel(m.month)}: ${m.lead} lead, ${m.vendita} contratti`).join(' · ')}. Grazie!`);
            await load();
        } catch (e) { toast.error(e instanceof Error ? e.message : 'Caricamento non riuscito.'); } finally { setBusy(false); }
    };
    const mancante = previousMonthKey();
    const manca = mesi !== null && !mesi.some((m) => m.month === mancante);
    return { mesi, busy, carica, mancante, manca };
}

/**
 * Area cliente dei concessionari: il cliente carica il CSV «provenienza lead» del suo gestionale (trascinandolo o
 * scegliendolo) e i numeri entrano nel report del mese (lib/dealer-kpi/import-csv.ts). In cima ai risultati, ben in vista.
 */
export function CaricaLead({ clientId }: { clientId: string }) {
    const { mesi, busy, carica, mancante, manca } = useCaricaLead(clientId);
    const [over, setOver] = useState(false);

    return (
        <section id="carica-lead" aria-label="Carica i lead del gestionale" className={cn('flex flex-col gap-4 rounded-2xl border-2 p-5 sm:p-6', manca ? 'border-[#FFD21F] bg-[#FFF6D1]' : 'border-[#DEDAD0] bg-white')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-2xl">
                    <h2 className="text-lg font-semibold text-[#0F0F0D]">
                        {manca ? `Caricate i lead di ${meseLabel(mancante)}` : 'I lead dal vostro gestionale'}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#5A5850]">
                        Ogni mese esportate dal gestionale il report «Provenienza lead» in CSV e caricatelo qui: lead, preventivi e contratti
                        per fonte e campagna entrano nel vostro report e ci dicono quali canali portano vendite.
                    </p>
                </div>
                {!manca && mesi && mesi.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F2EA] px-3 py-1 text-[13px] font-semibold text-[#1E6B3A]">
                        <CheckCircle2 className="h-4 w-4" aria-hidden /> {meseLabel(mesi[0].month)} caricato
                    </span>
                )}
            </div>

            <label
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f && !busy) void carica(f); }}
                className={cn('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-[#FFD21F]',
                    over ? 'border-[#0F0F0D] bg-white' : 'border-[#B8B5AC] bg-white/70 hover:border-[#0F0F0D] hover:bg-white', busy && 'pointer-events-none opacity-60')}>
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0F0F0D] text-white">
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Upload className="h-5 w-5" aria-hidden />}
                </span>
                <span className="text-base font-semibold text-[#0F0F0D]">{busy ? 'Sto caricando il file…' : 'Trascina qui il file CSV oppure clicca per sceglierlo'}</span>
                <span className="text-[13px] text-[#77746B]">Il report «Provenienza lead» del mese, così come esce dal gestionale</span>
                <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void carica(f); }} />
            </label>

            {mesi && mesi.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <p className="text-[13px] font-semibold text-[#5A5850]">Mesi già caricati</p>
                    <ul className="flex flex-col divide-y divide-[#ECE9E1] rounded-xl border border-[#ECE9E1] bg-white">
                        {mesi.slice(0, 6).map((m) => (
                            <li key={m.month} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                                <span className="font-semibold capitalize text-[#0F0F0D]">{meseLabel(m.month)}</span>
                                <span className="tabular-nums text-[#5A5850]">{m.lead} lead · {m.preventivo} preventivi · {m.vendita} contratti</span>
                                <span className="text-xs text-[#77746B]">caricato il {giorno(m.importedAt)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

/** In home: se manca il mese appena chiuso, un promemoria in vista con il pulsante per caricarlo subito. */
export function PromemoriaLead({ clientId }: { clientId: string }) {
    const { busy, carica, mancante, manca } = useCaricaLead(clientId);
    if (!manca) return null;
    return (
        <section aria-label="Caricate i lead del mese" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#FFD21F] bg-[#FFF6D1] px-5 py-4">
            <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0F0F0D] text-white"><Upload className="h-4 w-4" aria-hidden /></span>
                <div>
                    <p className="text-[15px] font-semibold text-[#0F0F0D]">Mancano i lead di {meseLabel(mancante)}</p>
                    <p className="text-[13px] text-[#5A5850]">Caricate il CSV «Provenienza lead» del gestionale: ci vuole un minuto.</p>
                </div>
            </div>
            <div className="flex items-center gap-2">
                <label className={cn('inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0F0F0D] px-4 text-sm font-semibold text-white hover:bg-black focus-within:outline focus-within:outline-[3px] focus-within:outline-[#0F0F0D]', busy && 'pointer-events-none opacity-60')}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />} {busy ? 'Carico…' : 'Carica il CSV'}
                    <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void carica(f); }} />
                </label>
                <Link href={`/clients/${clientId}/risultati#carica-lead`} className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[#6B5300] hover:underline">Dettagli <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
            </div>
        </section>
    );
}
