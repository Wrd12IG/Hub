/**
 * GET /api/siti/audit — per ogni cliente con un sito, l'ultimo «Audit SEO e AI» (clients/{id}/aiAudits, kind seo-geo)
 * in breve: punteggi, quando, controlli falliti, link rotti, offerte scadute. Per la sezione Siti (stessi permessi).
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { isAdminUser } from '@/lib/roles';
import { leggiGestione } from '@/lib/siti';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    if (!isAdminUser(await getAppUser(user.uid))) return forbiddenResponse();

    const clients = await adminDb.collection('clients').get();
    const rows = await Promise.all(clients.docs.map(async (d) => {
        const websiteUrl = String(d.get('websiteUrl') ?? '').trim();
        if (!websiteUrl || d.get('archived') === true) return null;
        // Senza filtro su kind: così non serve un indice composto
        const snap = await d.ref.collection('aiAudits').orderBy('ranAt', 'desc').limit(10).get().catch(() => null);
        const a = snap?.docs.map((x) => x.data() as any).find((x) => x.kind === 'seo-geo') ?? null;
        const controls: any[] = Array.isArray(a?.controls) ? a.controls : [];
        return {
            id: d.id,
            name: String(d.get('name') ?? d.id),
            websiteUrl,
            managed: leggiGestione(d.get('siteManaged')),
            audit: a ? {
                ranAt: a.ranAt ?? null,
                seo: a.seo?.score ?? null,
                geo: a.geo?.score ?? null,
                critical: controls.filter((c) => c.status === 'fail' && c.severity === 'critical').length,
                failed: controls.filter((c) => c.status === 'fail').length,
                broken: Array.isArray(a.broken) ? a.broken.length : null,
                expired: Array.isArray(a.expired) ? a.expired.length : null,
            } : null,
        };
    }));
    return NextResponse.json({ clients: rows.filter((r): r is NonNullable<typeof r> => r !== null).sort((x, y) => x.name.localeCompare(y.name)) });
}
