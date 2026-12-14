'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { PaperPage, PaperHeader } from '@/components/paper';
import { Segmented } from '@/components/filter-bar';
import { DocumentsTable } from '@/components/documents-table';
import { AssetsGallery } from '@/components/assets-gallery';

// Documenti e Media leggono gli stessi allegati dei task: una pagina sola, due viste.
export function DocumentsHub() {
    const router = useRouter();
    const params = useSearchParams();
    const tab = params.get('tab') === 'media' ? 'media' : 'elenco';

    const onTabChange = (value: string) => {
        const next = new URLSearchParams(params.toString());
        if (value === 'media') next.set('tab', 'media');
        else { next.delete('tab'); next.delete('client'); }
        router.replace(`/documents${next.toString() ? `?${next}` : ''}`, { scroll: false });
    };

    return (
        <PaperPage>
            <PaperHeader
                eyebrow="Contenuti · Documenti"
                title="Documenti e media"
                description="Tutti gli allegati dei task: come archivio da filtrare o come galleria."
                actions={<Segmented value={tab} onChange={onTabChange} options={[{ value: 'elenco', label: 'Archivio' }, { value: 'media', label: 'Galleria' }]} />}
            />
            <Tabs value={tab} onValueChange={onTabChange}>
                <TabsContent value="elenco" className="mt-0"><DocumentsTable /></TabsContent>
                <TabsContent value="media" className="mt-0"><AssetsGallery /></TabsContent>
            </Tabs>
        </PaperPage>
    );
}
