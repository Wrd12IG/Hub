'use client';

import { useState, useEffect } from 'react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { SocialStrategy } from '@/lib/data';
import { getSocialStrategy, updateSocialStrategy, deleteSocialStrategy } from '@/lib/social-strategy-actions';
import { PaperHeader, PaperPage, PaperSection, paperBtn } from '@/components/paper';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { notFound, useParams, useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Bot,
    Save,
    Trash2,
    Archive,
    Send,
    History,
    Calendar,
    NotebookPen,
    Loader2,
    Sparkles,
    RefreshCcw
} from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import dynamic from 'next/dynamic';
const SocialStrategyResults = dynamic(
  () => import('@/components/social-strategy-results').then(m => ({ default: m.SocialStrategyResults })),
  { ssr: false }
);
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';

export default function SocialStrategyDetailPage() {
    const params = useParams();
    const router = useRouter();
    const { clients, users, isLoadingLayout } = useLayoutData();
    const { toast } = useToast();

    const [strategy, setStrategy] = useState<SocialStrategy | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [note, setNote] = useState('');
    const [isSavingNote, setIsSavingNote] = useState(false);

    useEffect(() => {
        const fetchStrategy = async () => {
            if (!params.id) return;
            setIsLoading(true);
            const data = await getSocialStrategy(params.id as string);
            if (data) {
                setStrategy(data);
                setNote(data.manualNotes || '');
            }
            setIsLoading(false);
        };
        fetchStrategy();
    }, [params.id]);

    if (isLoadingLayout || isLoading) {
        return <div className="p-8 flex justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
    }

    if (!strategy) {
        return notFound();
    }

    const client = clients.find(c => c.id === strategy.clientId);
    const creator = users.find(u => u.id === strategy.createdBy);

    const handleUpdateStatus = async (status: 'bozza' | 'inviata' | 'archiviata') => {
        try {
            await updateSocialStrategy(strategy.id, {
                status,
                sendDate: status === 'inviata' ? new Date().toISOString() : strategy.sendDate
            });
            setStrategy({ ...strategy, status, sendDate: status === 'inviata' ? new Date().toISOString() : strategy.sendDate });
            toast({ title: 'Aggiornato', description: `Stato cambiato in ${status}.` });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile aggiornare lo stato.', variant: 'destructive' });
        }
    };

    const handleSaveNote = async () => {
        setIsSavingNote(true);
        try {
            await updateSocialStrategy(strategy.id, { manualNotes: note });
            setStrategy({ ...strategy, manualNotes: note });
            toast({ title: 'Nota salvata', description: 'Le tue annotazioni sono state aggiornate.' });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile salvare la nota.', variant: 'destructive' });
        } finally {
            setIsSavingNote(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm('Sei sicuro di voler eliminare questa strategia?')) return;
        try {
            await deleteSocialStrategy(strategy.id);
            toast({ title: 'Eliminata', description: 'La strategia è stata rimossa.' });
            router.push('/social-strategies');
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile eliminare.', variant: 'destructive' });
        }
    };

    const STATUS: Record<string, { label: string; cls: string }> = {
        bozza: { label: 'Bozza', cls: 'border border-[#DEDAD0] text-[#5A5850]' },
        inviata: { label: 'Inviata', cls: 'bg-[#0F0F0D] text-white' },
        archiviata: { label: 'Archiviata', cls: 'bg-[#F3F1EA] text-[#77746B]' },
    };
    const st = STATUS[strategy.status] ?? { label: strategy.status, cls: 'border border-[#DEDAD0] text-[#5A5850]' };
    const approval = (strategy as any).clientApprovalStatus as string | undefined;
    const pill = 'rounded-full px-2.5 py-0.5 text-[12px] font-semibold';

    return (
        <PaperPage>
            <PaperHeader
                eyebrow={<Link href="/social-strategies" className="hover:text-[#0F0F0D]">Strategie social</Link>}
                title={strategy.periodLabel}
                description={<span className="inline-flex flex-wrap items-center gap-2">
                    <span>{client?.name || 'Cliente eliminato'} · <span className="capitalize">{strategy.frequency}</span></span>
                    <span className={cn(pill, st.cls)}>{st.label}</span>
                    {approval === 'approved' && <span className={cn(pill, 'bg-[#E3F3EA] text-[#1F8A5B]')}>Approvata dal cliente</span>}
                    {approval === 'feedback' && <span className={cn(pill, 'bg-[#FFF6D1] text-[#8A6A00]')}>Il cliente ha lasciato un commento</span>}
                    {approval === 'pending' && strategy.status === 'inviata' && <span className={cn(pill, 'border border-[#DEDAD0] text-[#77746B]')}>In attesa del cliente</span>}
                </span>}
                actions={<>
                    <Link href={`/social-strategies/new?duplicateId=${strategy.id}`} className={paperBtn.secondary}><RefreshCcw className="h-4 w-4" /> Rigenera o duplica</Link>
                    {strategy.status === 'bozza' && <button type="button" className={paperBtn.primary} onClick={() => handleUpdateStatus('inviata')}><Send className="h-4 w-4" /> Segna come inviata</button>}
                    {strategy.status !== 'archiviata' && <button type="button" className={paperBtn.secondary} onClick={() => handleUpdateStatus('archiviata')}><Archive className="h-4 w-4" /> Archivia</button>}
                    <button type="button" className={cn(paperBtn.icon, 'hover:text-[#C4442A]')} onClick={handleDelete} aria-label="Elimina la strategia"><Trash2 className="h-4 w-4" /></button>
                </>}
            />

            {(strategy as any).clientComments && (
                <p className="rounded-[14px] border border-[#DEDAD0] bg-[#FFF6D1] px-4 py-3 text-sm text-[#0F0F0D]">
                    <span className="font-semibold">Nota del cliente: </span>{(strategy as any).clientComments}
                </p>
            )}

            <div className="grid gap-6 md:grid-cols-4">
                <div className="md:col-span-3 space-y-6">
                    <SocialStrategyResults
                        result={strategy.outputJson}
                        clientName={client?.name}
                        clientId={strategy.clientId}
                        userId={strategy.createdBy}
                        strategyId={strategy.id}
                        periodLabel={strategy.periodLabel}
                        toneOfVoice={client?.socialProfile?.toneOfVoice}
                    />
                </div>

                <div className="space-y-6">
                    <PaperSection title="Informazioni">
                        <dl className="space-y-3 text-sm">
                            <div>
                                <dt className="text-[12px] text-[#77746B]">Generata il</dt>
                                <dd className="font-semibold text-[#0F0F0D]">{format(new Date(strategy.generationDate), 'dd MMM yyyy HH:mm', { locale: it })}</dd>
                            </div>
                            <div>
                                <dt className="text-[12px] text-[#77746B]">Creata da</dt>
                                <dd className="font-semibold text-[#0F0F0D]">{creator?.name || 'Sistema'}</dd>
                            </div>
                            {strategy.sendDate && (
                                <div>
                                    <dt className="text-[12px] text-[#77746B]">Inviata il</dt>
                                    <dd className="font-semibold text-[#1F8A5B]">{format(new Date(strategy.sendDate), 'dd MMM yyyy', { locale: it })}</dd>
                                </div>
                            )}
                        </dl>
                    </PaperSection>

                    <PaperSection title="Note">
                        <div className="space-y-3">
                            <Textarea
                                placeholder="Annotazioni dopo la generazione…"
                                className="min-h-[150px] text-sm"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                            />
                            <button type="button" className={cn(paperBtn.secondary, 'w-full justify-center')} onClick={handleSaveNote} disabled={isSavingNote || note === (strategy.manualNotes || '')}>
                                {isSavingNote ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salva le note
                            </button>
                        </div>
                    </PaperSection>

                    <PaperSection title="Dati di partenza">
                        <dl className="space-y-3 text-[13px] text-[#5A5850]">
                            <div>
                                <dt className="font-semibold text-[#0F0F0D]">Obiettivo</dt>
                                <dd>{strategy.periodObjective}</dd>
                            </div>
                            {strategy.periodEvents && (
                                <div>
                                    <dt className="font-semibold text-[#0F0F0D]">Eventi</dt>
                                    <dd>{strategy.periodEvents}</dd>
                                </div>
                            )}
                            {strategy.periodNotes && (
                                <div>
                                    <dt className="font-semibold text-[#0F0F0D]">Note</dt>
                                    <dd>{strategy.periodNotes}</dd>
                                </div>
                            )}
                        </dl>
                    </PaperSection>
                </div>
            </div>
        </PaperPage>
    );
}
