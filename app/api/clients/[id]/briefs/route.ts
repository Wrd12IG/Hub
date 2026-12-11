import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, denyUnlessClientAllowed, getAppUser, ownsClientResource } from '@/lib/api-auth';
import { buildClientBrief, parseClientBrief, toClientBriefItem } from '@/lib/client-brief';
import { notifyUsers } from '@/lib/server-notify';
import type { Brief } from '@/lib/data';

export const dynamic = 'force-dynamic';

/** I servizi che il cliente può scegliere, raggruppati per categoria (le collezioni sono leggibili solo dallo staff). */
async function serviziPerCategoria() {
  const [cats, servs] = await Promise.all([adminDb.collection('briefServiceCategories').get(), adminDb.collection('briefServices').get()]);
  const services = servs.docs.map((d) => ({ id: d.id, name: String(d.get('name') || ''), categoryId: String(d.get('categoryId') || '') })).filter((s) => s.name);
  return cats.docs
    .map((c) => ({ id: c.id, name: String(c.get('name') || ''), services: services.filter((s) => s.categoryId === c.id).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'it')) }))
    .filter((c) => c.name && c.services.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/** GET: i brief di QUEL cliente, con i soli campi che il cliente deve vedere, e i servizi tra cui scegliere. */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const denied = await denyUnlessClientAllowed(user.uid, params.id);
  if (denied) return denied;
  try {
    const [snap, services] = await Promise.all([
      adminDb.collection('briefs').where('clientId', '==', params.id).get(),
      serviziPerCategoria().catch(() => []),
    ]);
    const items = snap.docs
      .map((d) => toClientBriefItem({ id: d.id, ...(d.data() as Omit<Brief, 'id'>) } as Brief))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return NextResponse.json({ items, services });
  } catch (error) {
    console.error('[client briefs GET]', error);
    return NextResponse.json({ error: 'Errore nel caricamento' }, { status: 500 });
  }
}

/** POST { title, request, deadline?, references?, serviceIds?, budget?, … (lib/client-brief.ts) }: il cliente invia una richiesta. Nasce "Inviato". */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const appUser = await getAppUser(user.uid);
  if (!ownsClientResource(appUser, params.id)) return forbiddenResponse();

  const parsed = parseClientBrief(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const clientSnap = await adminDb.collection('clients').doc(params.id).get();
    if (!clientSnap.exists) return NextResponse.json({ error: 'Cliente non trovato' }, { status: 404 });
    const client = clientSnap.data() as any;
    // Solo servizi che esistono davvero
    if (parsed.value.serviceIds?.length) {
      const refs = parsed.value.serviceIds.map((sid) => adminDb.collection('briefServices').doc(sid));
      const found = await adminDb.getAll(...refs);
      parsed.value.serviceIds = found.filter((d) => d.exists).map((d) => d.id);
    }
    const doc = buildClientBrief(parsed.value, {
      clientId: params.id, clientName: client.name || '', userId: user.uid, userName: (appUser as any)?.name || 'Cliente', now: new Date(),
    });
    const ref = await adminDb.collection('briefs').add(JSON.parse(JSON.stringify(doc)));
    await notifyUsers((client.managedBy as string[]) || [], {
      title: '📝 Nuovo brief dal cliente',
      text: `${client.name} ha inviato una richiesta: "${doc.title}"`,
      type: 'brief_assigned', category: 'brief', priority: 'high',
      link: `/briefs?briefId=${ref.id}`, resourceId: ref.id, resourceType: 'brief',
    });
    return NextResponse.json({ id: ref.id }, { status: 201 });
  } catch (error) {
    console.error('[client briefs POST]', error);
    return NextResponse.json({ error: 'Errore nell\'invio' }, { status: 500 });
  }
}
