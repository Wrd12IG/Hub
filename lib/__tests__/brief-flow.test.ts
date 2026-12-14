import { describe, expect, it } from 'vitest';
import { briefProgress, briefStatusFromTasks, isPostTask, pedContentFromTask, proposeBriefTasks, routeOnApproval } from '@/lib/brief-flow';

const types = [
    { name: 'Creazione post social', category: 'Social' },
    { name: 'Realizzazione grafica', category: 'Grafica e video' },
    { name: 'Creazione landing page', category: 'Sito web' },
];

describe('proposeBriefTasks', () => {
    it('propone un task per servizio, col tipo più vicino e «post» se il tipo è Social', () => {
        const out = proposeBriefTasks({
            brief: { title: 'Promo Natale', clientId: 'c1', deadline: '2026-12-20T00:00:00.000Z', selectedServiceIds: ['s2', 's1'], mainObjective: 'Vendere di più' },
            services: [{ id: 's1', name: 'Landing page' }, { id: 's2', name: 'Post social' }],
            activityTypes: types,
        });
        expect(out.map((p) => p.title)).toEqual(['Post social · Promo Natale', 'Landing page · Promo Natale']);
        expect(out[0]).toMatchObject({ activityType: 'Creazione post social', isPost: true, dueDate: '2026-12-20' });
        expect(out[1]).toMatchObject({ activityType: 'Creazione landing page', isPost: false });
        expect(out[0].description).toContain('Obiettivo: Vendere di più');
    });
    it('senza servizi propone un task col titolo del brief', () => {
        const out = proposeBriefTasks({ brief: { projectName: 'Sito nuovo' }, services: [], activityTypes: types });
        expect(out).toHaveLength(1);
        expect(out[0].title).toBe('Sito nuovo');
    });
});

describe('isPostTask', () => {
    it('vale la scelta sul task, altrimenti l\'area del tipo', () => {
        expect(isPostTask({ activityType: 'Creazione post social' }, types)).toBe(true);
        expect(isPostTask({ activityType: 'Creazione post social', isPost: false }, types)).toBe(false);
        expect(isPostTask({ activityType: 'Realizzazione grafica', isPost: true }, types)).toBe(true);
        expect(isPostTask({ activityType: 'Sconosciuto' }, types)).toBe(false);
    });
});

describe('briefStatusFromTasks', () => {
    it('segue i task: tutti approvati = consegnato, altrimenti in lavorazione; annullati esclusi; bozza resta', () => {
        expect(briefStatusFromTasks('Inviato', [])).toBe('Inviato');
        expect(briefStatusFromTasks('Inviato', [{ status: 'Da Fare' }])).toBe('In Lavorazione');
        expect(briefStatusFromTasks('In Lavorazione', [{ status: 'Approvato' }, { status: 'Annullato' }])).toBe('Consegnato');
        expect(briefStatusFromTasks('Consegnato', [{ status: 'Approvato' }, { status: 'In Approvazione Cliente' }])).toBe('In Lavorazione');
        expect(briefStatusFromTasks('Bozza', [{ status: 'Approvato' }])).toBe('Bozza');
        expect(briefProgress([{ status: 'Approvato' }, { status: 'Da Fare' }, { status: 'Annullato' }])).toEqual({ done: 1, total: 2 });
    });
});

describe('routeOnApproval', () => {
    it('post → PED, non post → cliente, solo per i task dei brief e all\'approvazione interna', () => {
        expect(routeOnApproval({ briefId: 'b', isPost: true, status: 'In Approvazione' }, 'Approvato')).toBe('ped');
        expect(routeOnApproval({ briefId: 'b', isPost: false, status: 'In Approvazione' }, 'Approvato')).toBe('cliente');
        expect(routeOnApproval({ briefId: 'b', isPost: false, status: 'In Approvazione Cliente' }, 'Approvato')).toBeNull();
        expect(routeOnApproval({ isPost: false, status: 'In Approvazione' }, 'Approvato')).toBeNull();
        expect(routeOnApproval({ briefId: 'b', isPost: false, status: 'Da Fare' }, 'In Lavorazione')).toBeNull();
    });
});

describe('pedContentFromTask', () => {
    it('contenuto approvato nella data di uscita, con le immagini allegate e il brief nel focus', () => {
        const c = pedContentFromTask({ id: 't1', title: 'Post Natale', clientId: 'c1', dueDate: '2026-12-18', publicationDate: '2026-12-20', attachments: [{ url: 'https://x/a.jpg' } as any, { url: 'https://x/b.pdf' } as any] }, 'Obiettivo: vendere');
        expect(c).toMatchObject({ topic: 'Post Natale', status: 'Approvato', publicationDate: '2026-12-20', taskId: 't1', imageUrls: ['https://x/a.jpg'], focus: 'Obiettivo: vendere', copy: '' });
    });
});

describe('activityForService', () => {
    const real = [
        { name: 'Creazione Landing  Page', category: 'Sito web' }, { name: 'Creazione sito web', category: 'Sito web' }, { name: 'Modifca sito web', category: 'Sito web' },
        { name: 'Programmazione post', category: 'Social' }, { name: 'Realizzazione Carosello', category: 'Social' }, { name: 'Creazione IG stories', category: 'Social' },
        { name: 'Realizzazione grafica', category: 'Grafica e video' }, { name: 'Realizzazione logo', category: 'Grafica e video' }, { name: 'Montaggio video', category: 'Grafica e video' },
        { name: 'Shooting', category: 'Grafica e video' }, { name: 'Creazione DEM', category: 'ADV ed email' },
    ];
    it('non si fa ingannare da «creazione» e usa gli indizi', async () => {
        const { activityForService } = await import('@/lib/brief-flow');
        expect(activityForService('Creazione contenuti social', real)).toBe('Programmazione post');
        expect(activityForService('Landing page', real)).toBe('Creazione Landing  Page');
        expect(activityForService('Flyer e volantini', real)).toBe('Realizzazione grafica');
        expect(activityForService('Progettazione logo (nuovo o restyling)', real)).toBe('Realizzazione logo');
        expect(activityForService('Video per social (reels, stories)', real)).toBe('Montaggio video');
        expect(activityForService('Foto per social media', real)).toBe('Shooting');
        expect(activityForService('Campagne DEM', real)).toBe('Creazione DEM');
        expect(activityForService('Restyling sito esistente', real)).toBe('Modifca sito web');
        expect(activityForService('Ufficio stampa', real)).toBe('');
    });
});
