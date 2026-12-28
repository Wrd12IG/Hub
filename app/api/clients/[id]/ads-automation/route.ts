/**
 * /api/clients/[id]/ads-automation — le automazioni delle campagne del cliente (lib/ads-automation). Solo staff.
 * GET   → configurazioni e ultimi avvisi
 * PUT   { key, enabled, params } → accende/spegne e salva i parametri
 * POST  { key } → «Controlla ora»
 * PATCH { alertId, item?, status } → segna un avviso come visto, o una proposta come approvata/scartata
 * Niente qui modifica gli account pubblicitari.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { AUTOMATIONS, type AutomationKey, type AutomationParams } from '@/lib/ads-automation/rules';
import { alertsCol, configsCol, loadConfigs, runClientAutomations } from '@/lib/ads-automation/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const KEYS = new Set(AUTOMATIONS.map((a) => a.key));

async function staff(request: NextRequest, id: string) {
    if (!ID_RE.test(id)) return { error: NextResponse.json({ error: 'Cliente non valido' }, { status: 400 }) };
    const user = await verifyAuth(request);
    if (!user) return { error: unauthorizedResponse() };
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return { error: denied };
    return { uid: user.uid };
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const s = await staff(request, params.id);
    if (s.error) return s.error;
    const [configs, alerts] = await Promise.all([loadConfigs(params.id), alertsCol(params.id).orderBy('at', 'desc').limit(30).get()]);
    return NextResponse.json({ configs, alerts: alerts.docs.map((d) => ({ id: d.id, ...d.data() })) });
}

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.round(x * 100) / 100 : null; };

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
    const s = await staff(request, params.id);
    if (s.error) return s.error;
    const body = (await request.json().catch(() => ({}))) as { key?: string; enabled?: unknown; params?: Record<string, unknown> };
    if (!body.key || !KEYS.has(body.key as AutomationKey)) return NextResponse.json({ error: 'Automazione non valida' }, { status: 400 });
    const p = body.params ?? {};
    const clean: AutomationParams = { maxCpa: num(p.maxCpa), monthlyGoogle: num(p.monthlyGoogle), monthlyMeta: num(p.monthlyMeta), tolerance: num(p.tolerance) };
    const enabled = body.enabled === true;
    if (enabled && body.key === 'meta-cpa' && !clean.maxCpa) return NextResponse.json({ error: 'Scrivi il costo massimo per risultato.' }, { status: 400 });
    if (enabled && body.key === 'pacing' && !clean.monthlyGoogle && !clean.monthlyMeta) return NextResponse.json({ error: 'Scrivi la spesa prevista nel mese per almeno una piattaforma.' }, { status: 400 });
    const name = ((await getAppUser(s.uid!)) as any)?.name || 'Staff';
    await configsCol(params.id).doc(body.key).set({ enabled, params: clean, updatedAt: new Date().toISOString(), updatedBy: s.uid, updatedByName: name }, { merge: true });
    const all = await loadConfigs(params.id);
    await adminDb.collection('clients').doc(params.id).set({ adsAutomationsOn: Object.values(all).some((c) => c.enabled) }, { merge: true });
    return NextResponse.json({ configs: all });
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const s = await staff(request, params.id);
    if (s.error) return s.error;
    const body = (await request.json().catch(() => ({}))) as { key?: string };
    if (!body.key || !KEYS.has(body.key as AutomationKey)) return NextResponse.json({ error: 'Automazione non valida' }, { status: 400 });
    const results = await runClientAutomations(params.id, { only: body.key as AutomationKey });
    return NextResponse.json({ results });
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
    const s = await staff(request, params.id);
    if (s.error) return s.error;
    const body = (await request.json().catch(() => ({}))) as { alertId?: string; item?: unknown; status?: string };
    if (!body.alertId || !ID_RE.test(body.alertId)) return NextResponse.json({ error: 'Avviso non valido' }, { status: 400 });
    const ref = alertsCol(params.id).doc(body.alertId);
    const doc = await ref.get();
    if (!doc.exists) return NextResponse.json({ error: 'Avviso non trovato' }, { status: 404 });
    if (typeof body.item === 'number') {
        if (!['proposta', 'approvata', 'scartata'].includes(body.status ?? '')) return NextResponse.json({ error: 'Stato non valido' }, { status: 400 });
        const items = [...((doc.get('items') ?? []) as any[])];
        if (!items[body.item] || !items[body.item].status) return NextResponse.json({ error: 'Proposta non trovata' }, { status: 400 });
        items[body.item] = { ...items[body.item], status: body.status, decidedBy: s.uid, decidedAt: new Date().toISOString() };
        await ref.update({ items, status: 'visto' });
    } else {
        if (!['nuovo', 'visto'].includes(body.status ?? '')) return NextResponse.json({ error: 'Stato non valido' }, { status: 400 });
        await ref.update({ status: body.status });
    }
    return NextResponse.json({ ok: true });
}
