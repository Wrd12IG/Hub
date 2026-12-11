import { describe, expect, it } from 'vitest';
import { paroleDi, suggestActivities } from '@/lib/activity-suggest';

const available = ['Caricamento promozioni mese', 'Caricamento banner sito web', 'Creazione articolo/news sito web', 'Realizzazione Carosello', 'Montaggio video', 'Call Cliente'];
const tasks = [
    { title: 'Promo dicembre Fiat', activityType: 'Caricamento promozioni mese', clientId: 'lauto' },
    { title: 'promo novembre Jeep', activityType: 'Caricamento promozioni mese', clientId: 'lauto' },
    { title: 'Reel promo natale', activityType: 'Montaggio video', clientId: 'altro' },
    { title: 'articolo gomme invernali', activityType: 'Creazione articolo/news sito web', clientId: 'lauto' },
    { title: 'carosello orari natale', activityType: 'Realizzazione Carosello', clientId: 'lauto' },
];

describe('activity-suggest', () => {
    it('parole senza articoli, accenti e numeri', () => {
        expect(paroleDi('Il nuovo Articolo per la città 2026!')).toEqual(['articolo', 'citta']);
    });
    it('dal titolo: task simili dello stesso cliente in cima', () => {
        expect(suggestActivities({ title: 'promo gennaio Fiat', clientId: 'lauto', tasks, available })[0]).toBe('Caricamento promozioni mese');
    });
    it('il nome del tipo che contiene una parola del titolo', () => {
        expect(suggestActivities({ title: 'banner saldi', clientId: 'x', tasks, available })).toContain('Caricamento banner sito web');
        expect(suggestActivities({ title: 'nuovo articolo', clientId: 'x', tasks, available })[0]).toBe('Creazione articolo/news sito web');
    });
    it('senza titolo: i più usati per il cliente; solo tipi disponibili', () => {
        const s = suggestActivities({ title: '', clientId: 'lauto', tasks, available: available.filter((a) => a !== 'Realizzazione Carosello') });
        expect(s[0]).toBe('Caricamento promozioni mese');
        expect(s).not.toContain('Realizzazione Carosello');
        expect(suggestActivities({ title: '', clientId: null, tasks, available })).toEqual([]);
    });
});
