'use client';

import { selectableClients } from '@/lib/client-archive';
import { useState, useEffect, Suspense } from 'react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { SocialProfile, SocialStrategy } from '@/lib/data';
import { addSocialStrategy, getSocialStrategy } from '@/lib/social-strategy-actions';
import { PaperEmpty, PaperHeader, PaperPage, PaperSection, paperBtn } from '@/components/paper';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bot, Sparkles, Loader2, AlertTriangle, Save, Send, Target, Rocket, Megaphone, Briefcase, RefreshCw, CheckCircle2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import nextDynamic from 'next/dynamic';
import { getAuthHeaders } from '@/lib/client-api-auth';

const SocialStrategyResults = nextDynamic(
  () => import('@/components/social-strategy-results').then(m => ({ default: m.SocialStrategyResults })),
  { ssr: false }
);

const SOCIAL_HOLIDAYS: Record<string, string[]> = {
    'gennaio': ['Capodanno (1)', 'Epifania (6)', 'Blue Monday', 'Giorno della Memoria (27)'],
    'febbraio': ['San Valentino (14)', 'Carnevale', 'Giorno del Ricordo (10)', 'World Cancer Day (4)', 'Nutella Day (5)'],
    'marzo': ['Festa della Donna (8)', 'Festa del Papà (19)', 'San Patrizio (17)', 'Inizio Primavera (21)', 'Giorno della felicità (20)'],
    'aprile': ['Pesce d\'Aprile (1)', 'Pasqua', 'Pasquetta', 'Liberazione (25)', 'Giornata della Terra (22)', 'World Health Day (7)'],
    'maggio': ['Festa dei Lavoratori (1)', 'Festa della Mamma', 'World Red Cross Day (8)', 'Giornata dell\'Europa (9)'],
    'giugno': ['Festa della Repubblica (2)', 'Inizio Estate (21)', 'World Environment Day (5)', 'Ocean Day (8)', 'Pride Month'],
    'luglio': ['World Emoji Day (17)', 'Giornata dell\'Amicizia (30)', 'Amazon Prime Day'],
    'agosto': ['Ferragosto (15)', 'Giornata dell\'Umanità (19)', 'Gatto Day (8)'],
    'settembre': ['Inizio Scuole', 'Inizio Autunno (23)', 'Bicicletta Day (17)'],
    'ottobre': ['Halloween (31)', 'Festa dei Nonni (2)', 'World Mental Health Day (10)', 'Giornata del Pane (16)'],
    'novembre': ['Ognissanti (1)', 'Black Friday', 'Cyber Monday', 'Movember', 'Giorno della gentilezza (13)'],
    'dicembre': ['Immacolata (8)', 'Natale (25)', 'Santo Stefano (26)', 'San Silvestro (31)', 'Giorno dei Diritti Umani (10)']
};

const STRATEGY_PRESETS = [
    {
        id: 'launch',
        title: 'Lancio Prodotto/Servizio',
        icon: Rocket,
        period: 'Mese di Lancio',
        objective: 'Lancio sul mercato del nuovo servizio/prodotto. Focus su brand awareness, spiegazione dei benefici chiave e acquisizione primi clienti.',
        color: 'hover:border-blue-500/50 hover:bg-blue-500/5'
    },
    {
        id: 'growth',
        title: 'Growth & Engagement',
        icon: Sparkles,
        period: 'Piano Mensile Growth',
        objective: 'Aumentare l\'engagement organico e la community. Focus su Reels/TikTok di tendenza, format interattivi e domande nelle Storie.',
        color: 'hover:border-purple-500/50 hover:bg-purple-500/5'
    },
    {
        id: 'promo',
        title: 'Promozione Stagionale',
        icon: Megaphone,
        period: 'Campagna Promo / Saldi',
        objective: 'Generare vendite dirette e conversioni nel breve periodo. Focus su offerte a tempo, senso di scarsità e call to action chiare.',
        color: 'hover:border-amber-500/50 hover:bg-amber-500/5'
    },
    {
        id: 'b2b',
        title: 'B2B & Autorità',
        icon: Briefcase,
        period: 'Piano Posizionamento B2B',
        objective: 'Rafforzare l\'autorità e la credibilità nel settore B2B. Focus su case study di successo, articoli di approfondimento e posizionamento su LinkedIn.',
        color: 'hover:border-emerald-500/50 hover:bg-emerald-500/5'
    }
];

