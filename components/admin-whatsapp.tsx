'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy, Loader2 } from 'lucide-react';
import { PaperSection, PaperEmpty, paperBtn } from '@/components/paper';
import { useAuthFetch } from '@/hooks/useAuthFetch';

interface WaState {
    hasApiKey: boolean;
    apiKeySetAt: string | null;
    numbers: { phoneNumberId: string; display: string; name: string; connectedAt: string }[];
    manual: { createdAt: string | null } | null;
    webhookUrl: string;
    recent: { id: string; contactName: string; contactPhone: string; clientId: string | null; lastMessageAt: string; lastMessagePreview: string; lastDirection: string }[];
    manualSecret?: string;
}

const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

function CopyField({ label, value }: { label: string; value: string }) {
    const [done, setDone] = useState(false);
    return (
        <div className="flex flex-col gap-1">
            <span className="text-[12px] text-[#77746B]">{label}</span>
            <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-[#DEDAD0] bg-[#FAF9F5] px-3 py-2 text-[12px] text-[#0F0F0D]">{value}</code>
                <button type="button" className={paperBtn.icon} aria-label={`Copia ${label}`} onClick={() => { void navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}>
                    {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
            </div>
        </div>
    );
}

/** Impostazioni → WhatsApp: chiave di Kapso, collegamento dei numeri e controllo che i messaggi arrivino. Solo amministratori. */
export default function AdminWhatsapp() {
    const { authFetch } = useAuthFetch();
    const [state, setState] = useState<WaState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [apiKey, setApiKey] = useState('');
    const [manualSecret, setManualSecret] = useState<string | null>(null);
    const [importing, setImporting] = useState<{ saved: number; seen: number; done: boolean } | null>(null);

    const importa = async () => {
        let cursor: unknown = null;
        let saved = 0, seen = 0;
        setImporting({ saved, seen, done: false });
        try {
            for (let round = 0; round < 60; round++) {
                const res = await authFetch('/api/whatsapp/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'importHistory', cursor }) });
                const json = await res.json().catch(() => ({}));
                if (!res.ok) { toast.error(json.error || 'Lo storico non si è importato.'); setImporting(null); return; }
                saved += json.saved || 0; seen += json.seen || 0;
                setImporting({ saved, seen, done: !!json.done });
                if (json.done) break;
                cursor = json.cursor;
            }
            toast.success(saved ? `Storico importato: ${saved} messaggi` : 'Nessun messaggio nuovo nello storico');
            void load();
        } catch {
            toast.error('Lo storico non si è importato.');
            setImporting(null);
        }
    };

    const load = useCallback(async () => {
        const res = await authFetch('/api/whatsapp/settings');
        const json = await res.json().catch(() => ({}));
        if (!res.ok) { setError(json.error || 'Non riesco a leggere il collegamento.'); return; }
        setError(null);
        setState(json);
    }, [authFetch]);

    useEffect(() => { void load(); }, [load]);

    const act = async (action: string, extra: Record<string, unknown> = {}, ok?: string) => {
        setBusy(action);
        try {
            const res = await authFetch('/api/whatsapp/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) { toast.error(json.error || 'Qualcosa non ha funzionato.'); return; }
            setState(json);
            if (json.manualSecret) setManualSecret(json.manualSecret);
            if (ok) toast.success(ok);
        } finally {
            setBusy(null);
        }
    };

    if (error) return <PaperSection title="WhatsApp"><p className="text-sm text-[#5A5850]">{error}</p></PaperSection>;
    if (!state) return <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-[#77746B]" /></div>;

    return (
        <div className="flex flex-col gap-6">
            <PaperSection
                title="WhatsApp"
                description="I messaggi che i clienti mandano al numero WhatsApp dell'agenzia arrivano nell'Hub tramite Kapso. Li vede tutta la squadra nell'Inbox (WhatsApp nel menu); il collegamento qui lo gestisce chi amministra."
            >
                <ol className="flex flex-col gap-5">
                    <li className="flex flex-col gap-2">
                        <span className="text-sm font-semibold text-[#0F0F0D]">1. Chiave API di Kapso</span>
                        {state.hasApiKey ? (
                            <div className="flex flex-wrap items-center gap-3 text-sm text-[#5A5850]">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F2EA] px-2.5 py-1 text-[12px] font-semibold text-[#1E6B3A]"><Check className="h-3.5 w-3.5" /> Salvata</span>
                                {state.apiKeySetAt && <span>il {when(state.apiKeySetAt)}</span>}
                            </div>
                        ) : (
                            <>
                                <p className="text-[13px] text-[#5A5850]">La crei su Kapso da <b>Project → API keys</b>. Incollala qui: resta cifrata nell'Hub e non si rivede più.</p>
                                <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void act('saveKey', { apiKey }, 'Chiave salvata').then(() => setApiKey('')); }}>
                                    <input type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Chiave API di Kapso" aria-label="Chiave API di Kapso"
                                        className="h-9 min-w-[260px] flex-1 rounded-full border border-[#DEDAD0] bg-white px-4 text-[13px] text-[#0F0F0D] outline-none focus:border-[#0F0F0D]" />
                                    <button type="submit" className={paperBtn.primary} disabled={!apiKey.trim() || busy === 'saveKey'}>
                                        {busy === 'saveKey' && <Loader2 className="h-4 w-4 animate-spin" />} Salva e prova
                                    </button>
                                </form>
                            </>
                        )}
                    </li>

                    <li className="flex flex-col gap-2">
                        <span className="text-sm font-semibold text-[#0F0F0D]">2. Numeri collegati</span>
                        {state.numbers.length > 0 ? (
                            <ul className="flex flex-col divide-y divide-[#ECE9E1] rounded-xl border border-[#DEDAD0]">
                                {state.numbers.map((n) => (
                                    <li key={n.phoneNumberId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                                        <span className="font-semibold text-[#0F0F0D]">{n.display || n.phoneNumberId}{n.name && <span className="ml-2 font-normal text-[#5A5850]">{n.name}</span>}</span>
                                        <span className="text-[12px] text-[#77746B]">collegato il {when(n.connectedAt)}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-[13px] text-[#5A5850]">Nessun numero ancora. Dopo aver salvato la chiave, «Collega i numeri» prende da Kapso tutti i numeri del progetto e imposta dove mandare i messaggi.</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className={paperBtn.secondary} disabled={!state.hasApiKey || busy === 'connect'} onClick={() => void act('connect', {}, 'Numeri collegati')}>
                                {busy === 'connect' && <Loader2 className="h-4 w-4 animate-spin" />} {state.numbers.length ? 'Ricollega i numeri' : 'Collega i numeri'}
                            </button>
                        </div>
                    </li>

                    <li className="flex flex-col gap-2">
                        <span className="text-sm font-semibold text-[#0F0F0D]">3. Chat vecchie</span>
                        <p className="text-[13px] text-[#5A5850]">Porta nell'Hub i messaggi che Kapso ha ricevuto col collegamento (le chat condivise, fino a 6 mesi). Le conversazioni importate arrivano già lette e gestite; i messaggi già presenti si saltano, quindi si può rifare.</p>
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" className={paperBtn.secondary} disabled={!state.numbers.length || (importing !== null && !importing.done)} onClick={() => void importa()}>
                                {importing && !importing.done && <Loader2 className="h-4 w-4 animate-spin" />} Importa le chat vecchie
                            </button>
                            {importing && <span className="text-[12px] text-[#5A5850]">{importing.done ? 'Fatto' : 'In corso'}: {importing.seen} messaggi letti, {importing.saved} nuovi</span>}
                        </div>
                    </li>

                    <li className="flex flex-col gap-2">
                        <span className="text-sm font-semibold text-[#0F0F0D]">Collega a mano <span className="font-normal text-[#77746B]">(solo se un numero non compare sopra)</span></span>
                        <p className="text-[13px] text-[#5A5850]">Su Kapso, nelle impostazioni del numero, incolla questo indirizzo come destinazione del webhook e il codice segreto qui sotto.</p>
                        <CopyField label="Indirizzo del webhook" value={state.webhookUrl} />
                        {manualSecret ? (
                            <>
                                <CopyField label="Codice segreto (si vede solo adesso)" value={manualSecret} />
                                <p className="text-[12px] text-[#77746B]">Copialo subito su Kapso: chiusa questa pagina non si rivede. Se lo perdi, creane uno nuovo.</p>
                            </>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" className={paperBtn.secondary} disabled={busy === 'manualSecret'} onClick={() => void act('manualSecret')}>
                                    {state.manual ? 'Crea un nuovo codice segreto' : 'Crea il codice segreto'}
                                </button>
                                {state.manual && (
                                    <>
                                        <span className="text-[12px] text-[#77746B]">Codice attivo dal {when(state.manual.createdAt)}</span>
                                        <button type="button" className="text-[12px] font-semibold text-[#5A5850] underline underline-offset-2 hover:text-[#0F0F0D]" onClick={() => void act('removeManual', {}, 'Codice tolto')}>Toglilo</button>
                                    </>
                                )}
                            </div>
                        )}
                    </li>
                </ol>
            </PaperSection>

            <PaperSection
                title="Ultimi messaggi arrivati"
                description="Per controllare la prova: scrivi al numero da un telefono e ricarica."
                actions={<button type="button" className={paperBtn.secondary} onClick={() => void load()}>Ricarica</button>}
                flush
            >
                {state.recent.length === 0 ? (
                    <div className="p-5"><PaperEmpty>Ancora nessun messaggio. Quando arriva il primo lo vedi qui.</PaperEmpty></div>
                ) : (
                    <ul className="divide-y divide-[#ECE9E1]">
                        {state.recent.map((c) => (
                            <li key={c.id} className="flex flex-col gap-0.5 px-5 py-3">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="text-sm font-semibold text-[#0F0F0D]">{c.contactName || `+${c.contactPhone}`}
                                        <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.clientId ? 'bg-[#E6F2EA] text-[#1E6B3A]' : 'bg-[#F3F1EA] text-[#5A5850]'}`}>{c.clientId ? 'Cliente riconosciuto' : 'Da assegnare'}</span>
                                    </span>
                                    <span className="text-[12px] text-[#77746B]">{when(c.lastMessageAt)}</span>
                                </div>
                                <p className="truncate text-[13px] text-[#5A5850]">{c.lastDirection === 'out' ? 'Tu: ' : ''}{c.lastMessagePreview || '—'}</p>
                            </li>
                        ))}
                    </ul>
                )}
            </PaperSection>

            {state.hasApiKey && (
                <div>
                    <button type="button" className="text-[12px] font-semibold text-[#5A5850] underline underline-offset-2 hover:text-[#0F0F0D]" disabled={busy === 'disconnect'}
                        onClick={() => { if (window.confirm('Scollego WhatsApp? I messaggi smettono di arrivare nell\'Hub (quelli già arrivati restano).')) void act('disconnect', {}, 'WhatsApp scollegato'); }}>
                        Scollega WhatsApp dall'Hub
                    </button>
                </div>
            )}
        </div>
    );
}
