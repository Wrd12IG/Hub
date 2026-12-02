import { describe, expect, it } from 'vitest';
import { AREAS, areaOf, calendarLinkRedirect, taskLinkRedirect, usaNuovaInterfaccia, visibleAreas } from '@/lib/nuova-interfaccia';

describe('usaNuovaInterfaccia', () => {
    it('il Cruscotto la ha sempre, il cliente mai', () => {
        expect(usaNuovaInterfaccia('/cruscotto', { switchOn: false, isClientUser: false })).toBe(true);
        expect(usaNuovaInterfaccia('/cruscotto', { switchOn: true, isClientUser: true })).toBe(false);
    });
    it('le altre pagine staff solo con l\'interruttore, tranne le schede dei clienti', () => {
        expect(usaNuovaInterfaccia('/dashboard', { switchOn: false, isClientUser: false })).toBe(false);
        expect(usaNuovaInterfaccia('/dashboard', { switchOn: true, isClientUser: false })).toBe(true);
        expect(usaNuovaInterfaccia('/tasks', { switchOn: true, isClientUser: false })).toBe(true);
        expect(usaNuovaInterfaccia('/calendar', { switchOn: false, isClientUser: false })).toBe(true);
        expect(usaNuovaInterfaccia('/clients/abc', { switchOn: true, isClientUser: false })).toBe(false);
        expect(usaNuovaInterfaccia('/clients', { switchOn: true, isClientUser: false })).toBe(true);
    });
});

describe('taskLinkRedirect', () => {
    const on = { switchOn: true, isClientUser: false };
    it('porta il link vecchio nella Lavagna, salvo eccezioni', () => {
        expect(taskLinkRedirect(new URLSearchParams('taskId=abc'), on)).toBe('/lavoro?taskId=abc');
        expect(taskLinkRedirect(new URLSearchParams('taskId=abc&vista=classica'), on)).toBeNull();
        expect(taskLinkRedirect(new URLSearchParams('taskId=abc'), { switchOn: false, isClientUser: false })).toBeNull();
        expect(taskLinkRedirect(new URLSearchParams('taskId=abc'), { switchOn: true, isClientUser: true })).toBeNull();
        expect(taskLinkRedirect(new URLSearchParams('projectId=p1'), on)).toBeNull();
    });
});

describe('calendarLinkRedirect', () => {
    const on = { switchOn: true, isClientUser: false };
    it('porta /calendar al nuovo /calendario con i parametri utili', () => {
        expect(calendarLinkRedirect(new URLSearchParams(''), on)).toBe('/calendario');
        expect(calendarLinkRedirect(new URLSearchParams('action=new-activity&calendar=shoot&date=2026-12-05'), on)).toBe('/calendario?action=new-activity&calendar=shoot&day=2026-12-05');
        expect(calendarLinkRedirect(new URLSearchParams('vista=classica'), on)).toBeNull();
        expect(calendarLinkRedirect(new URLSearchParams(''), { switchOn: false, isClientUser: false })).toBeNull();
    });
});

describe('areaOf', () => {
    it('trova l\'area dalla pagina, anche per le pagine «ospitate»', () => {
        expect(areaOf('/cruscotto')).toBe('cruscotto');
        expect(areaOf('/oggi')).toBe('oggi');
        expect(areaOf('/dashboard')).toBe('oggi');
        expect(areaOf('/clienti')).toBe('clienti');
        expect(areaOf('/clients/abc/meta-ads')).toBe('clienti');
        expect(areaOf('/andamento-clienti')).toBe('clienti');
        expect(areaOf('/lavoro')).toBe('lavoro');
        expect(areaOf('/projects/123')).toBe('lavoro');
        expect(areaOf('/calendario')).toBe('lavoro');
        expect(areaOf('/import-editorial')).toBe('contenuti');
        expect(areaOf('/site-monitor')).toBe('report');
        expect(areaOf('/admin/recurring-tasks')).toBe('admin');
        expect(areaOf('/login')).toBeNull();
    });
});

describe('visibleAreas', () => {
    it('l\'amministratore vede tutto, gli altri solo le aree permesse', () => {
        expect(visibleAreas({ isAdmin: true, permissions: [] })).toHaveLength(AREAS.length);
        const some = visibleAreas({ isAdmin: false, permissions: ['/dashboard', '/tasks', '/editorial-plan', '/clients'] }).map((a) => a.id);
        expect(some).toEqual(['oggi', 'clienti', 'lavoro', 'contenuti']);
    });
});
