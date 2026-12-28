import { describe, expect, it } from 'vitest';
import { AREAS, areaOf, calendarLinkRedirect, inPilota, paginaClassicaPer, paginaSoloNuova, taskLinkRedirect, usaNuovaInterfaccia, visibleAreas } from '@/lib/nuova-interfaccia';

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
        expect(areaOf('/andamento-clienti')).toBe('report');
        expect(areaOf('/analytics')).toBe('report');
        expect(areaOf('/admin/report-mensile/anteprima')).toBe('report');
        expect(areaOf('/admin/utenti')).toBe('admin');
        expect(areaOf('/lavoro')).toBe('lavoro');
        expect(areaOf('/projects/123')).toBe('lavoro');
        expect(areaOf('/calendario')).toBe('lavoro');
        expect(areaOf('/import-editorial')).toBe('contenuti');
        expect(areaOf('/site-monitor')).toBe('report');
        expect(areaOf('/admin/recurring-tasks')).toBe('lavoro');
        expect(areaOf('/login')).toBeNull();
    });
});

describe('visibleAreas', () => {
    it('l\'amministratore vede tutto, gli altri Cruscotto e Oggi più le aree permesse', () => {
        expect(visibleAreas({ isAdmin: true, permissions: [] })).toHaveLength(AREAS.filter((a) => !a.personal).length);
        const some = visibleAreas({ isAdmin: false, permissions: ['/tasks', '/editorial-plan', '/clients'] }).map((a) => a.id);
        expect(some).toEqual(['cruscotto', 'oggi', 'clienti', 'lavoro', 'contenuti', 'formati']);
        expect(visibleAreas({ isAdmin: false, permissions: [] }).map((a) => a.id)).toEqual(['cruscotto', 'oggi', 'formati']);
        // Ricerca clienti: solo amministratori, anche se il ruolo avesse il permesso della pagina
        expect(visibleAreas({ isAdmin: false, permissions: ['/outreach'] }).some((a) => a.id === 'ricerca')).toBe(false);
        expect(visibleAreas({ isAdmin: true, permissions: [] }).some((a) => a.id === 'ricerca')).toBe(true);
        expect(areaOf('/admin/recurring-tasks')).toBe('lavoro');
    });
});

describe('pilota della nuova interfaccia', () => {
    it('la vede tutto lo staff, salvo chi ha nuovaInterfaccia: false', () => {
        expect(inPilota({ email: 'Giada.wrdigital@outlook.com' })).toBe(true);
        expect(inPilota({ email: 'valeria@wrdigital.it' })).toBe(true);
        expect(inPilota({ email: 'valeria@wrdigital.it', nuovaInterfaccia: false })).toBe(false);
        expect(inPilota(null)).toBe(false);
    });
    it('fuori dal pilota la nuova interfaccia non si accende, nemmeno sulle pagine solo-nuove', () => {
        expect(usaNuovaInterfaccia('/cruscotto', { switchOn: true, isClientUser: false, inPilota: false })).toBe(false);
        expect(usaNuovaInterfaccia('/tasks', { switchOn: true, isClientUser: false, inPilota: false })).toBe(false);
        expect(usaNuovaInterfaccia('/cruscotto', { switchOn: false, isClientUser: false, inPilota: true })).toBe(true);
    });
    it('manda le pagine solo-nuove alla gemella classica', () => {
        expect(paginaClassicaPer('/cruscotto')).toBe('/dashboard');
        expect(paginaClassicaPer('/oggi')).toBe('/dashboard');
        expect(paginaClassicaPer('/lavoro', '?taskId=abc')).toBe('/tasks?taskId=abc');
        expect(paginaClassicaPer('/clienti/xyz')).toBe('/clients/xyz');
        expect(paginaClassicaPer('/calendari')).toBe('/calendar');
        expect(paginaClassicaPer('/tasks')).toBeNull();
        expect(paginaSoloNuova('/clienti/xyz')).toBe(true);
        expect(paginaSoloNuova('/clients')).toBe(false);
    });
});

describe('paginaNuovaPer', () => {
    it('porta le pagine classiche con una gemella nuova alla nuova', async () => {
        const { paginaNuovaPer } = await import('@/lib/nuova-interfaccia');
        expect(paginaNuovaPer('/dashboard')).toBe('/oggi');
        expect(paginaNuovaPer('/editorial-plan')).toBe('/contenuti');
        expect(paginaNuovaPer('/editorial-plan', '?client=abc')).toBe('/contenuti?cliente=abc');
        expect(paginaNuovaPer('/dashboard', '?vista=classica')).toBeNull();
        expect(paginaNuovaPer('/tasks')).toBe('/lavoro');
        expect(paginaNuovaPer('/focus/123')).toBeNull();
        expect(paginaNuovaPer('/clients')).toBe('/clienti');
        expect(paginaNuovaPer('/clients/abc')).toBe('/clienti/abc');
        expect(paginaNuovaPer('/clients/abc', '?vista=classica')).toBe('/clienti/abc');
        expect(paginaNuovaPer('/clients/abc/editorial-plan')).toBe('/contenuti?vista=mese&cliente=abc');
        expect(paginaNuovaPer('/clients/abc/meta-ads')).toBe('/clienti/abc?sezione=campagne&vista=meta');
    });
    it("l'interruttore non c'è più: sempre acceso", async () => {
        const { switchOnFromStorage } = await import('@/lib/nuova-interfaccia');
        expect(switchOnFromStorage()).toBe(true);
    });
});

describe('sezione Siti (personale)', () => {
    it('non compare tra le aree normali e vince su /site-monitor solo per chi la vede', () => {
        expect(visibleAreas({ isAdmin: true, permissions: [] }).some((a) => a.id === 'siti')).toBe(false);
        expect(areaOf('/site-monitor')).toBe('report');
        expect(areaOf('/site-monitor', AREAS)).toBe('siti');
        expect(areaOf('/siti', AREAS)).toBe('siti');
    });
});

describe('pagine di un cliente solo per lo staff', () => {
    it('KPI concessionario, controllo sito, Search Console e Analytics si aprono nella nuova interfaccia', () => {
        for (const p of ['/clients/abc/dealer-kpi', '/clients/abc/site-monitor', '/clients/abc/search-console', '/clients/abc/ga4']) {
            expect(usaNuovaInterfaccia(p, { switchOn: false, isClientUser: false })).toBe(true);
            expect(usaNuovaInterfaccia(p, { switchOn: true, isClientUser: true })).toBe(false);
        }
        expect(usaNuovaInterfaccia('/clients/abc/meta-ads', { switchOn: true, isClientUser: false })).toBe(false);
    });
});

describe('elenco e Gantt tolti', () => {
    it('/tasks porta alla Lavagna (anche con un task), tranne con vista=classica', async () => {
        const { paginaNuovaPer } = await import('@/lib/nuova-interfaccia');
        expect(paginaNuovaPer('/tasks')).toBe('/lavoro');
        expect(paginaNuovaPer('/tasks', '?taskId=abc')).toBe('/lavoro?taskId=abc');
        expect(paginaNuovaPer('/tasks', '?vista=classica')).toBeNull();
    });
});
