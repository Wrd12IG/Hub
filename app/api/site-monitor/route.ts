/**
 * GET /api/site-monitor
 *
 * L'elenco dei clienti con un sito registrato e lo stato del monitor di ciascuno (ultima scansione, crediti del mese, utenti designati).
 * Solo amministratori. Serve alla pagina «Monitor siti», che lancia la scansione cliente per cliente.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { isAdminUser } from '@/lib/roles';
import { monthKey } from '@/lib/site-monitor/budget';
import type { MonitorState } from '@/lib/site-monitor/store';
import { leggiGestione } from '@/lib/siti';
import { syncClientFindings } from '@/lib/site-monitor/service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    if (!isAdminUser(await getAppUser(user.uid))) return forbiddenResponse();

    const clients = await adminDb.collection('clients').get();
    const rows = await Promise.all(clients.docs.map(async (d) => {
        const websiteUrl = String(d.get('websiteUrl') ?? '').trim();
        if (!websiteUrl) return null;
        const [s, open] = await Promise.all([
            d.ref.collection('private').doc('siteMonitor').get(),
            // Problemi ancora aperti (nuovi o con un task aperto): prima si allineano con i task chiusi o eliminati e con le
            // esclusioni, così il numero è giusto appena un task viene approvato. Ignorati e risolti non contano.
            syncClientFindings(d.id, { onlyOpen: true }).then((r) => r.open).catch((e) => { console.error('[site-monitor] sync', d.id, e?.message); return null; }),
        ]);
        const state = s.exists ? (s.data() as MonitorState) : null;
        return {
            id: d.id,
            name: String(d.get('name') ?? d.id),
            websiteUrl,
            managed: leggiGestione(d.get('siteManaged')),
            enabled: state?.enabled !== false,
            lastScanAt: state?.lastScanAt ?? null,
            assignees: state?.assigneeIds?.length ?? 0,
            creditsMonth: state && state.month === monthKey(new Date()) ? state.creditsUsed : 0,
            openFindings: open,
        };
    }));
    const month = monthKey(new Date());
    return NextResponse.json({
        clients: rows.filter((r): r is NonNullable<typeof r> => r !== null).sort((a, b) => a.name.localeCompare(b.name)),
        month,
        spentThisMonth: rows.reduce((a, r) => a + (r?.creditsMonth ?? 0), 0),
    });
}
