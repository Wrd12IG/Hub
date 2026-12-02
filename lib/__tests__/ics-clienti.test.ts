import { describe, expect, it } from 'vitest';
import { clienteDaTitolo, riconosciEvento, risorsaDaTitolo } from '@/lib/ics-clienti';

const C = [
    'AUTOFORMULA', 'AUTOSTRIATTO SRL', 'BETTIN - BGF SRL', 'BRIANZA SERRAMENTI', 'CENTRO CARCAZZARO', 'CITY MOTORS', 'DALMA FOR YOU',
    'EUROPEA AUTO SUZUKI', 'Edilproposte CESATE - CERCO VENDO AFFITTO CASA', "GRUPPO L'AUTO", 'MANGIAFUOCO RISTORANTE', 'MARTIGNONI',
    'MEDICAL - PARAFARMACIA', 'MEDICAL SPA - AMBULATORIO', 'OSTARIA ALLA TORRE', 'QUACQUARELLI', 'ROVI', 'BAOLI EMEA S.P.A.', 'YAMAHA MOTORTIMES',
    'LUCA E ANDREA BAR', "L'ALTRO LUCA E ANDREA",
].map((name, i) => ({ id: `c${i}`, name }));
const nome = (t: string) => clienteDaTitolo(t, C)?.name ?? null;

describe('clienteDaTitolo', () => {
    it('riconosce il cliente anche con prefissi, orari e refusi', () => {
        expect(nome('CAZZARO')).toBe('CENTRO CARCAZZARO');
        expect(nome('A.CENTRO CARCAZZARO SHOOTING MATTINA')).toBe('CENTRO CARCAZZARO');
        expect(nome('AUTOSTRIATTTO')).toBe('AUTOSTRIATTO SRL');
        expect(nome('A. SHOOTING ROVI')).toBe('ROVI');
        expect(nome('DALMA H14')).toBe('DALMA FOR YOU');
        expect(nome('DALMA con ANDRE')).toBe('DALMA FOR YOU');
        expect(nome('shooting youtube city motors')).toBe('CITY MOTORS');
        expect(nome('CITY MOTORS H9.00')).toBe('CITY MOTORS');
        expect(nome("L'AUTO")).toBe("GRUPPO L'AUTO");
        expect(nome("SHOOTING GRUPPO L'AUTO (AYGO)")).toBe("GRUPPO L'AUTO");
        expect(nome('EUROPEA AUTO')).toBe('EUROPEA AUTO SUZUKI');
        expect(nome('SHOOTING EUROPEA')).toBe('EUROPEA AUTO SUZUKI');
        expect(nome('BETTIN')).toBe('BETTIN - BGF SRL');
        expect(nome('EDILPROPOSTE SHOOTING')).toBe('Edilproposte CESATE - CERCO VENDO AFFITTO CASA');
        expect(nome('OSTARIA SHOOTING')).toBe('OSTARIA ALLA TORRE');
        expect(nome('BRIANZA SERRAMENTI BS H14.30')).toBe('BRIANZA SERRAMENTI');
        expect(nome('Shooting Quacquarelli')).toBe('QUACQUARELLI');
        expect(nome('shooting baoli')).toBe('BAOLI EMEA S.P.A.');
        expect(nome('A. YAMAHA SHOOTING')).toBe('YAMAHA MOTORTIMES');
        expect(nome('yamaha?')).toBe('YAMAHA MOTORTIMES');
        expect(nome('autoformula mattina')).toBe('AUTOFORMULA');
        expect(nome('MANGIAFUOCO H11')).toBe('MANGIAFUOCO RISTORANTE');
        expect(nome('BRIANZA GALLARATE DALLE')).toBe('BRIANZA SERRAMENTI');
    });
    it('lascia stare ferie, note di servizio e nomi ambigui', () => {
        expect(nome('VACANZA GIULIA')).toBeNull();
        expect(nome('NO R5')).toBeNull();
        expect(nome('MEDICAL da confermare')).toBeNull(); // due clienti «Medical»: meglio niente che quello sbagliato
        expect(nome('SHOOTING MEDICAL ALL DAY')).toBeNull();
    });
});

describe('risorsaDaTitolo', () => {
    const R = ['Renault R5', 'Toyota Aygo'];
    it('«A.» e «aygo» sono la Toyota, «R5» la Renault, «NO R5» niente', () => {
        expect(risorsaDaTitolo('A. SHOOTING ROVI', R)).toBe('Toyota Aygo');
        expect(risorsaDaTitolo('A.SHOOTING MARTIGNONI MATTINA', R)).toBe('Toyota Aygo');
        expect(risorsaDaTitolo("SHOOTING GRUPPO L'AUTO (AYGO)", R)).toBe('Toyota Aygo');
        expect(risorsaDaTitolo('shooting autostriatto R5', R)).toBe('Renault R5');
        expect(risorsaDaTitolo('NO R5', R)).toBeNull();
        expect(risorsaDaTitolo('AUTOSTRIATTO', R)).toBeNull();
        expect(risorsaDaTitolo('A. SHOOTING ROVI', undefined)).toBeNull();
    });
});

describe('riconosciEvento', () => {
    it('con un cliente il titolo diventa «Shooting» e il resto va nelle note', () => {
        expect(riconosciEvento('DALMA con ANDRE', C, ['Renault R5', 'Toyota Aygo'])).toEqual({ title: 'Shooting', clientIds: [C[6].id], resource: null, extra: 'andre' });
        expect(riconosciEvento('A.SHOOTING YAMAHA MATTINA', C, ['Toyota Aygo'])).toEqual({ title: 'Shooting', clientIds: [C[18].id], resource: 'Toyota Aygo', extra: null });
        expect(riconosciEvento('CITY MOTORS H9.00', C)).toEqual({ title: 'Shooting', clientIds: [C[5].id], resource: null, extra: 'h9 00' });
    });
    it('senza cliente resta il titolo originale', () => {
        expect(riconosciEvento('VACANZA GIADA', C)).toEqual({ title: 'VACANZA GIADA', clientIds: [], resource: null, extra: null });
    });
});
