/**
 * POST /api/clients/[id]/dealer-kpi/import { csv, fileName? }  (staff)
 *
 * Importa il CSV «provenienza lead» del gestionale del concessionario (lib/dealer-kpi/import-csv.ts): i mesi del file
 * diventano i dati del concessionario per quei mesi, come se venissero dallo Sheet, e lo Sheet non li tocca più.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { denyUnlessStaff, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { parseProvenienzaCsv } from '@/lib/dealer-kpi/import-csv';
import { saveImportedMonths } from '@/lib/dealer-kpi/firestore-store';

export const dynamic = 'force-dynamic';

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_CSV = 500_000;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    const denied = await denyUnlessStaff(user.uid);
    if (denied) return denied;
    if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Cliente non valido' }, { status: 400 });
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
    await saveImportedMonths(params.id, months.map((m) => ({ ...m, importedBy: user.uid }) as typeof m));
    return NextResponse.json({
        ok: true, warnings,
        months: months.map((m) => ({ month: m.month, lead: m.totals.byType.lead, preventivo: m.totals.byType.preventivo, vendita: m.totals.byType.vendita, campaigns: m.campaigns?.length ?? 0 })),
    });
}
