'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { Copy, ExternalLink, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/client-api-auth';
import { PaperEmpty, PaperSection, paperBtn } from '@/components/paper';
import { BigScore, CategoryBar, ControlRow, SeverityChip, sortControls, when } from '@/components/audit/ui';
import { GEO_LABEL, type Area, type GeoCategory, type SeoGeoReport } from '@/lib/audit/seo-geo';

const AREA_LABEL: Record<Area, string> = { tecnica: 'Tecnica', contenuti: 'Contenuti e fiducia', schema: 'Dati strutturati', ai: 'Per le AI' };
type Saved = SeoGeoReport & { id: string };

/** Sito → «Audit SEO e AI»: Google e risposte delle AI (ChatGPT, Claude, Perplexity, Gemini), con il piano di lavoro. */
export default function AuditSeoPage() {
    const { id } = useParams() as { id: string };
    const [audits, setAudits] = React.useState<Saved[] | null>(null);
    const [sel, setSel] = React.useState(0);
    const [running, setRunning] = React.useState(false);
    const [secs, setSecs] = React.useState(0);

    React.useEffect(() => {
        authFetch(`/api/clients/${id}/audit-seo-geo`).then((r) => r.json()).then((b) => setAudits(b.audits ?? [])).catch(() => setAudits([]));
    }, [id]);
    React.useEffect(() => {
        if (!running) return;
        setSecs(0);
        const t = setInterval(() => setSecs((s) => s + 1), 1000);
        return () => clearInterval(t);
    }, [running]);

    const run = async () => {
        setRunning(true);
        try {
            const res = await authFetch(`/api/clients/${id}/audit-seo-geo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const b = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(b?.error || `Errore ${res.status}`);
            setAudits((a) => [b.audit, ...(a ?? [])]);
            setSel(0);
            toast.success('Audit pronto');
        } catch (e: any) { toast.error(e.message || 'Audit non riuscito'); } finally { setRunning(false); }
    };

    const a = audits?.[sel];
    const step = secs < 25 ? 'Leggo il sito, la sitemap e il robots.txt…' : secs < 50 ? 'Misuro la velocità con PageSpeed…' : 'L\'AI cerca il marchio sul web e scrive il piano…';

    return (
        <div className="flex flex-col gap-5">
            <PaperSection title="Audit SEO e AI" description="Come il sito sta su Google e quanto è pronto per essere citato da ChatGPT, Claude, Perplexity e dalle risposte AI di Google. Legge fino a 15 pagine, controlla tecnica, dati strutturati, link rotti e offerte scadute, poi l'AI giudica testi e marchio e propone il piano."
                actions={
                    <button type="button" className={paperBtn.primary} onClick={run} disabled={running}>
                        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{running ? `${step} ${secs}s` : a ? 'Rifai l\'audit' : 'Fai l\'audit'}
                    </button>
                }>
                {audits === null ? <p className="text-sm text-[#77746B]">Carico…</p> : !a ? (
                    <PaperEmpty>Nessun audit ancora. Ci mette 1-3 minuti.</PaperEmpty>
                ) : (
                    <div className="flex flex-col gap-6">
                        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5A5850]">
                            <span>{when(a.ranAt)} · {a.ranBy} · {a.pagesRead} pagine di <a href={a.url} target="_blank" rel="noreferrer" className="underline">{a.url.replace(/^https?:\/\//, '')}</a></span>
                            {audits.length > 1 && (
                                <select className="ml-auto rounded-[10px] border border-[#DEDAD0] bg-white px-2 py-1 text-[13px]" value={sel} onChange={(e) => setSel(Number(e.target.value))} aria-label="Audit precedenti">
                                    {audits.map((x, i) => <option key={x.id} value={i}>{when(x.ranAt)}</option>)}
                                </select>
                            )}
                        </div>
                        <div className="grid gap-6 lg:grid-cols-[220px_220px_1fr]">
                            <BigScore label="Google (SEO)" score={a.seo.score} sub={`controlli verificati: ${a.seo.coverage}%`} />
                            <BigScore label="Risposte delle AI (GEO)" score={a.geo.score} sub={a.ai?.businessType || undefined} />
                            <div className="grid gap-4 sm:grid-cols-2">
                                {(Object.keys(GEO_LABEL) as GeoCategory[]).map((k) => (
                                    <CategoryBar key={k} label={GEO_LABEL[k]} score={a.geo.categories[k]} why={k === 'citability' || k === 'brand' || k === 'eeat' || k === 'platform' ? a.ai?.scores[k]?.why : undefined} />
                                ))}
                            </div>
                        </div>
                        {a.ai?.summary && <p className="max-w-4xl rounded-[12px] bg-[#FAF9F5] px-4 py-3 text-sm leading-relaxed text-[#0F0F0D]">{a.ai.summary}</p>}
                        {!a.ai && <p className="text-[13px] text-[#8A6A00]">Il giudizio dell&apos;AI non è arrivato: ci sono solo i controlli misurati. Rifai l&apos;audit per averlo.</p>}
                    </div>
                )}
            </PaperSection>

            {a?.ai && (a.ai.plan.subito.length + a.ai.plan.mese.length + a.ai.plan.trimestre.length) > 0 && (
                <PaperSection title="Il piano" description="Dalle cose rapide a quelle che chiedono più lavoro">
                    <div className="grid gap-5 md:grid-cols-3">
                        {([['subito', 'Questa settimana'], ['mese', 'Entro 30 giorni'], ['trimestre', 'Entro 90 giorni']] as const).map(([k, label]) => (
                            <div key={k} className="flex flex-col gap-2">
                                <h3 className="text-sm font-semibold">{label}</h3>
                                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-snug text-[#0F0F0D]">{a.ai!.plan[k].map((x) => <li key={x}>{x}</li>)}</ol>
                            </div>
                        ))}
                    </div>
                </PaperSection>
            )}

            {a && (
                <PaperSection title="Controlli" description="Prima quelli da correggere, dal più grave" flush>
                    {(['tecnica', 'ai', 'schema', 'contenuti'] as Area[]).map((ar) => {
                        const xs = sortControls(a.controls.filter((c) => c.area === ar));
                        if (!xs.length) return null;
                        const fails = xs.filter((c) => c.status === 'fail').length;
                        return (
                            <div key={ar} className="border-t border-[#ECE9E1] first:border-t-0">
                                <div className="flex items-baseline justify-between bg-[#FAF9F5] px-5 py-2.5"><h3 className="text-sm font-semibold">{AREA_LABEL[ar]}</h3><span className="text-[12px] text-[#77746B]">{fails ? `${fails} da correggere` : 'tutto a posto'}</span></div>
                                <ul className="divide-y divide-[#ECE9E1]">{xs.map((c) => <ControlRow key={c.id} {...c} />)}</ul>
                            </div>
                        );
                    })}
                </PaperSection>
            )}

            {a && ((a.broken?.length ?? 0) + (a.expired?.length ?? 0)) > 0 && (
                <PaperSection title="Link rotti e offerte scadute" description="Da correggere sul sito: link e immagini che non si aprono, frasi con una scadenza già passata" flush>
                    <ul className="divide-y divide-[#ECE9E1] text-[13px]">
                        {(a.broken ?? []).map((b, i) => (
                            <li key={`b${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-5 py-2.5">
                                <span className="font-semibold text-[#C4442A]">{b.status}</span>
                                <a href={b.url} target="_blank" rel="noreferrer" className="min-w-0 break-all font-semibold underline-offset-2 hover:underline">{b.url.replace(/^https?:\/\/[^/]+/, '')}</a>
                                <span className="text-[#77746B]">nella pagina <a href={b.from} target="_blank" rel="noreferrer" className="underline">{b.from.replace(/^https?:\/\/[^/]+/, '') || '/'}</a></span>
                            </li>
                        ))}
                        {(a.expired ?? []).map((e, i) => (
                            <li key={`e${i}`} className="flex flex-col gap-0.5 px-5 py-2.5">
                                <span><span className="font-semibold text-[#8A6A00]">Scaduta il {new Date(e.date).toLocaleDateString('it-IT')}</span> · <a href={e.url} target="_blank" rel="noreferrer" className="underline">{e.url.replace(/^https?:\/\/[^/]+/, '') || '/'}</a></span>
                                <span className="text-[#5A5850]">«{e.text}»</span>
                            </li>
                        ))}
                    </ul>
                </PaperSection>
            )}

            {a?.ai && a.ai.findings.length > 0 && (
                <PaperSection title="Cosa ha notato l'AI" description="Contenuti, posizionamento e opportunità che i controlli automatici non vedono" flush>
                    <ul className="divide-y divide-[#ECE9E1]">
                        {a.ai.findings.map((f) => (
                            <li key={f.title} className="flex flex-col gap-1 px-5 py-3">
                                <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{f.title}</span><SeverityChip severity={f.severity} /><span className="text-[12px] text-[#77746B]">{AREA_LABEL[f.area]}</span></div>
                                <p className="text-[13px] text-[#5A5850]">{f.detail}</p>
                                {f.fix && <p className="text-[13px]"><span className="font-semibold">Cosa fare: </span>{f.fix}</p>}
                            </li>
                        ))}
                    </ul>
                </PaperSection>
            )}

            {a?.ai?.llmsTxt && (
                <PaperSection title="Proposta di llms.txt" description="Il file che spiega alle AI chi è il cliente: va pubblicato nella cartella principale del sito (/llms.txt). Controllalo prima"
                    actions={<button type="button" className={paperBtn.secondary} onClick={() => { navigator.clipboard.writeText(a.ai!.llmsTxt); toast.success('Copiato'); }}><Copy className="h-4 w-4" />Copia</button>}>
                    <pre className="max-h-[360px] overflow-auto whitespace-pre-wrap rounded-[12px] bg-[#FAF9F5] p-4 text-[12.5px] leading-relaxed">{a.ai.llmsTxt}</pre>
                </PaperSection>
            )}

            {a && (
                <PaperSection title="Pagine lette" flush>
                    <ul className="divide-y divide-[#ECE9E1] text-[13px]">
                        {a.pageList.map((p) => (
                            <li key={p.url} className="flex items-center gap-3 px-5 py-2">
                                <span className={p.status >= 400 ? 'font-semibold text-[#C4442A]' : 'text-[#77746B]'}>{p.status}</span>
                                <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate underline-offset-2 hover:underline">{p.title || p.url}</a>
                                <span className="shrink-0 text-[#77746B]">{p.words} parole</span>
                                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#77746B]" aria-hidden />
                            </li>
                        ))}
                    </ul>
                    {a.ai?.sources?.length ? (
                        <details className="border-t border-[#ECE9E1] px-5 py-3 text-[13px]">
                            <summary className="cursor-pointer font-semibold">Fonti trovate dall&apos;AI ({a.ai.sources.length})</summary>
                            <ul className="mt-2 flex flex-col gap-1 pl-4">{a.ai.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title || s.url}</a></li>)}</ul>
                        </details>
                    ) : null}
                </PaperSection>
            )}
        </div>
    );
}
