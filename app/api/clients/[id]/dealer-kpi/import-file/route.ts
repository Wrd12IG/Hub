/**
 * POST /api/clients/[id]/dealer-kpi/import-file { rows: string[][], fileName? }  (staff)
 *
 * Carica un file con le colonne dello Sheet del cliente (letto nel browser, Excel o CSV): i mesi del file diventano i dati
 * del cliente per quei mesi, come se venissero dallo Sheet, e la sincronizzazione dello Sheet non li tocca più.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { forbiddenResponse, getAppUser, isStaffUser, unauthorizedResponse, verifyAuth } from '@/lib/api-auth';
import { saveImportedMonths } from '@/lib/dealer-kpi/firestore-store';
import { monthsFromRows } from '@/lib/dealer-kpi/import-file';

export const dynamic = 'force-dynamic';

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_ROWS = 20_000;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
    if (!ID_RE.test(params.id)) return NextResponse.json({ error: 'Cliente non valido' }, { status: 400 });
    const user = await verifyAuth(request);
    if (!user) return unauthorizedResponse();
    if (!isStaffUser(await getAppUser(user.uid))) return forbiddenResponse();
    const client = await adminDb.collection('clients').doc(params.id).get();
    if (!client.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as { rows?: unknown; fileName?: unknown };
    if (!Array.isArray(body.rows) || body.rows.length === 0) return NextResponse.json({ error: 'Il file è vuoto.' }, { status: 400 });
    if (body.rows.length > MAX_ROWS) return NextResponse.json({ error: 'Il file ha troppe righe.' }, { status: 400 });
    const rows = body.rows.map((r) => (Array.isArray(r) ? r.slice(0, 10).map((c) => String(c ?? '').slice(0, 200)) : []));
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 200) : '';

    const res = monthsFromRows(rows, new Date().toISOString(), fileName);
    if (res.error) return NextResponse.json({ error: res.error, issues: res.issues.slice(0, 5) }, { status: 400 });
    await saveImportedMonths(params.id, res.months.map((m) => ({ ...m, importedBy: user.uid }) as typeof m));
    const skipped = res.issues.filter((i) => i.level === 'errore').length;
    return NextResponse.json({
        ok: true, skipped, warnings: res.issues.slice(0, 5).map((i) => `Riga ${i.row}: ${i.message}`),
        months: res.months.map((m) => ({ month: m.month, lead: m.totals.byType.lead, appuntamento: m.totals.byType.appuntamento, preventivo: m.totals.byType.preventivo, vendita: m.totals.byType.vendita })),
    });
}