const GENERATION_STEPS = [
    { step: 1, text: 'Analisi profilo brand, target audience e tono di voce...', progress: 20 },
    { step: 2, text: 'Definizione pilastri di contenuto e messaggi chiave...', progress: 50 },
    { step: 3, text: 'Generazione calendario editoriale e format grafici/video...', progress: 80 },
    { step: 4, text: 'Finalizzazione idee WOW e KPI di rendimento...', progress: 95 }
];

function NewSocialStrategyForm() {
    const { clients, currentUser, isLoadingLayout } = useLayoutData();
    const [selectedClientId, setSelectedClientId] = useState<string>('');
    const [frequency, setFrequency] = useState<'settimanale' | 'mensile'>('mensile');
    const [periodLabel, setPeriodLabel] = useState('');
    const [objective, setObjective] = useState('');
    const [events, setEvents] = useState('');
    const [extraNotes, setExtraNotes] = useState('');

    const [isGenerating, setIsGenerating] = useState(false);
    const [generationStepIdx, setGenerationStepIdx] = useState(0);
    const [generatedResult, setGeneratedResult] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [errorDetails, setErrorDetails] = useState<string | null>(null);
    const [detectedMonth, setDetectedMonth] = useState<string | null>(null);
    const [selectedHolidays, setSelectedHolidays] = useState<string[]>([]);
    const [isRestoredDraft, setIsRestoredDraft] = useState(false);

    // Auto-load draft from localStorage on initial render
    useEffect(() => {
        try {
            const savedDraft = localStorage.getItem('social_strategy_draft');
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (parsed.clientId) setSelectedClientId(parsed.clientId);
                if (parsed.frequency) setFrequency(parsed.frequency);
                if (parsed.periodLabel) setPeriodLabel(parsed.periodLabel);
                if (parsed.objective) setObjective(parsed.objective);
                if (parsed.events) setEvents(parsed.events);
                if (parsed.extraNotes) setExtraNotes(parsed.extraNotes);
                setIsRestoredDraft(true);
            }
        } catch (e) {
            console.warn('Failed to restore strategy draft:', e);
        }
    }, []);

    // Auto-save form inputs to localStorage
    useEffect(() => {
        if (selectedClientId || periodLabel || objective) {
            const draft = {
                clientId: selectedClientId,
                frequency,
                periodLabel,
                objective,
                events,
                extraNotes,
                updatedAt: new Date().toISOString()
            };
            localStorage.setItem('social_strategy_draft', JSON.stringify(draft));
        }
    }, [selectedClientId, frequency, periodLabel, objective, events, extraNotes]);

    const clearDraft = () => {
        localStorage.removeItem('social_strategy_draft');
        setPeriodLabel('');
        setObjective('');
        setEvents('');
        setExtraNotes('');
        setIsRestoredDraft(false);
        toast({ title: 'Bozza Resettata', description: 'Tutti i campi sono stati svuotati.' });
    };

    const searchParams = useSearchParams();
    const router = useRouter();
    const { toast } = useToast();

    // Stepper timer during generation
    useEffect(() => {
        let interval: any;
        if (isGenerating) {
            setGenerationStepIdx(0);
            interval = setInterval(() => {
                setGenerationStepIdx(prev => (prev < GENERATION_STEPS.length - 1 ? prev + 1 : prev));
            }, 4500);
        }
        return () => clearInterval(interval);
    }, [isGenerating]);

    // Load defaults from URL
    useEffect(() => {
        const clientId = searchParams.get('clientId');
        if (clientId) setSelectedClientId(clientId);

        const duplicateId = searchParams.get('duplicateId');
        if (duplicateId) {
            const fetchOriginal = async () => {
                const original = await getSocialStrategy(duplicateId);
                if (original) {
                    setSelectedClientId(original.clientId);
                    setFrequency(original.frequency);
                    setObjective(original.periodObjective);
                    setEvents(original.periodEvents);
                    setExtraNotes(original.periodNotes);
                    setPeriodLabel(original.periodLabel + ' (Copia)');
                }
            };
            fetchOriginal();
        }
    }, [searchParams]);

    // Detect month from period label
    useEffect(() => {
        const lowerLabel = periodLabel.toLowerCase();
        const month = Object.keys(SOCIAL_HOLIDAYS).find(m => lowerLabel.includes(m));
        if (month !== detectedMonth) {
            setDetectedMonth(month || null);
            setSelectedHolidays([]);
        }
    }, [periodLabel, detectedMonth]);

    const toggleHoliday = (holiday: string) => {
        const newSelected = selectedHolidays.includes(holiday)
            ? selectedHolidays.filter(h => h !== holiday)
            : [...selectedHolidays, holiday];

        setSelectedHolidays(newSelected);
        const baseEvents = events.split(', ').filter(e => !Object.values(SOCIAL_HOLIDAYS).flat().includes(e) && e !== '');
        setEvents([...baseEvents, ...newSelected].join(', '));
    };

    const applyPreset = (preset: typeof STRATEGY_PRESETS[0]) => {
        setPeriodLabel(preset.period);
        setObjective(preset.objective);
        toast({ title: 'Template applicato', description: `Inizializzato con il modello "${preset.title}".` });
    };

    const selectedClient = clients.find(c => c.id === selectedClientId);

    useEffect(() => {
        if (selectedClient?.socialProfile?.frequencyDefault) {
            setFrequency(selectedClient.socialProfile.frequencyDefault);
        }
    }, [selectedClient]);

    const handleGenerate = async () => {
        if (!selectedClientId || !objective || !periodLabel) {
            toast({ title: 'Campi obbligatori', description: 'Seleziona un cliente e inserisci Periodo e Obiettivo.', variant: 'destructive' });
            return;
        }

        setIsGenerating(true);
        setError(null);
        setErrorDetails(null);
        setGeneratedResult(null);

        const profile = selectedClient?.socialProfile || {} as SocialProfile;

        const systemPrompt = `Sei un esperto di social media marketing e strategia digitale per agenzie web e comunicazione. 
Generi strategie professionali, altamente creative, concrete e actionable per i clienti. 
Rispondi SEMPRE in lingua italiana. 
Rispondi RIGOROSAMENTE SOLO con un oggetto JSON valido, senza blocchi markdown e senza commenti prima o dopo.`;

        const userPrompt = `Crea una strategia social e marketing completa per il seguente cliente.

PROFILO CLIENTE:
- Azienda: ${selectedClient?.name || 'Azienda'}
- Settore: ${profile.sector || 'Generico'}
- Piattaforme attive: ${profile.platforms?.join(', ') || 'Instagram, Facebook, LinkedIn'}
- Tono di voce: ${profile.toneOfVoice || 'Professionale ed empatico'}
- Target audience: ${profile.targetAudience || 'Target ampio interessato al settore'}
- Competitor principali: ${profile.competitors || 'N/D'}
- Cose da evitare: ${profile.thingsToAvoid || 'N/D'}
- Note permanenti: ${profile.aiInfo || 'N/D'}

DETTAGLI PERIODO CORRENTE:
- Frequenza: ${frequency}
- Periodo: ${periodLabel}
- Obiettivo: ${objective}
- Eventi/ricorrenze: ${events || 'Nessuno'}
- Note extra: ${extraNotes || 'Nessuna'}

ISTRUZIONI QUANTITATIVE:
- Se la frequenza è "settimanale", genera 4-5 post nel calendario.
- Se la frequenza è "mensile", genera 12-15 post bilanciati per coprire il mese sulle piattaforme del cliente.
- Ogni post deve avere formato specifico (Reel, Carosello, Foto, Infografica, Storia), topic rilevante, caption pronta e CTA d'impatto.

Genera il JSON con questa struttura esatta:
{
  "sommario_strategico": "descrizione panoramica 3-4 righe",
  "obiettivi": ["obiettivo 1", "obiettivo 2", "obiettivo 3"],
  "messaggio_chiave": "claim principale del periodo",
  "calendario": [
    {
      "giorno": "Lunedì 1",
      "piattaforma": "Instagram",
      "formato": "Reel",
      "topic": "argomento specifico",
      "caption": "testo completo del post",
      "cta": "call to action d'impatto"
    }
  ],
  "idee_wow": [
    {
      "titolo": "nome idea",
      "descrizione": "dettaglio esecuzione",
      "impatto_atteso": "risultato atteso"
    }
  ],
  "kpi": ["KPI 1", "KPI 2"],
  "testo_email": "email pronta da inviare al cliente per presentare la strategia"
}`;

        try {
            const headers = await getAuthHeaders();
            const response = await fetch('/api/social-strategy/generate', {
                method: 'POST',
                headers,
                body: JSON.stringify({ prompt: userPrompt, systemPrompt })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || data.details || 'Errore durante la generazione della strategia AI.');
            }

            setGeneratedResult(data);
            toast({ title: ' Strategia Generata!', description: 'Il piano editoriale AI è stato creato con successo.' });
        } catch (err: any) {
            setError(err.message || 'Si è verificato un errore durante la chiamata AI.');
            setErrorDetails(err.details || null);
            toast({ title: 'Errore Generazione AI', description: err.message, variant: 'destructive' });
        } finally {
            setIsGenerating(false);
        }
    };

    const handleSave = async (status: 'bozza' | 'inviata') => {
        if (!generatedResult || !currentUser) return;

        try {
            const strategyData: Omit<SocialStrategy, 'id'> = {
                clientId: selectedClientId,
                createdBy: currentUser.id,
                frequency,
                periodLabel,
                generationDate: new Date().toISOString(),
                sendDate: status === 'inviata' ? new Date().toISOString() : undefined,
                periodObjective: objective,
                periodEvents: events,
                periodNotes: extraNotes,
                outputJson: generatedResult,
                status
            };

            const id = await addSocialStrategy(strategyData);
            toast({ title: 'Salvata', description: 'Strategia salvata con successo.' });
            router.push(`/social-strategies/${id}`);
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile salvare la strategia.', variant: 'destructive' });
        }
    };

    if (isLoadingLayout) {
        return (
            <div className="p-12 flex justify-center items-center">
                <Loader2 className="animate-spin h-6 w-6 text-[#77746B]" />
            </div>
        );
    }

    return (
        <PaperPage>
            <PaperHeader
                eyebrow={<Link href="/social-strategies" className="hover:text-[#0F0F0D]">Strategie social</Link>}
                title="Nuova strategia social"
                description="Piano editoriale e strategia social per un cliente, scritti dall'AI a partire dal suo profilo e dall'obiettivo del periodo."
                actions={isRestoredDraft ? (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#DEDAD0] bg-white py-1 pl-3 pr-1 text-[13px] text-[#5A5850]">
                        <CheckCircle2 className="h-4 w-4 text-[#1F8A5B]" /> Bozza ripristinata
                        <button type="button" onClick={clearDraft} className="rounded-full px-2 py-1 text-[12px] font-semibold text-[#0F0F0D] hover:bg-[#F3F1EA]">Cancella bozza</button>
                    </span>
                ) : undefined}
            />

            {/* Modelli rapidi */}
            <PaperSection title="Parti da un modello" description="Compila obiettivo ed eventi con un modello, poi adattali.">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {STRATEGY_PRESETS.map(preset => {
                        const Icon = preset.icon;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => applyPreset(preset)}
                                className="flex items-start gap-3 rounded-[12px] border border-[#DEDAD0] bg-white p-3 text-left transition-colors hover:border-[#0F0F0D] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#FFD21F]"
                            >
                                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#77746B]" />
                                <span className="min-w-0">
                                    <span className="block truncate text-[13px] font-semibold text-[#0F0F0D]">{preset.title}</span>
                                    <span className="mt-0.5 line-clamp-2 block text-[12px] text-[#5A5850]">{preset.objective}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </PaperSection>

            {/* Main Form + Results Container */}
            <div className="grid gap-6 lg:grid-cols-12">
                {/* Left Column: Input Form */}
                <div className="lg:col-span-5 space-y-6">
                    <PaperSection title="Dati della strategia" description={selectedClient ? `Per ${selectedClient.name}: compila il periodo da pianificare.` : 'Compila i dati del periodo da pianificare.'}>
                        <div className="space-y-4">

                            {/* Client Selection */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Cliente *</Label>
                                <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                                    <SelectTrigger className="rounded-xl">
                                        <SelectValue placeholder="Seleziona un cliente..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {selectableClients(clients, selectedClientId).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => (
                                            <SelectItem key={c.id} value={c.id}>
                                                {c.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Client Social Profile Preview Card */}
                            {selectedClient && selectedClient.socialProfile && (
                                <div className="space-y-1.5 rounded-[12px] border border-[#ECE9E1] bg-[#FAF9F5] p-3 text-xs">
                                    <div className="flex items-center justify-between text-[#77746B]">
                                        <span className="font-semibold text-[#0F0F0D]">Profilo social salvato</span>
                                        <span>{selectedClient.socialProfile.sector || 'Settore N/D'}</span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                        {selectedClient.socialProfile.toneOfVoice && (
                                            <span className="rounded-full bg-[#F3F1EA] px-2 py-0.5 text-[12px] text-[#0F0F0D]">{selectedClient.socialProfile.toneOfVoice}</span>
                                        )}
                                        {selectedClient.socialProfile.platforms?.map(p => (
                                            <span key={p} className="rounded-full border border-[#DEDAD0] px-2 py-0.5 text-[12px] text-[#5A5850]">{p}</span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Frequency Toggle */}
                            <div className="flex items-center justify-between rounded-[12px] border border-[#ECE9E1] p-3">
                                <div>
                                    <p className="text-xs font-semibold text-[#0F0F0D]">Frequenza del piano</p>
                                    <p className="text-xs capitalize text-[#77746B]">{frequency} ({frequency === 'mensile' ? '12-15 post' : '4-5 post'})</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-[#5A5850]">Settimanale</span>
                                    <Switch
                                        checked={frequency === 'mensile'}
                                        onCheckedChange={(v) => setFrequency(v ? 'mensile' : 'settimanale')}
                                    />
                                    <span className="text-xs text-[#5A5850]">Mensile</span>
                                </div>
                            </div>

                            {/* Period Label */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Periodo *</Label>
                                <Input
                                    placeholder="es. Aprile 2026 · Settimana 14"
                                    value={periodLabel}
                                    onChange={(e) => setPeriodLabel(e.target.value)}
                                    className="rounded-xl"
                                />
                            </div>

                            {/* Main Objective */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Obiettivo del periodo *</Label>
                                <Textarea
                                    placeholder="Qual è il focus o risultato chiave di questo periodo?"
                                    className="min-h-[80px] rounded-xl text-xs"
                                    value={objective}
                                    onChange={(e) => setObjective(e.target.value)}
                                />
                            </div>

                            {/* Social Holidays / Events */}
                            <div className="space-y-2">
                                <Label className="text-xs font-semibold">Eventi e ricorrenze</Label>

                                {detectedMonth && SOCIAL_HOLIDAYS[detectedMonth] && (
                                    <div className="space-y-2 rounded-[12px] border border-[#ECE9E1] bg-[#FAF9F5] p-3">
                                        <p className="text-xs font-semibold text-[#5A5850]">Giornate da ricordare a {detectedMonth}: tocca per aggiungerle</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {SOCIAL_HOLIDAYS[detectedMonth].map(holiday => (
                                                <button
                                                    type="button"
                                                    key={holiday}
                                                    aria-pressed={selectedHolidays.includes(holiday)}
                                                    className={cn('rounded-full border px-2 py-0.5 text-[12px] transition-colors', selectedHolidays.includes(holiday) ? 'border-[#0F0F0D] bg-[#0F0F0D] text-white' : 'border-[#DEDAD0] bg-white text-[#0F0F0D] hover:border-[#0F0F0D]')}
                                                    onClick={() => toggleHoliday(holiday)}
                                                >
                                                    {holiday}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <Textarea
                                    placeholder="es. Black Friday, Saldi, Evento aziendale..."
                                    value={events}
                                    onChange={(e) => setEvents(e.target.value)}
                                    className="min-h-[60px] rounded-xl text-xs"
                                />
                            </div>

                            {/* Extra Notes */}
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Note / Istruzioni Extra (opzionale)</Label>
                                <Input
                                    placeholder="es. Spingere i Reel parlati, evitare sconti..."
                                    value={extraNotes}
                                    onChange={(e) => setExtraNotes(e.target.value)}
                                    className="rounded-xl text-xs"
                                />
                            </div>

                            {/* Generate Button */}
                            <button type="button" onClick={handleGenerate} disabled={isGenerating} className={cn(paperBtn.primary, 'h-11 w-full justify-center text-sm')}>
                                {isGenerating ? <><Loader2 className="h-4 w-4 animate-spin" /> Generazione in corso…</> : <><Sparkles className="h-4 w-4" /> Genera la strategia</>}
                            </button>
                        </div>
                    </PaperSection>
                </div>

                {/* Right Column: Output / Live Generation Stepper */}
                <div className="lg:col-span-7">
                    {isGenerating ? (
                        <PaperSection className="flex min-h-[440px] flex-col justify-center">
                            <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
                                <Bot className="h-10 w-10 text-[#77746B]" />
                                <div>
                                    <h3 className="text-base font-semibold text-[#0F0F0D]">Sto scrivendo la strategia</h3>
                                    <p className="mt-1 text-[13px] text-[#5A5850]">Parto dal profilo del cliente e dall&apos;obiettivo che hai indicato.</p>
                                </div>
                                <div className="w-full space-y-2">
                                    <div className="flex items-center justify-between text-[12px] font-semibold text-[#5A5850]">
                                        <span>Passo {GENERATION_STEPS[generationStepIdx].step} di {GENERATION_STEPS.length}</span>
                                        <span>{GENERATION_STEPS[generationStepIdx].progress}%</span>
                                    </div>
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3F1EA]">
                                        <div className="h-full rounded-full bg-[#FFD21F] transition-all duration-700 ease-out" style={{ width: `${GENERATION_STEPS[generationStepIdx].progress}%` }} />
                                    </div>
                                    <p className="text-[13px] text-[#0F0F0D]">{GENERATION_STEPS[generationStepIdx].text}</p>
                                </div>
                            </div>
                        </PaperSection>
                    ) : generatedResult ? (
                        <div className="space-y-6">
                            {/* Action Bar */}
                            <div className="sticky top-4 z-10 flex items-center justify-between gap-3 rounded-[14px] border border-[#DEDAD0] bg-white px-4 py-3">
                                <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F0F0D]">
                                    <CheckCircle2 className="h-4 w-4 text-[#1F8A5B]" /> Strategia pronta
                                </span>
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => handleSave('bozza')} className={paperBtn.secondary}><Save className="h-4 w-4" /> Salva bozza</button>
                                    <button type="button" onClick={() => handleSave('inviata')} className={paperBtn.primary}><Send className="h-4 w-4" /> Segna come inviata</button>
                                </div>
                            </div>

                            <SocialStrategyResults
                                result={generatedResult}
                                clientName={selectedClient?.name}
                                clientId={selectedClientId}
                                userId={currentUser?.id}
                                periodLabel={periodLabel}
                                toneOfVoice={selectedClient?.socialProfile?.toneOfVoice}
                            />
                        </div>
                    ) : error ? (
                        <PaperSection className="flex min-h-[440px] flex-col justify-center">
                            <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-8 text-center">
                                <ShieldAlert className="h-10 w-10 text-[#C4442A]" />
                                <h3 className="text-base font-semibold text-[#0F0F0D]">La strategia non è stata generata</h3>
                                <p className="text-[13px] text-[#5A5850]">{error}</p>
                                {errorDetails && <p className="max-w-md overflow-x-auto rounded-lg bg-[#F3F1EA] p-2 font-mono text-[12px] text-[#5A5850]">{errorDetails}</p>}
                                <button type="button" onClick={handleGenerate} className={paperBtn.secondary}><RefreshCw className="h-4 w-4" /> Riprova</button>
                            </div>
                        </PaperSection>
                    ) : (
                        <PaperSection className="flex min-h-[440px] flex-col justify-center">
                            <PaperEmpty>La strategia comparirà qui. Scegli un cliente, oppure parti da un modello qui sopra, e premi «Genera la strategia».</PaperEmpty>
                        </PaperSection>
                    )}
                </div>
            </div>
        </PaperPage>
    );
}

export default function NewSocialStrategyPage() {
    return (
        <Suspense fallback={<div className="p-8 flex justify-center"><Loader2 className="animate-spin h-6 w-6 text-[#77746B]" /></div>}>
            <NewSocialStrategyForm />
        </Suspense>
    );
}

export const dynamic = 'force-dynamic';
