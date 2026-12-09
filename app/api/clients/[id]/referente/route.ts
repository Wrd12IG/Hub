import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, denyUnlessClientAllowed } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/clients/[id]/referente
 * Chi segue il cliente in agenzia, per la home dell'area cliente: solo nome, foto, mansione ed email di lavoro.
 * Niente telefono (può essere il cellulare personale) né altri dati del profilo. Lo stesso cliente o lo staff.
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const denied = await denyUnlessClientAllowed(user.uid, params.id);
  if (denied) return denied;

  try {
    const client = await adminDb.collection('clients').doc(params.id).get();
    const managerId = client.exists ? (client.data()?.managedBy as string | undefined) : undefined;
    if (!managerId) return NextResponse.json({ referente: null });
    const u = await adminDb.collection('users').doc(managerId).get();
    if (!u.exists) return NextResponse.json({ referente: null });
    const d = u.data() as { name?: string; email?: string; avatar?: string; mansione?: string; status?: string };
    if (d.status && d.status !== 'Attivo') return NextResponse.json({ referente: null });
    return NextResponse.json({
      referente: { name: d.name ?? '', email: d.email ?? null, avatar: d.avatar ?? null, mansione: d.mansione ?? null },
    });
  } catch (error) {
    console.error('[referente GET]', error);
    return NextResponse.json({ error: 'Errore nel caricamento' }, { status: 500 });
  }
}
