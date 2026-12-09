/**
 * GET /api/clients/analytics/properties
 *
 * Tutte le proprietà GA4 che il Hub può leggere, per sceglierle in Setup API senza cercare l'ID a mano.
 * Le legge con le stesse credenziali dei report (lib/ga4-client.ts): l'account Google dell'agenzia
 * (GA4_OAUTH_*) e il service account (GOOGLE_ANALYTICS_*). Usa accountSummaries, che elenca le proprietà di
 * tutti gli account: la vecchia chiamata a /properties senza filtro veniva rifiutata da Google.
 *
 * Risposta: { properties: [{ propertyId, displayName, account, via }] }
 */
import { NextRequest, NextResponse } from 'next/server';
import { JWT, OAuth2Client } from 'google-auth-library';
import { verifyAuth, unauthorizedResponse, denyUnlessStaff } from '@/lib/api-auth';
import { readPrivateKey } from '@/lib/google-private-key';

export const dynamic = 'force-dynamic';

type Via = 'account' | 'service';

async function tokens(): Promise<{ via: Via; token: string }[]> {
  const out: { via: Via; token: string }[] = [];
  const { GA4_OAUTH_REFRESH_TOKEN: rt, GA4_OAUTH_CLIENT_ID: id, GA4_OAUTH_CLIENT_SECRET: secret } = process.env;
  if (rt && id && secret) {
    try {
      const o = new OAuth2Client(id, secret);
      o.setCredentials({ refresh_token: rt });
      const t = (await o.getAccessToken()).token;
      if (t) out.push({ via: 'account', token: t });
    } catch { /* token non valido: si prova il service account */ }
  }
  const email = process.env.GOOGLE_ANALYTICS_SERVICE_ACCOUNT_EMAIL;
  const key = readPrivateKey('GOOGLE_ANALYTICS_PRIVATE_KEY');
  if (email && key) {
    try {
      const j = new JWT({ email, key, scopes: ['https://www.googleapis.com/auth/analytics.readonly'] });
      const t = (await j.getAccessToken()).token;
      if (t) out.push({ via: 'service', token: t });
    } catch { /* niente service account */ }
  }
  return out;
}

async function summaries(token: string) {
  const props: { propertyId: string; displayName: string; account: string }[] = [];
  let pageToken = '';
  for (let i = 0; i < 20; i++) {
    const url = `https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Google ha risposto ${res.status}`);
    for (const a of data.accountSummaries ?? []) {
      for (const p of a.propertySummaries ?? []) {
        props.push({ propertyId: String(p.property ?? '').replace('properties/', ''), displayName: p.displayName ?? '', account: a.displayName ?? '' });
      }
    }
    pageToken = data.nextPageToken ?? '';
    if (!pageToken) break;
  }
  return props;
}

export async function GET(request: NextRequest) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const denied = await denyUnlessStaff(user.uid);
  if (denied) return denied;

  const ts = await tokens();
  if (!ts.length) return NextResponse.json({ properties: [], error: 'Nessuna credenziale Google configurata per GA4.' }, { status: 503 });

  const seen = new Map<string, { propertyId: string; displayName: string; account: string; via: Via }>();
  const errors: string[] = [];
  for (const { via, token } of ts) {
    try {
      for (const p of await summaries(token)) if (p.propertyId && !seen.has(p.propertyId)) seen.set(p.propertyId, { ...p, via });
    } catch (e: any) {
      errors.push(`${via === 'account' ? 'account agenzia' : 'service account'}: ${e?.message ?? e}`);
    }
  }
  const properties = Array.from(seen.values()).sort((a, b) => a.displayName.localeCompare(b.displayName, 'it'));
  return NextResponse.json({ properties, errors }, { status: properties.length || !errors.length ? 200 : 502 });
}
