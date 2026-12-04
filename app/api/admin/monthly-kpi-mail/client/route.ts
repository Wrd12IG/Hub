import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser } from '@/lib/api-auth';
import { followsClient, reportScope } from '@/lib/report-access';
import { adminDb } from '@/lib/firebase-admin';
import { isMonthKey } from '@/lib/manual-kpis';
import { computeClientMonth } from '@/lib/kpi-monthly';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * POST { clientId, month } → calcola i KPI di UN cliente per il mese (legge le piattaforme, 10-40 s) e ne salva la
 * fotografia. Un cliente per chiamata: con le settimane un cliente può metterci più di un minuto: il limite è 300 secondi, quindi chi vuole calcolarli tutti li chiama uno
 * alla volta (la pagina di anteprima, il giro automatico). Amministratori su tutti, Account sui clienti che seguono.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (!auth) return unauthorizedResponse();
  const scope = reportScope(await getAppUser(auth.uid));
  if (scope === 'none') return forbiddenResponse();

  const body = await request.json().catch(() => null);
  if (!body || typeof body.clientId !== 'string' || !body.clientId || !isMonthKey(body.month)) {
    return NextResponse.json({ error: 'Servono clientId e month (AAAA-MM).' }, { status: 400 });
  }
  if (scope === 'mine') {
    const c = await adminDb.collection('clients').doc(body.clientId).get();
    if (!c.exists || !followsClient({ managedBy: c.get('managedBy'), socialManagerId: c.get('socialManagerId'), backupManagerId: c.get('backupManagerId') }, auth.uid)) return forbiddenResponse();
  }
  try {
    const out = await computeClientMonth(body.clientId, body.month);
    if (!out.ok) return NextResponse.json({ error: out.message }, { status: out.reason === 'not_found' ? 404 : 400 });
    return NextResponse.json({ result: out.result });
  } catch (e: any) {
    console.error(`[monthly-kpi-mail/client] ${body.clientId}:`, e?.message);
    return NextResponse.json({ error: 'Calcolo non riuscito' }, { status: 500 });
  }
}
