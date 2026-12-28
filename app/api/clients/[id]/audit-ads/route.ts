/**
 * /api/clients/[id]/audit-ads — «Audit annunci» Google Ads e Meta (lib/audit/ads.ts). Sola lettura sugli account.
 * GET: gli ultimi audit salvati (staff). POST: legge le campagne da Windsor, fa i controlli, chiede la sintesi a Claude
 * e salva.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { askClaudeJson, isClaudeConfigured } from '@/lib/claude';
import { googleData, metaData } from '@/lib/audit/ads-data';
import {
    buildAdsPrompt, googleControls, healthOf, metaControls, normalizeAdsAi, overallHealth, wasteList,
    type AdsReport,
} from '@/lib/audit/ads';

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
    return NextResponse.json({ audits: snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a: any) => a.kind === 'ads').slice(0, 6) });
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
    const days = [30, 60, 90].includes(Number(body?.days)) ? Number(body.days) : 30;
    const preset = `last_${days}d`;
    if (!client?.googleAdAccountId && !client?.metaAdAccountId) return NextResponse.json({ error: 'Il cliente non ha account Google Ads o Meta collegati: collegali nel Setup.' }, { status: 400 });

    const errors: string[] = [];
    const [g, m] = await Promise.all([
        client.googleAdAccountId ? googleData(client.googleAdAccountId, preset).catch((e) => { errors.push(`Google Ads: ${(e as Error).message}`); return null; }) : Promise.resolve(null),
        client.metaAdAccountId ? metaData(client.metaAdAccountId, preset, client.metaCampaignFilter || undefined).catch((e) => { errors.push(`Meta: ${(e as Error).message}`); return null; }) : Promise.resolve(null),
    ]);
    const gc = g?.camps ?? [];
    const mc = m ?? [];
    const gCtrl = googleControls(gc, g?.terms ?? null);
    const mCtrl = metaControls(mc);
    const controls = [...gCtrl, ...mCtrl];
    if (!controls.length) return NextResponse.json({ error: `Nessuna spesa negli ultimi ${days} giorni sugli account collegati.${errors.length ? ` ${errors.join(' ')}` : ''}` }, { status: 400 });
    const waste = wasteList(gc, g?.terms ?? null, mc);
    // Spreco totale: campagne senza risultati + termini sprecati delle sole campagne che convertono (niente doppioni)
    const zeroCamps = new Set(waste.filter((w) => w.kind === 'campagna' && w.platform === 'google').map((w) => w.name));
    const wasteTotal = waste.filter((w) => w.kind === 'campagna' || !zeroCamps.has(w.campaign ?? '')).reduce((s, w) => s + w.spend, 0);
    const gSpend = gc.reduce((s, x) => s + x.cost, 0);
    const mSpend = mc.reduce((s, x) => s + x.spend, 0);
    const gh = gCtrl.length ? healthOf(gCtrl) : null;
    const mh = mCtrl.length ? healthOf(mCtrl) : null;
    let ai = null;
    let aiRaw: string | undefined;
    if (isClaudeConfigured()) {
        try {
            const { system, prompt } = buildAdsPrompt(client?.name || 'Cliente', days, controls, gc, mc, waste);
            const raw = await askClaudeJson<any>({ system, prompt, maxTokens: 4000, timeoutMs: 120_000, expectKey: 'summary' });
            ai = normalizeAdsAi(raw);
            if (!ai.summary && !ai.actions.length) { console.error('[audit-ads] AI senza chiavi attese:', JSON.stringify(raw).slice(0, 600)); aiRaw = JSON.stringify(raw).slice(0, 1500); }
        } catch (e) {
            console.error('[audit-ads] AI', (e as Error)?.message);
        }
    }
    const name = ((await getAppUser(user.uid)) as any)?.name || 'Staff';
    const report: AdsReport = {
        kind: 'ads', ranAt: new Date().toISOString(), ranBy: name, days,
        platforms: {
            google: gc.length ? { spend: gSpend, conversions: gc.reduce((s, x) => s + x.conversions, 0), campaigns: gc.length } : null,
            meta: mc.length ? { spend: mSpend, results: mc.reduce((s, x) => s + x.results, 0), campaigns: mc.length } : null,
        },
        health: { overall: overallHealth([{ score: gh?.score ?? null, spend: gSpend }, { score: mh?.score ?? null, spend: mSpend }]), google: gh, meta: mh },
        controls, waste, wasteTotal, ai, errors, ...(aiRaw ? { aiRaw } : {}),
    };
    const ref = await col(params.id).add(JSON.parse(JSON.stringify(report)));
    return NextResponse.json({ audit: { id: ref.id, ...report } });
}
