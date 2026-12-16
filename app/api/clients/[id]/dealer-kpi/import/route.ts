/**
 * POST /api/clients/[id]/dealer-kpi/import { csv, fileName? }  (staff, o il cliente stesso dalla sua area)
 * GET  /api/clients/[id]/dealer-kpi/import → i mesi già caricati da file (per l'area cliente)
 *
 * Importa il CSV «provenienza lead» del gestionale del concessionario (lib/dealer-kpi/import-csv.ts): i mesi del file
 * diventano i dati del concessionario per quei mesi, come se venissero dallo Sheet, e lo Sheet non li tocca più.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, isStaffUser, ownsClientResource, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { parseProvenienzaCsv } from '@/lib/dealer-kpi/import-csv';
import { saveImportedMonths } from '@/lib/dealer-kpi/firestore-store';

export const dynamic = 'force-dynamic';

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_CSV = 500_000;

/** Lo staff su qualunque cliente; un utente «Cliente» solo sul proprio. */
async function allowed(request: NextRequest, clientId: string): Promise<{ uid: string; byClient: boolean } | NextResponse> {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const app = await getAppUser(user.uid);
    if (isStaffUser(app)) return { uid: user.uid, byClient: false };
    if (ownsClientResource(app, clientId)) return { uid: user.uid, byClient: true };
    return forbiddenResponse();
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
    if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Cliente non valido' }, { status: 400 });
    const who = await allowed(request, params.id);
    if (who instanceof NextResponse) return who;
    const snap = await adminDb.collection('clients').doc(params.id).collection('dealerKpi').where('origin', '==', 'import').get();
    const months = snap.docs.map((d) => {
        const t = d.get('totals') as { byType?: Record<string, number> } | undefined;
        return { month: d.id, lead: t?.byType?.lead ?? 0, preventivo: t?.byType?.preventivo ?? 0, vendita: t?.byType?.vendita ?? 0, importedAt: String(d.get('syncedAt') ?? ''), fileName: String(d.get('fileName') ?? '') };
    }).sort((a, b) => b.month.localeCompare(a.month));
    return NextResponse.json({ months });
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Cliente non valido' }, { status: 400 });
    const who = await allowed(request, params.id);
    if (who instanceof NextResponse) return who;
    const user = { uid: who.uid };
    const client = await adminDb.collection('clients').doc(params.id).get();
    if (!client.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as { csv?: unknown; fileName?: unknown };
    const csv = typeof body.csv === 'string' ? body.csv : '';
    if (!csv.trim()) return NextResponse.json({ error: 'Il file è vuoto.' }, { status: 400 });
    if (csv.length > MAX_CSV) return NextResponse.json({ error: 'Il file è troppo grande.' }, { status: 400 });
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 200) : '';

    const { months, warnings } = parseProvenienzaCsv(csv, fileName);
    if (months.length === 0) {
        return NextResponse.json({ error: 'Nel file non ho trovato righe con Mese, Fonte e Lead: è il CSV «provenienza lead» del gestionale?', warnings }, { status: 400 });
    }
    await saveImportedMonths(params.id, months.map((m) => ({ ...m, importedBy: user.uid, importedByClient: who.byClient }) as typeof m));
    return NextResponse.json({
        ok: true, warnings,
        months: months.map((m) => ({ month: m.month, lead: m.totals.byType.lead, preventivo: m.totals.byType.preventivo, vendita: m.totals.byType.vendita, campaigns: m.campaigns?.length ?? 0 })),
    });
}
