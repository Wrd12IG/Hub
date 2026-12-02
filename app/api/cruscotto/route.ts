import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, denyUnlessStaff } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';
import { isArchivedClient } from '@/lib/client-archive';
import { isKpiProfile } from '@/lib/kpi-profiles';
import { monthLabel, shiftMonth, type ClientMonthly } from '@/lib/kpi-compute';
import { readMailSettings, readSnapshots } from '@/lib/monthly-mail-store';
import { clientRow, portfolioTotals, sourceHealth, watchList, type CruscottoClient, type CruscottoPayload } from '@/lib/cruscotto';

export const dynamic = 'force-dynamic';

function monthKeyOf(now: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
    return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}`;
}

/** GET → tutto ciò che la home dello staff mostra, in una chiamata. Solo staff. */
export async function GET(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const denied = await denyUnlessStaff(auth.uid);
    if (denied) return denied;

    try {
        const now = new Date();
        const clientSnap = await adminDb.collection('clients')
            .select('name', 'archived', 'metaAdAccountId', 'googleAdAccountId', 'ga4PropertyId', 'windsorAccounts', 'kpiProfile', 'monthlyKpiMail')
            .get();
        const clients: CruscottoClient[] = clientSnap.docs
            .filter((d) => !isArchivedClient(d.data()))
            .map((d) => {
                const w = d.get('windsorAccounts') ?? {};
                return {
                    id: d.id, name: String(d.get('name') ?? d.id),
                    metaAdAccountId: d.get('metaAdAccountId') ?? null, googleAdAccountId: d.get('googleAdAccountId') ?? null,
                    ga4PropertyId: d.get('ga4PropertyId') ?? null, gbp: Array.isArray(w.gbp) ? w.gbp : null,
                    kpiProfile: d.get('kpiProfile') ?? null, monthlyKpiMail: d.get('monthlyKpiMail') === true,
                };
            });
        const nameOf = Object.fromEntries(clients.map((c) => [c.id, c.name]));
        const ids = clients.map((c) => c.id);

        // Fotografie: il mese in corso se qualcuno le ha già (Andamento clienti le calcola), altrimenti si risale
        // fino a tre mesi indietro all'ultimo che ne ha: la mail KPI le crea solo il giorno dell'invio, e nei primi
        // giorni del mese il cruscotto resterebbe vuoto. L'intestazione dice sempre di quale mese sono.
        let month = monthKeyOf(now);
        let raw = await readSnapshots(month, ids);
        for (let back = 1; back <= 3 && Object.keys(raw).length === 0; back++) {
            month = shiftMonth(monthKeyOf(now), -back);
            raw = await readSnapshots(month, ids);
        }
        const snapshots: Record<string, ClientMonthly> = {};
        for (const [id, s] of Object.entries(raw)) snapshots[id] = { ...s.result, name: nameOf[id] ?? s.result.name };

        // Contenuti fermi
        const pendingSnap = await adminDb.collection('editorialContents').where('approval.status', 'in', ['requested', 'changes'])
            .select('clientId', 'approval', 'status').get();
        const byClient: Record<string, { requested: number; changes: number; oldest: string | null }> = {};
        let requested = 0, changes = 0;
        for (const d of pendingSnap.docs) {
            if (d.get('status') === 'Pubblicato') continue;
            const cid = String(d.get('clientId') ?? '');
            if (!nameOf[cid]) continue;
            const a = d.get('approval') ?? {};
            const b = (byClient[cid] ??= { requested: 0, changes: 0, oldest: null });
            if (a.status === 'requested') { requested++; b.requested++; } else { changes++; b.changes++; }
            const at = typeof a.requestedAt === 'string' ? a.requestedAt : null;
            if (at && (!b.oldest || at < b.oldest)) b.oldest = at;
        }
        const pendingByClient = Object.entries(byClient)
            .map(([clientId, v]) => ({ clientId, name: nameOf[clientId], ...v }))
            .sort((a, b) => String(a.oldest ?? '9').localeCompare(String(b.oldest ?? '9')));

        // Pubblicati nel mese
        const pubSnap = await adminDb.collection('editorialContents')
            .where('publicationDate', '>=', `${month}-01`).where('publicationDate', '<=', `${month}-31`)
            .select('status', 'clientId').get();
        const published = pubSnap.docs.filter((d) => d.get('status') === 'Pubblicato' && nameOf[String(d.get('clientId'))]).length;

        // Risposte recenti dei clienti
        const since = new Date(now.getTime() - 48 * 3_600_000).toISOString();
        const recentSnap = await adminDb.collection('editorialContents').where('approval.respondedAt', '>=', since)
            .select('clientId', 'topic', 'approval').get();
        const recent = recentSnap.docs
            .map((d) => {
                const a = d.get('approval') ?? {};
                return { clientId: String(d.get('clientId') ?? ''), name: nameOf[String(d.get('clientId'))] ?? '', topic: String(d.get('topic') ?? ''), status: a.status as 'approved' | 'changes', at: String(a.respondedAt ?? ''), by: typeof a.respondedBy === 'string' && a.respondedBy ? a.respondedBy : null };
            })
            .filter((r) => r.name && r.at && (r.status === 'approved' || r.status === 'changes'))
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, 12);

        const settings = await readMailSettings();
        const inMail = clients.filter((c) => c.monthlyKpiMail);
        const missingProfile = inMail.filter((c) => !isKpiProfile(c.kpiProfile)).map((c) => ({ id: c.id, name: c.name }));

        const payload: CruscottoPayload = {
            month, monthLabel: monthLabel(month), clients: clients.length, snapshots: Object.keys(snapshots).length,
            watch: watchList(snapshots), totals: portfolioTotals(snapshots), sources: sourceHealth(clients, snapshots),
            pending: { requested, changes, clients: pendingByClient.length, byClient: pendingByClient },
            perClient: clients.map((c) => clientRow(c, snapshots[c.id], (byClient[c.id]?.requested ?? 0) + (byClient[c.id]?.changes ?? 0))),
            published,
            mail: { sendDay: settings.sendDay, included: inMail.length, missingProfile },
            recent,
        };
        return NextResponse.json(payload);
    } catch (e: any) {
        console.error('[cruscotto]', e?.message);
        return NextResponse.json({ error: 'Impossibile leggere il cruscotto' }, { status: 500 });
    }
}
