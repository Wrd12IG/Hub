/**
 * /api/clients/[id]/audit-seo-geo — «Audit SEO e AI» del sito del cliente (lib/audit/seo-geo.ts).
 * GET: gli ultimi audit salvati (staff). POST: legge il sito, PageSpeed, chiede il giudizio a Claude e salva.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { askClaudeJson, isClaudeConfigured } from '@/lib/claude';
import { crawlSite } from '@/lib/audit/site-crawl';
import { assembleReport, buildSeoGeoPrompt, normalizeJudgement, siteControls, type PageSpeed } from '@/lib/audit/seo-geo';
import { runSeoAudit } from '@/lib/seo-audit';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const col = (id: string) => adminDb.collection('clients').doc(id).collection('aiAudits');

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    // Senza filtro su kind: così non serve un indice composto
    const snap = await col(params.id).orderBy('ranAt', 'desc').limit(30).get();
    return NextResponse.json({ audits: snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a: any) => a.kind === 'seo-geo').slice(0, 6) });
}

function lcpMs(v: string | undefined): number | null {
    if (!v) return null;
    const n = parseFloat(v.replace(',', '.'));
    if (!Number.isFinite(n)) return null;
    return /ms/.test(v) ? n : n * 1000;
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    const snap = await adminDb.collection('clients').doc(params.id).get();
    if (!snap.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    const client = snap.data() as any;
    const body = await request.json().catch(() => ({}));
    const url = (typeof body?.url === 'string' && body.url.trim()) || client?.websiteUrl || '';
    if (!url) return NextResponse.json({ error: 'Il cliente non ha un sito: aggiungilo nel Setup.' }, { status: 400 });

    let site;
    let psi: PageSpeed | null = null;
    try {
        const [s, p] = await Promise.all([
            crawlSite(url),
            runSeoAudit(/^https?:/i.test(url) ? url : `https://${url}`).catch(() => null),
        ]);
        site = s;
        if (p) psi = { performance: p.lighthouse.performance ?? null, seo: p.lighthouse.seo ?? null, lcpMs: lcpMs(p.vitals.find((v) => v.id === 'largest-contentful-paint')?.value) };
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Non riesco a leggere il sito' }, { status: 502 });
    }
    const controls = siteControls(site, psi);
    let ai = null;
    if (isClaudeConfigured()) {
        try {
            const { system, prompt } = buildSeoGeoPrompt(client?.name || 'Cliente', site, controls);
            ai = normalizeJudgement(await askClaudeJson<any>({ system, prompt, maxTokens: 7000, timeoutMs: 200_000, webSearch: { maxUses: 5 } }));
        } catch (e) {
            console.error('[audit-seo-geo] AI', (e as Error)?.message);
        }
    }
    const name = ((await getAppUser(user.uid)) as any)?.name || 'Staff';
    const report = assembleReport(site, controls, ai, name);
    const ref = await col(params.id).add(JSON.parse(JSON.stringify(report)));
    return NextResponse.json({ audit: { id: ref.id, ...report } });
}
