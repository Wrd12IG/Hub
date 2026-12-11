import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, denyUnlessStaff } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';
import { isArchivedClient } from '@/lib/client-archive';
import { isKpiProfile } from '@/lib/kpi-profiles';
import { monthLabel, shiftMonth, type ClientMonthly } from '@/lib/kpi-compute';
import { readMailSettings, readSnapshots } from '@/lib/monthly-mail-store';
import type { ProductionItem } from '@/lib/mansioni';
import { clientRow, portfolioTotals, sourceHealth, watchList, type CruscottoClient, type CruscottoPayload } from '@/lib/cruscotto';

export const dynamic = 'force-dynamic';

function monthKeyOf(now: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).formatToParts(now);
    return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}`;
}

// Copia di 30 secondi per istanza: è uguale per tutto lo staff e la leggono Cruscotto e Clienti a ogni apertura.
// ?fresh=1 la salta (es. dopo una modifica).
let cache: { at: number; payload: CruscottoPayload } | null = null;
const CACHE_MS = 30_000;

/** GET → tutto ciò che la home dello staff mostra, in una chiamata. Solo staff. */
export async function GET(request: NextRequest) {
    const auth = await verifyAuth(request);
    if (!auth) return unauthorizedResponse();
    const denied = await denyUnlessStaff(auth.uid);
    if (denied) return denied;

    if (cache && Date.now() - cache.at < CACHE_MS && request.nextUrl.searchParams.get('fresh') !== '1') return NextResponse.json(cache.payload);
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

        // Tutte le letture partono insieme (prima una dopo l'altra: ~1,5 s). Il mese delle fotografie si decide prima,
        // i pubblicati del mese ne dipendono e partono appena è noto.
        // Fotografie: il mese in corso se qualcuno le ha già (Andamento clienti le calcola), altrimenti si risale
        // fino a tre mesi indietro all'ultimo che ne ha: la mail KPI le crea solo il giorno dell'invio, e nei primi
        // giorni del mese il cruscotto resterebbe vuoto. L'intestazione dice sempre di quale mese sono.
        const snapshotsP = (async () => {
            let mk = monthKeyOf(now);
            let r = await readSnapshots(mk, ids);
            for (let back = 1; back <= 3 && Object.keys(r).length === 0; back++) {
                mk = shiftMonth(monthKeyOf(now), -back);
                r = await readSnapshots(mk, ids);
            }
            const pub = await adminDb.collection('editorialContents')
                .where('publicationDate', '>=', `${mk}-01`).where('publicationDate', '<=', `${mk}-31`)
                .select('status', 'clientId').get();
            return { month: mk, raw: r, pubSnap: pub };
        })();
        const since = new Date(now.getTime() - 48 * 3_600_000).toISOString();
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(now);
        const until = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date(now.getTime() + 21 * 86_400_000));
        const prodFields = ['clientId', 'topic', 'format', 'publicationDate', 'status', 'imageUrls', 'videoUrl', 'storyMedia', 'copy', 'approval', 'taskId', 'taskIds'];
        const [{ month, raw, pubSnap }, pendingSnap, recentSnap, prodSnap, changesDocs, settings] = await Promise.all([
            snapshotsP,
            adminDb.collection('editorialContents').where('approval.status', 'in', ['requested', 'changes']).select('clientId', 'approval', 'status').get(),
            adminDb.collection('editorialContents').where('approval.respondedAt', '>=', since).select('clientId', 'topic', 'approval').get(),
            adminDb.collection('editorialContents').where('publicationDate', '>=', today).where('publicationDate', '<=', `${until}~`).select(...prodFields).get(),
            adminDb.collection('editorialContents').where('approval.status', '==', 'changes').select(...prodFields).get(),
            readMailSettings(),
        ]);
        const snapshots: Record<string, ClientMonthly> = {};
        for (const [id, s] of Object.entries(raw)) snapshots[id] = { ...s.result, name: nameOf[id] ?? s.result.name };

        // Contenuti fermi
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
        const published = pubSnap.docs.filter((d) => d.get('status') === 'Pubblicato' && nameOf[String(d.get('clientId'))]).length;

        // Risposte recenti dei clienti
        const recent = recentSnap.docs
            .map((d) => {
                const a = d.get('approval') ?? {};
                return { clientId: String(d.get('clientId') ?? ''), name: nameOf[String(d.get('clientId'))] ?? '', topic: String(d.get('topic') ?? ''), status: a.status as 'approved' | 'changes', at: String(a.respondedAt ?? ''), by: typeof a.respondedBy === 'string' && a.respondedBy ? a.respondedBy : null };
            })
            .filter((r) => r.name && r.at && (r.status === 'approved' || r.status === 'changes'))
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, 12);

        // Produzione: i contenuti dei prossimi 21 giorni e quelli con modifiche chieste (per grafica e contenuti)
        const toItem = (d: FirebaseFirestore.QueryDocumentSnapshot): ProductionItem => {
            const imgs = d.get('imageUrls'); const story = d.get('storyMedia'); const a = d.get('approval') ?? {};
            const video = typeof d.get('videoUrl') === 'string' && !!d.get('videoUrl') || (Array.isArray(story) && story.some((m: any) => m?.kind === 'video'));
            const ids = Array.isArray(d.get('taskIds')) ? d.get('taskIds') : (d.get('taskId') ? [d.get('taskId')] : []);
            return {
                id: d.id, clientId: String(d.get('clientId') ?? ''), topic: String(d.get('topic') ?? ''), format: String(d.get('format') ?? ''),
                publicationDate: String(d.get('publicationDate') ?? '').slice(0, 10), status: String(d.get('status') ?? ''),
                hasMedia: (Array.isArray(imgs) && imgs.length > 0) || video || (Array.isArray(story) && story.length > 0), hasVideo: !!video,
                hasCopy: typeof d.get('copy') === 'string' && d.get('copy').trim().length > 0,
                approval: a.status === 'requested' || a.status === 'approved' || a.status === 'changes' ? a.status : null,
                comment: typeof a.comment === 'string' && a.comment.trim() ? a.comment.trim() : null, taskIds: ids.map(String),
            };
        };
        const production: ProductionItem[] = prodSnap.docs.filter((d) => nameOf[String(d.get('clientId'))]).map(toItem);
        const seen = new Set(production.map((p) => p.id));
        for (const d of changesDocs.docs) if (!seen.has(d.id) && nameOf[String(d.get('clientId'))] && d.get('status') !== 'Pubblicato') production.push(toItem(d));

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
            production,
        };
        cache = { at: Date.now(), payload };
        return NextResponse.json(payload);
    } catch (e: any) {
        console.error('[cruscotto]', e?.message);
        return NextResponse.json({ error: 'Impossibile leggere il cruscotto' }, { status: 500 });
    }
}
