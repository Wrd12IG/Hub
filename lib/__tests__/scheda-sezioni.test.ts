import { describe, expect, it } from 'vitest';
import { SEZIONI, sezioneDa, sezioniPer, vistaDa } from '../scheda-sezioni';

describe('sezioni della scheda cliente', () => {
    it('grafica e contenuti non vedono le sezioni dei report', () => {
        expect(sezioniPer({ noReports: true }).map((s) => s.id)).toEqual(['risultati', 'contenuti', 'lavoro', 'ai', 'setup']);
        expect(sezioniPer({ noReports: false })).toHaveLength(SEZIONI.length - 1);
        // Il piano marketing solo per i concessionari o per chi ne ha già uno
        expect(sezioniPer({ noReports: false, client: { kpiProfile: 'auto' } })).toHaveLength(SEZIONI.length);
        expect(sezioniPer({ noReports: false, client: { kpiProfile: 'ecommerce', marketingPlanYears: [2027] } }).map((s) => s.id)).toContain('piano');
        expect(sezioniPer({ noReports: true, client: { kpiProfile: 'auto' } }).map((s) => s.id)).not.toContain('piano');
    });
    it('sezione sconosciuta → Risultati', () => {
        expect(sezioneDa('boh', SEZIONI).id).toBe('risultati');
        expect(sezioneDa('campagne', SEZIONI).id).toBe('campagne');
    });
    it('tutte le parti della scheda classica hanno una casa', () => {
        const parts = SEZIONI.flatMap((s) => s.classic);
        for (const p of ['overview', 'intelligence', 'campaigns', 'mediaplan', 'settings']) expect(parts).toContain(p);
    });
    it('nessuno strumento porta alle pagine vecchie (/clients/…)', () => {
        for (const sz of SEZIONI) for (const t of sz.strumenti) expect(t.href('X', {})).not.toMatch(/^\/clients\//);
    });
    it('Clarity: apre il progetto se c\'è, altrimenti il Setup', () => {
        const cl = SEZIONI.find((s) => s.id === 'sito')!.strumenti.find((t) => t.label === 'Clarity')!;
        expect(cl.href('X', { clarityProjectId: 'abc' })).toContain('/projects/view/abc/');
        expect(cl.href('X', {})).toBe('/clienti/X?sezione=setup');
    });
    it('sotto-schede: la prima è il contenuto della sezione, le pagine esistono', () => {
        const campagne = SEZIONI.find((s) => s.id === 'campagne')!;
        expect(vistaDa(campagne, null)!.id).toBe('elenco');
        expect(vistaDa(campagne, 'meta')!.page).toBe('meta-ads');
        const pages = ['meta-ads', 'google-ads', 'ads-automation', 'instagram', 'facebook', 'linkedin', 'tiktok', 'youtube', 'gbp', 'ga4', 'search-console', 'site-monitor', 'klaviyo', 'awin', 'ped-plan', 'creative', 'briefs', 'dealer-kpi', 'scheda', 'audit-seo', 'audit-ads'];
        for (const sz of SEZIONI) for (const v of sz.viste ?? []) { if (v.page) expect(pages).toContain(v.page); }
        for (const sz of SEZIONI) if (sz.viste) expect(sz.viste[0].page).toBeUndefined();
    });
});

import { paginaNuovaPer } from '@/lib/nuova-interfaccia'
describe('pagine vecchie del cliente', () => {
  it('aprono la sotto-scheda nella scheda nuova', () => {
    expect(paginaNuovaPer('/clients/abc/meta-ads')).toBe('/clienti/abc?sezione=campagne&vista=meta')
    expect(paginaNuovaPer('/clients/abc/google-ads/')).toBe('/clienti/abc?sezione=campagne&vista=google')
  })
  it('lasciano stare le sottopagine e la vista classica', () => {
    expect(paginaNuovaPer('/clients/abc/meta-ads/new')).toBeNull()
    expect(paginaNuovaPer('/clients/abc/meta-ads', '?vista=classica')).toBeNull()
  })
})
