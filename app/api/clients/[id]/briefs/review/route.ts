/**
 * POST /api/clients/[id]/briefs/review — prima dell'invio, l'AI rilegge la richiesta e propone miglioramenti
 * (lib/brief-ai.ts). Non salva niente: il cliente sceglie cosa accettare e poi invia con /briefs.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, denyUnlessClientAllowed } from '@/lib/api-auth';
import { parseClientBrief } from '@/lib/client-brief';
import { buildBriefReviewPrompt, normalizeBriefReview } from '@/lib/brief-ai';
import { askClaudeJson } from '@/lib/claude';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessClientAllowed(user.uid, params.id);
    if (denied) return denied;

    const body = await request.json().catch(() => ({}));
    const parsed = parseClientBrief(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const snap = await adminDb.collection('clients').doc(params.id).get();
    const c = (snap.data() ?? {}) as any;
    const names: string[] = Array.isArray(body?.serviceNames) ? body.serviceNames.filter((s: unknown) => typeof s === 'string').map((s: string) => s.slice(0, 80)).slice(0, 20) : [];
    try {
        const raw = await askClaudeJson({
            prompt: buildBriefReviewPrompt(parsed.value, { clientName: c.name ?? 'Cliente', sector: c.sector || c.industry || c.settore || undefined, services: names }),
            maxTokens: 2500,
            timeoutMs: 45_000,
            expectKey: 'suggestions',
        });
        return NextResponse.json(normalizeBriefReview(raw, parsed.value));
    } catch (e) {
        console.error('[brief review]', params.id, e);
        // Se l'AI non risponde il cliente invia comunque: nessuna proposta
        return NextResponse.json({ summary: '', suggestions: [], questions: [], unavailable: true });
    }
}
