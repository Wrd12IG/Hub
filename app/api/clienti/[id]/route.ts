import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, denyUnlessStaff, getAppUser } from '@/lib/api-auth';
import { hidesReports } from '@/lib/report-access';
import { adminDb } from '@/lib/firebase-admin';
import { isArchivedClient } from '@/lib/client-archive';
import { monthLabel, shiftMonth, type ClientMonthly } from '@/lib/kpi-compute';
import { readSnapshots } from '@/lib/monthly-mail-store';
import { clientRow, type SchedaPayload } from '@/lib/cruscotto';
import { sitesOf } from '@/lib/client-sites';

export const dynamic = 'force-dynamic';

function monthKeyOf(now: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
    return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}`;
}

/** GET /api/clienti/[id] → testata, fotografia, post fermi e risposte recenti. Solo staff. */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const denied = await denyUnlessStaff(auth.uid);
    if (denied) return denied;

    try {
        const id = params.id;
        const now = new Date();
        const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();
        // Tutte le letture insieme (prima una dopo l'altra: ~1 s). I pubblicati del mese partono appena il mese è noto.
        const snapP = (async () => {
            let mk = monthKeyOf(now);
            let r = await readSnapshots(mk, [id]);
            for (let back = 1; back <= 3 && !r[id]; back++) { mk = shiftMonth(monthKeyOf(now), -back); r = await readSnapshots(mk, [id]); }
            // Intervallo su un campo solo + filtro in codice: così non servono indici composti (uguaglianza + intervallo)
            const pub = await adminDb.collection('editorialContents')
                .where('publicationDate', '>=', `${mk}-01`).where('publicationDate', '<=', `${mk}-31\uf8ff`).select('status', 'clientId').get();
            return { month: mk, raw: r, pubSnap: pub };
        })();
        const [doc, { month, raw, pubSnap }, me, pendingSnap, recentSnap] = await Promise.all([
            adminDb.collection('clients').doc(id).get(),
            snapP,
            getAppUser(auth.uid),
            adminDb.collection('editorialContents').where('clientId', '==', id).where('approval.status', 'in', ['requested', 'changes'])
                .select('topic', 'status', 'approval', 'publicationDate').get(),
            adminDb.collection('editorialContents').where('approval.respondedAt', '>=', since).select('topic', 'approval', 'clientId').get(),
        ]);
        if (!doc.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
        const d = doc.data() as Record<string, any>;
        const w = d.windsorAccounts ?? {};
        const base = clientRow(
            { id, name: String(d.name ?? id), metaAdAccountId: d.metaAdAccountId ?? null, googleAdAccountId: d.googleAdAccountId ?? null, ga4PropertyId: d.ga4PropertyId ?? null, gbp: Array.isArray(w.gbp) ? w.gbp : null, kpiProfile: d.kpiProfile ?? null },
            undefined, 0,
        );
        // Grafica e contenuti non vedono i numeri dei clienti (lib/report-access.ts)
        const noReports = hidesReports(me);
        const snapshot = raw[id] && !noReports ? { ...raw[id].result, name: base.name } : null;

        const pendingPosts = pendingSnap.docs
            .filter((x) => x.get('status') !== 'Pubblicato')
            .map((x) => { const a = x.get('approval') ?? {}; return { id: x.id, topic: String(x.get('topic') ?? 'Contenuto'), status: a.status as 'requested' | 'changes', requestedAt: typeof a.requestedAt === 'string' ? a.requestedAt : null, publicationDate: typeof x.get('publicationDate') === 'string' ? x.get('publicationDate') : null }; })
            .sort((a, b) => String(a.requestedAt ?? '9').localeCompare(String(b.requestedAt ?? '9')));

        const published = pubSnap.docs.filter((x) => x.get('clientId') === id && x.get('status') === 'Pubblicato').length;

        const recent = recentSnap.docs
            .filter((x) => x.get('clientId') === id)
            .map((x) => { const a = x.get('approval') ?? {}; return { id: x.id, topic: String(x.get('topic') ?? 'Contenuto'), status: a.status as 'approved' | 'changes', at: String(a.respondedAt ?? ''), by: typeof a.respondedBy === 'string' && a.respondedBy ? a.respondedBy : null }; })
            .filter((r) => r.at && (r.status === 'approved' || r.status === 'changes'))
            .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);

        const payload: SchedaPayload = {
            client: {
                ...clientRow({ id, name: base.name, metaAdAccountId: d.metaAdAccountId ?? null, googleAdAccountId: d.googleAdAccountId ?? null, ga4PropertyId: d.ga4PropertyId ?? null, gbp: Array.isArray(w.gbp) ? w.gbp : null, kpiProfile: d.kpiProfile ?? null }, snapshot ?? undefined, pendingPosts.length),
                archived: isArchivedClient(d), websiteUrl: sitesOf(d)[0]?.url ?? null, logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : null,
                hasPublicToken: typeof d.publicToken === 'string' && d.publicToken.length > 0, monthlyKpiMail: d.monthlyKpiMail === true,
            },
            snapshot, month, monthLabel: monthLabel(month), pendingPosts, published, recent,
        };
        return NextResponse.json(payload);
    } catch (e: any) {
        console.error('[clienti/[id]]', e?.message);
        return NextResponse.json({ error: 'Impossibile leggere la scheda' }, { status: 500 });
    }
}
