import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { deleteClientCascade } from '@/lib/client-delete';
import { canViewFinancialsServer, withoutFinancials, FINANCIAL_CLIENT_FIELDS } from '@/lib/financial-access';
import { splitPrivateFields, savePrivateFields, readPrivateFields } from '@/lib/client-private';
import { hasLegacyPrivateFields, migrateClientDoc } from '@/lib/client-private-migrate';
import { validateKpiFields } from '@/lib/kpi-profiles';
import { verifyAuth, unauthorizedResponse, forbiddenResponse, getAppUser, isStaffUser, ownsClientResource, saveClientToken, clearAppUserCache } from '@/lib/api-auth';
import { isAdminUser } from '@/lib/roles';
import { sitesAfterLegacyEdit, sitesOf } from '@/lib/client-sites';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await verifyAuth(request as import('next/server').NextRequest);
  if (!auth) return unauthorizedResponse();

  // A client can view their own profile; anyone else needs to be staff. Before
  // this check, any authenticated user — any role, any client — could read any
  // other client's full record here.
  const user = await getAppUser(auth.uid);
  if (!isStaffUser(user) && !ownsClientResource(user, params.id)) return forbiddenResponse();

  try {
    const id = params.id;
    const docRef = adminDb.collection('clients').doc(id);
    const doc = await docRef.get();

    if (!doc.exists) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Migrazione automatica dei dati interni (piano media, post-lead) nell'area solo-staff: al primo accesso a questo
    // cliente, chiunque sia a chiederlo, i vecchi campi del documento vengono copiati, verificati e tolti. Se fallisce,
    // niente di grave: la lettura ripiega sul vecchio campo e ci riprova la volta dopo (e il giro notturno).
    if (hasLegacyPrivateFields(doc.data() as Record<string, unknown>)) {
      await migrateClientDoc(doc as any, { apply: true, deleteLegacy: true })
        .catch((e) => console.error(`[clients/${id}] migrazione dati interni fallita:`, e?.message));
    }

    // Leggi le integrazioni social in parallelo (solo presence, nessun token in chiaro)
    const integrationsRef = docRef.collection('integrations');
    const [youtubeSnap, tiktokSnap, linkedinSnap, klaviyoSnap, youtubePublicSnap] = await Promise.all([
      integrationsRef.doc('youtube').get(),
      integrationsRef.doc('tiktok').get(),
      integrationsRef.doc('linkedin').get(),
      integrationsRef.doc('klaviyo').get(),
      integrationsRef.doc('youtube_public').get(),
    ]);

    const youtubeData = youtubeSnap.exists ? youtubeSnap.data() : null;
    const tiktokData  = tiktokSnap.exists  ? tiktokSnap.data()  : null;
    const linkedinData = linkedinSnap.exists ? linkedinSnap.data() : null;
    const klaviyoData = klaviyoSnap.exists ? klaviyoSnap.data() : null;
    const youtubePublicData = youtubePublicSnap.exists ? youtubePublicSnap.data() : null;

    // L'utente «Cliente» riceve solo ciò che serve a Overview e Audit: niente budget, piano media, note interne, token
    // pubblico, referenti o dati di lavoro. (Lo staff riceve il documento intero.)
    if (!isStaffUser(user)) {
      const d = doc.data() as any;
      return NextResponse.json({
        id: doc.id,
        name: d.name,
        websiteUrl: d.websiteUrl,
        industry: d.industry,
        ga4PropertyId: d.ga4PropertyId,
        metaAdAccountId: d.metaAdAccountId,
        metaCampaignFilter: d.metaCampaignFilter,
        googleAdAccountId: d.googleAdAccountId,
        windsorAccounts: d.windsorAccounts,
        // I siti del cliente (anche quello ricavato dai campi vecchi): la Overview mostra una scheda per sito
        sites: sitesOf(d),
        lastSeoScore: d.lastSeoScore,
      });
    }

    // Piano media, post-lead, budget, note e token stanno in clients/{id}/private (solo staff): qui tornano nel documento.
    const canFinancials = await canViewFinancialsServer(adminDb, user);
    const privateRaw = await readPrivateFields(adminDb, id, doc.data() as Record<string, unknown>);
    // Budget e note solo a chi ha il permesso: né dal documento (vecchio campo non ancora migrato) né dall'area riservata.
    const privateFields = canFinancials ? privateRaw : withoutFinancials(privateRaw as Record<string, unknown>);
    const baseDoc = canFinancials ? doc.data() : withoutFinancials(doc.data() as Record<string, unknown>);

    return NextResponse.json({
      id: doc.id,
      ...baseDoc,
      ...privateFields,
      // I siti del cliente, sempre come elenco (per chi non li ha mai salvati, quello ricavato dai campi vecchi)
      sites: sitesOf(baseDoc as Record<string, unknown>),
      // Social organico — solo flag di presenza e nome visibile, mai token cifrati
      hasYoutubeToken:    !!youtubeData?.accessToken,
      youtubeChannelName: youtubeData?.extra?.channelName ?? null,
      // Modalità "solo ID canale" (dati pubblici): nessun token, solo ID e nome visibile
      youtubePublicChannelId:   youtubePublicData?.channelId ?? null,
      youtubePublicChannelName: youtubePublicData?.channelName ?? null,
      hasTiktokToken:     !!tiktokData?.accessToken,
      tiktokDisplayName:  tiktokData?.extra?.displayName ?? null,
      hasLinkedinToken:   !!linkedinData?.accessToken,
      linkedinOrgName:    linkedinData?.extra?.organizationName ?? linkedinData?.extra?.orgName ?? null,
      hasKlaviyoToken:    !!klaviyoData?.accessToken,
      klaviyoAccountName: klaviyoData?.extra?.accountName ?? null,
    });
  } catch (error) {
    console.error(`Error fetching client ${params.id}:`, error);
    return NextResponse.json({ error: 'Failed to fetch client' }, { status: 500 });
  }
}


