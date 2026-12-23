import { getUserAvatar } from '@/lib/utils';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, denyUnlessClientAllowed } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/clients/[id]/referente
 * Chi segue il cliente in agenzia (il referente della scheda), per la home dell'area cliente: solo nome, foto, mansione ed email di lavoro.
 * Niente telefono (può essere il cellulare personale) né altri dati del profilo. Lo stesso cliente o lo staff.
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const denied = await denyUnlessClientAllowed(user.uid, params.id);
  if (denied) return denied;

  try {
    const client = await adminDb.collection('clients').doc(params.id).get();
    // Il referente è il «Social Media Manager Assegnato/a» della scheda (come in Admin); se manca, il primo di managedBy
    // (che è un elenco, non un id: passarlo intero a doc() faceva fallire la richiesta).
    const d0 = client.exists ? client.data() ?? {} : {};
    const managed = Array.isArray(d0.managedBy) ? (d0.managedBy as unknown[]).find((x): x is string => typeof x === 'string' && !!x) : undefined;
    const managerId = (typeof d0.socialManagerId === 'string' && d0.socialManagerId) || managed;
    if (!managerId) return NextResponse.json({ referente: null });
    const u = await adminDb.collection('users').doc(managerId).get();
    if (!u.exists) return NextResponse.json({ referente: null });
    const d = u.data() as { name?: string; email?: string; avatar?: string; mansione?: string; status?: string };
    if (d.status && d.status !== 'Attivo') return NextResponse.json({ referente: null });
    return NextResponse.json({
      referente: { name: d.name ?? '', email: d.email ?? null, avatar: getUserAvatar({ avatar: d.avatar, name: d.name }) ?? null, mansione: d.mansione ?? null },
    });
  } catch (error) {
    console.error('[referente GET]', error);
    return NextResponse.json({ error: 'Errore nel caricamento' }, { status: 500 });
  }
}
