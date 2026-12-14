'use client';

import { PaperPage, PaperHeader, paperBtn } from '@/components/paper';
import { FilterBar, PillSelect, ResetLink } from '@/components/filter-bar';
import { selectableClients } from '@/lib/client-archive';
import { useState, useEffect, useMemo, Suspense } from 'react';
import { useLayoutData } from '@/app/(app)/layout-context';
import { SocialStrategy } from '@/lib/data';
import { getSocialStrategies, deleteSocialStrategy, updateSocialStrategy } from '@/lib/social-strategy-actions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Plus,
    Search,
    MoreHorizontal,
    Eye,
    Copy,
    Archive,
    Trash2,
    CheckCircle2,
    Clock
} from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { useSearchParams, useRouter } from 'next/navigation';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/components/ui/table';
import { SortButton, ariaSort, useTableSort } from '@/components/table-sort';

function SocialStrategiesList() {
    const { clients, users, isLoadingLayout } = useLayoutData();
    const [strategies, setStrategies] = useState<SocialStrategy[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const searchParams = useSearchParams();
    const router = useRouter();
    const { toast } = useToast();

    // Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [clientFilter, setClientFilter] = useState(searchParams.get('clientId') || 'all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [frequencyFilter, setFrequencyFilter] = useState('all');

    useEffect(() => {
        const fetchStrategies = async () => {
            setIsLoading(true);
            const data = await getSocialStrategies();
            setStrategies(data);
            setIsLoading(false);
        };
        fetchStrategies();
    }, []);

    const filteredStrategies = useMemo(() => {
        return strategies.filter(s => {
            const matchesSearch = (s?.periodLabel || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
                (clients.find(c => c.id === s.clientId)?.name || '').toLowerCase().includes(searchQuery.toLowerCase());
            const matchesClient = clientFilter === 'all' || s.clientId === clientFilter;
            const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
            const matchesFreq = frequencyFilter === 'all' || s.frequency === frequencyFilter;

            return matchesSearch && matchesClient && matchesStatus && matchesFreq;
        });
    }, [strategies, searchQuery, clientFilter, statusFilter, frequencyFilter, clients]);
    const strategyTable = useTableSort(filteredStrategies, {
        client: { value: (s: any) => clients.find((c) => c.id === s.clientId)?.name },
        period: { value: (s: any) => s.periodLabel },
        frequency: { value: (s: any) => s.frequency },
        creator: { value: (s: any) => users.find((u) => u.id === s.createdBy)?.name },
        generated: { value: (s: any) => (s.generationDate ? new Date(s.generationDate) : null), numeric: true },
        status: { value: (s: any) => s.status },
    });

    const handleDelete = async (id: string) => {
        if (!confirm('Sei sicuro di voler eliminare questa strategia?')) return;
        try {
            await deleteSocialStrategy(id);
            setStrategies(prev => prev.filter(s => s.id !== id));
            toast({ title: 'Eliminata', description: 'Strategia eliminata con successo.' });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile eliminare la strategia.', variant: 'destructive' });
        }
    };

    const handleArchive = async (id: string) => {
        try {
            await updateSocialStrategy(id, { status: 'archiviata' });
            setStrategies(prev => prev.map(s => s.id === id ? { ...s, status: 'archiviata' } : s));
            toast({ title: 'Archiviata', description: 'Strategia spostata in archivio.' });
        } catch (error) {
            toast({ title: 'Errore', description: 'Impossibile archiviare la strategia.', variant: 'destructive' });
        }
    };

    const handleDuplicate = (strategy: SocialStrategy) => {
        router.push(`/social-strategies/new?duplicateId=${strategy.id}`);
    };

    if (isLoadingLayout || isLoading) {
        return <div className="p-8 flex justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
    }

    return (
        <PaperPage>
            <PaperHeader
                eyebrow={<>Contenuti · Strategie social · {filteredStrategies.length} {filteredStrategies.length === 1 ? 'strategia' : 'strategie'}</>}
                title="Strategie social"
                description="Le strategie di marketing generate con l'AI per ogni cliente: si aprono, si duplicano e si inviano."
                actions={<Link href="/social-strategies/new" className={paperBtn.primary}><Plus className="h-4 w-4" /> Nuova strategia</Link>}
            />

            <FilterBar>
                <label className="relative inline-flex h-9 items-center">
                    <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#77746B]" aria-hidden="true" />
                    <input placeholder="Cerca periodo o cliente" aria-label="Cerca periodo o cliente" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                        className="h-9 w-[240px] rounded-full border border-[#DEDAD0] bg-white pl-9 pr-3 text-[13px] outline-none focus:border-[#0F0F0D]" />
                </label>
                <PillSelect label="Cliente" value={clientFilter} onChange={(v) => setClientFilter(v || 'all')} allLabel="tutti"
                    options={selectableClients(clients, clientFilter).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(c => ({ value: c.id, label: c.name }))} />
                <PillSelect label="Stato" value={statusFilter} onChange={(v) => setStatusFilter(v || 'all')} allLabel="tutti"
                    options={[{ value: 'bozza', label: 'Bozza' }, { value: 'inviata', label: 'Inviata' }, { value: 'archiviata', label: 'Archiviata' }]} />
                <PillSelect label="Frequenza" value={frequencyFilter} onChange={(v) => setFrequencyFilter(v || 'all')} allLabel="tutte"
                    options={[{ value: 'settimanale', label: 'Settimanale' }, { value: 'mensile', label: 'Mensile' }]} />
                {(clientFilter !== 'all' || statusFilter !== 'all' || frequencyFilter !== 'all' || searchQuery) && <ResetLink onClick={() => { setClientFilter('all'); setStatusFilter('all'); setFrequencyFilter('all'); setSearchQuery(''); }} />}
            </FilterBar>

            <div className="overflow-hidden rounded-[14px] border border-[#DEDAD0] bg-white">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'client')}><SortButton label="Cliente" sortKey="client" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'period')}><SortButton label="Periodo" sortKey="period" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'frequency')}><SortButton label="Frequenza" sortKey="frequency" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'creator')}><SortButton label="Creata da" sortKey="creator" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'generated')}><SortButton label="Generata il" sortKey="generated" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead aria-sort={ariaSort(strategyTable.sort, 'status')}><SortButton label="Stato" sortKey="status" sort={strategyTable.sort} onSort={strategyTable.toggle} /></TableHead>
                            <TableHead className="text-right">Azioni</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {strategyTable.view.map((s) => {
                            const client = clients.find(c => c.id === s.clientId);
                            const creator = users.find(u => u.id === s.createdBy);

                            return (
                                <TableRow key={s.id} className="cursor-pointer group hover:bg-muted/50 transition-colors" onClick={() => router.push(`/social-strategies/${s.id}`)}>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <div className="h-2 w-2 rounded-full" style={{ backgroundColor: client?.color || '#ccc' }} />
                                            <span className="font-medium">{client?.name || 'Cliente eliminato'}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="font-medium text-xs md:text-sm">{s.periodLabel}</TableCell>
                                    <TableCell className="capitalize text-xs">{s.frequency}</TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold" style={{ backgroundColor: (creator?.color || '#ccc') + '20', color: creator?.color }}>
                                                {creator?.name.charAt(0) || 'U'}
                                            </div>
                                            <span className="text-xs">{creator?.name || 'Sistema'}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-xs text-muted-foreground">
                                        {format(new Date(s.generationDate), 'dd MMM yyyy HH:mm', { locale: it })}
                                    </TableCell>
                                    <TableCell>
                                        <Badge variant={s.status === 'inviata' ? 'default' : s.status === 'archiviata' ? 'secondary' : 'outline'} className="text-xs whitespace-nowrap">
                                            {s.status === 'inviata' ? <CheckCircle2 className="mr-1 h-3 w-3" /> : <Clock className="mr-1 h-3 w-3" />}
                                            {s.status}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon">
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Azioni</DropdownMenuLabel>
                                                <DropdownMenuItem onClick={() => router.push(`/social-strategies/${s.id}`)}>
                                                    <Eye className="mr-2 h-4 w-4" /> Apri
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => handleDuplicate(s)}>
                                                    <Copy className="mr-2 h-4 w-4" /> Duplica
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem onClick={() => handleArchive(s.id)}>
                                                    <Archive className="mr-2 h-4 w-4" /> Archivia
                                                </DropdownMenuItem>
                                                <DropdownMenuItem className="text-destructive focus:bg-destructive/10" onClick={() => handleDelete(s.id)}>
                                                    <Trash2 className="mr-2 h-4 w-4" /> Elimina
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                        {filteredStrategies.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                                    Nessuna strategia con questi filtri.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </PaperPage>
    );
}

export default function SocialStrategiesPage() {
    return (
        <Suspense fallback={<div className="p-8 flex justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>}>
            <SocialStrategiesList />
        </Suspense>
    );
}

export const dynamic = 'force-dynamic';