export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await verifyAuth(request as import('next/server').NextRequest);
  if (!auth) return unauthorizedResponse();
  if (!isStaffUser(await getAppUser(auth.uid))) return forbiddenResponse();

  try {
    const id = params.id;
    const body = await request.json();
    const docRef = adminDb.collection('clients').doc(id);
    
    const doc = await docRef.get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Se il cliente ha già i siti salvati, una modifica a sito, GA4 o Search Console li aggiorna insieme (il primo sito = i campi vecchi)
    const patchedSites = sitesAfterLegacyEdit(doc.data() as Record<string, unknown>, body);
    if (patchedSites) body.sites = patchedSites;
    // Il token del link pubblico si cambia solo da /api/clients/[id]/public-link (tiene allineato l'indice).
    delete body.publicToken; delete body.publicTokenCreatedAt;
    // Archiviare è dell'amministratore e passa da /api/clients/[id]/archive: un modulo di modifica non deve poterlo cambiare.
    delete body.archived; delete body.archivedAt;
    // Senza il permesso finanziario budget e note si ignorano (non si sovrascrivono con i valori vuoti di un modulo che non li mostrava).
    if (!(await canViewFinancialsServer(adminDb, await getAppUser(auth.uid)))) for (const f of FINANCIAL_CLIENT_FIELDS) delete body[f];
    const { rest, privateFields } = splitPrivateFields(body);
    const updateData: Record<string, unknown> = {
      ...rest,
      updatedAt: new Date().toISOString()
    };

    // Remove id from update payload if it exists
    if (updateData.id) delete updateData.id;

    await savePrivateFields(adminDb, id, privateFields, updateData);

    return NextResponse.json({
      id,
      ...doc.data(),
      ...updateData,
      ...privateFields
    });
  } catch (error) {
    console.error(`Error updating client ${params.id}:`, error);
    return NextResponse.json({ error: 'Failed to update client' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await verifyAuth(request as import('next/server').NextRequest);
  if (!auth) return unauthorizedResponse();
  // Cancella anche budget, token delle integrazioni, link pubblico e tutto il lavoro collegato: solo un amministratore.
  if (!isAdminUser(await getAppUser(auth.uid))) return forbiddenResponse("Solo un amministratore puo' eliminare un cliente.");

  try {
    const id = params.id;
    const doc = await adminDb.collection('clients').doc(id).get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    const { clientUserIds, removed } = await deleteClientCascade(adminDb, id);

    // Gli utenti con ruolo Cliente collegati non si cancellano (potrebbe servire riassegnarli): perdono l'accesso.
    for (const uid of clientUserIds) {
      await adminAuth.updateUser(uid, { disabled: true }).then(() => adminAuth.revokeRefreshTokens(uid)).catch(() => {});
      await adminDb.collection('users').doc(uid).update({ status: 'Inattivo', updatedAt: new Date().toISOString() }).catch(() => {});
      clearAppUserCache(uid);
    }

    return NextResponse.json({ success: true, removed, disabledUsers: clientUserIds.length });
  } catch (error) {
    console.error(`Error deleting client ${params.id}:`, error);
    return NextResponse.json({ error: 'Failed to delete client' }, { status: 500 });
  }
}



export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await verifyAuth(request);
  if (!auth) return unauthorizedResponse();
  if (!isStaffUser(await getAppUser(auth.uid))) return forbiddenResponse();

  try {
    const id = params.id;
    const body = await request.json();
    const docRef = adminDb.collection('clients').doc(id);
    
    const doc = await docRef.get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Il Property ID di GA4 è solo un numero: un'email (autocompilata dal browser) o «G-…» non arriverebbe mai a Google
    if (typeof body.ga4PropertyId === 'string' && body.ga4PropertyId.trim() !== '' && !/^\d{6,}$/.test(body.ga4PropertyId.trim())) {
      return NextResponse.json({ error: 'Il Property ID di GA4 deve essere un numero (es. 345678901), non un\'email né il codice G-…' }, { status: 400 });
    }

    // L'Ad Account Meta si salva nel formato di Windsor (solo numero): Business Manager lo mostra
    // come act_123…, ma con il prefisso la lettura dei dati non trova l'account.
    if (typeof body.metaAdAccountId === 'string') {
      body.metaAdAccountId = body.metaAdAccountId.trim().replace(/^act_/i, '');
      if (body.metaAdAccountId !== '' && !/^\d{6,}$/.test(body.metaAdAccountId)) {
        return NextResponse.json({ error: 'L\'Ad Account ID di Meta deve essere un numero (es. 1083559196248959, con o senza act_).' }, { status: 400 });
      }
    }

    // Prefisso del nome campagna (clienti senza account Meta proprio): testo libero, vuoto = nessun filtro
    if (typeof body.metaCampaignFilter === 'string') {
      body.metaCampaignFilter = body.metaCampaignFilter.trim().slice(0, 80);
    }

    // Profilo KPI e flag della mail mensile: un booleano finto ("false" stringa) metterebbe il cliente nella mail
    const kpiError = validateKpiFields(body);
    if (kpiError) return NextResponse.json({ error: kpiError }, { status: 400 });

    // 1. Gestione sicura dei token
    if (body.metaAccessToken) {
      await saveClientToken(id, 'meta', {
        accessToken: body.metaAccessToken,
        accountId: body.metaAdAccountId,
        extra: { pageId: body.metaPageId }
      });
      body.hasMetaToken = true;
      delete body.metaAccessToken; // Non salvare mai il token in chiaro nel documento client!
    }

    if (body.googleRefreshToken) {
      await saveClientToken(id, 'google', {
        accessToken: '', // Per Google spesso basta il refresh
        refreshToken: body.googleRefreshToken,
        accountId: body.googleAdAccountId,
        extra: { ga4PropertyId: body.ga4PropertyId }
      });
      delete body.googleRefreshToken;
    }

    if (body.gbpAccessToken || body.gbpRefreshToken) {
      await saveClientToken(id, 'gbp', {
        accessToken: body.gbpAccessToken || '',
        refreshToken: body.gbpRefreshToken || '',
        accountId: body.gbpAccountId,
      });
      delete body.gbpAccessToken;
      delete body.gbpRefreshToken;
    }

    // 2. Aggiornamento dei restanti campi pubblici (il token del link pubblico passa solo da /public-link)
    // Se il cliente ha già i siti salvati, una modifica a sito, GA4 o Search Console li aggiorna insieme (il primo sito = i campi vecchi)
    const patchedSites = sitesAfterLegacyEdit(doc.data() as Record<string, unknown>, body);
    if (patchedSites) body.sites = patchedSites;
    delete body.publicToken; delete body.publicTokenCreatedAt;
    delete body.archived; delete body.archivedAt; // solo da /api/clients/[id]/archive (amministratore)
    if (!(await canViewFinancialsServer(adminDb, await getAppUser(auth.uid)))) for (const f of FINANCIAL_CLIENT_FIELDS) delete body[f];
    const { rest, privateFields } = splitPrivateFields(body);
    const updateData: Record<string, unknown> = {
      ...rest,
      updatedAt: new Date().toISOString()
    };

    if (updateData.id) delete updateData.id;

    // mediaPlan, postLead, budget e note vanno in clients/{id}/private, non nel documento leggibile dal Cliente.
    await savePrivateFields(adminDb, id, privateFields, updateData);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(`Error patching client ${params.id}:`, error);
    return NextResponse.json({ error: 'Failed to patch client' }, { status: 500 });
  }
}

