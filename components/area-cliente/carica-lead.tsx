'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { cn } from '@/lib/utils';

type Mese = { month: string; lead: number; preventivo: number; vendita: number; importedAt: string; fileName: string };

const card = 'rounded-2xl border border-[#DEDAD0] bg-white';
const meseLabel = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
const giorno = (iso: string) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '');

/**
 * Area cliente dei concessionari: il cliente carica il CSV «provenienza lead» del suo gestionale e i numeri entrano nel
 * report del mese (lib/dealer-kpi/import-csv.ts), senza mandarci il file per mail.
 */
export function CaricaLead({ clientId }: { clientId: string }) {
    const { authFetch } = useAuthFetch();
    const [mesi, setMesi] = useState<Mese[] | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const r = await authFetch(`/api/clients/${clientId}/dealer-kpi/import`);
            const j = await r.json();
            if (r.ok) setMesi(j.months ?? []);
        } catch { setMesi([]); }
    }, [authFetch, clientId]);
    useEffect(() => { void load(); }, [load]);

    const carica = async (file: File) => {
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

    return (
        <section aria-label="I lead dal vostro gestionale" className={cn(card, 'flex flex-col gap-4 p-5 sm:p-6')}>
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                    <h2 className="text-base font-semibold text-[#0F0F0D]">I lead dal vostro gestionale</h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#5A5850]">
                        Esportate dal gestionale il report «Provenienza lead» del mese in formato CSV e caricatelo qui: lead, preventivi e contratti
                        per fonte e campagna entrano nel vostro report e li usiamo per capire quali canali portano vendite.
                    </p>
                </div>
                <label className={cn('inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0F0F0D] px-4 text-sm font-semibold text-white hover:bg-black focus-within:outline focus-within:outline-[3px] focus-within:outline-[#FFD21F]', busy && 'pointer-events-none opacity-60')}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
                    {busy ? 'Carico…' : 'Carica il CSV'}
                    <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void carica(f); }} />
                </label>
            </div>
            {mesi && mesi.length > 0 && (
                <ul className="flex flex-col divide-y divide-[#ECE9E1] rounded-xl border border-[#ECE9E1]">
                    {mesi.slice(0, 6).map((m) => (
                        <li key={m.month} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                            <span className="font-semibold capitalize text-[#0F0F0D]">{meseLabel(m.month)}</span>
                            <span className="tabular-nums text-[#5A5850]">{m.lead} lead · {m.preventivo} preventivi · {m.vendita} contratti</span>
                            <span className="text-xs text-[#77746B]">caricato il {giorno(m.importedAt)}</span>
                        </li>
                    ))}
                </ul>
            )}
            {mesi && mesi.length === 0 && <p className="text-sm text-[#77746B]">Non avete ancora caricato nessun mese.</p>}
        </section>
    );
}
