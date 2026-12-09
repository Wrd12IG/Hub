/**
 * GET /api/clients/search-console/sites
 * Le proprietà Search Console a cui il service account del Hub ha accesso (quelle che i report possono leggere),
 * per sceglierle in Setup API. Solo staff. Risposta: { sites: [{ siteUrl, permissionLevel }] }
 */
import { NextRequest, NextResponse } from 'next/server';
import { JWT } from 'google-auth-library';
import { verifyAuth, unauthorizedResponse, denyUnlessStaff } from '@/lib/api-auth';
import { readPrivateKey } from '@/lib/google-private-key';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await verifyAuth(request);
  if (!user) return unauthorizedResponse();
  const denied = await denyUnlessStaff(user.uid);
  if (denied) return denied;

  const email = process.env.GOOGLE_ANALYTICS_SERVICE_ACCOUNT_EMAIL;
  const key = readPrivateKey('GOOGLE_ANALYTICS_PRIVATE_KEY');
  if (!email || !key) return NextResponse.json({ sites: [], error: 'Manca il service account Google.' }, { status: 503 });
  try {
    const jwt = new JWT({ email, key, scopes: ['https://www.googleapis.com/auth/webmasters.readonly'] });
    const token = (await jwt.getAccessToken()).token;
    const res = await fetch('https://searchconsole.googleapis.com/webmasters/v3/sites', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return NextResponse.json({ sites: [], error: data?.error?.message || `Google ha risposto ${res.status}` }, { status: 502 });
    const sites = (data.siteEntry ?? []).map((s: any) => ({ siteUrl: s.siteUrl, permissionLevel: s.permissionLevel }))
      .sort((a: any, b: any) => a.siteUrl.localeCompare(b.siteUrl));
    return NextResponse.json({ sites, serviceAccount: email });
  } catch (e: any) {
    return NextResponse.json({ sites: [], error: e?.message ?? 'Errore' }, { status: 502 });
  }
}
