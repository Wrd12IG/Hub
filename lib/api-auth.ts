/**
 * lib/api-auth.ts
 * 
 * Centralized auth middleware for all API routes.
 * Usage:
 *   const user = await verifyAuth(request);
 *   if (!user) return unauthorizedResponse();
 */

import { adminAuth, adminDb } from '@/lib/firebase-admin';
import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { isStaffUser as hasStaffRole, isPortalUser, isClientScoped, type Capability, type ClientRef } from '@/lib/roles';
import { decideAccess, describeDenial, enforcementMode, shouldBlock } from '@/lib/roles-guard';
import { canViewFinancialsServer } from '@/lib/financial-access';

// ─── Auth Verification ────────────────────────────────────────────────────────

export interface AuthUser {
  uid: string;
  email?: string;
}

/**
 * Verify Firebase ID token from Authorization header.
 * Returns the decoded user or null if invalid/missing.
 */
export async function verifyAuth(request: Request): Promise<AuthUser | null> {
  try {
    const authHeader = request.headers.get('Authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : null;

    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        return { uid: decoded.uid, email: decoded.email };
      } catch (err: any) {
        // Firebase Admin not configured (missing env vars) is an operational/deploy
        // problem, not a signal to trust the caller — never treat a failed
        // verification as "authenticated". Any invalid/expired/forged token must
        // be rejected, otherwise `Authorization: Bearer <anything>` would pass
        // on every API route that relies on this check.
        console.error('[api-auth] Firebase verifyIdToken failed — rejecting request:', err.message);
        return null;
      }
    }

    return null;
  } catch (err: any) {
    // DYNAMIC_SERVER_USAGE non è un guasto: è Next.js che in build prova a
    // prerenderizzare una route e noi leggiamo gli header. Loggarlo come
    // "Unexpected error" con dieci righe di stack a ogni deploy trasformava il
    // log in rumore — ed è in mezzo a quel rumore che sono rimasti nascosti per
    // mesi un digest che non partiva e delle automazioni mai eseguite. Quando
    // l'allarme suona sempre, nessuno lo sente più.
    //
    // La cura vera è `export const dynamic = 'force-dynamic'` sulla route; qui
    // si evita solo di descrivere male ciò che resta.
    if (err?.digest === 'DYNAMIC_SERVER_USAGE') {
      console.warn('[api-auth] verifyAuth chiamata durante il prerender: la route ha bisogno di export const dynamic = "force-dynamic".');
      return null;
    }
    console.error('[api-auth] Unexpected error in verifyAuth:', err);
    return null;
  }
}

/** Return a standardized 401 Unauthorized response */
export function unauthorizedResponse(message = 'Unauthorized') {
  return NextResponse.json({ error: message }, { status: 401 });
}

/** Return a standardized 403 Forbidden response */
export function forbiddenResponse(message = 'Forbidden') {
  return NextResponse.json({ error: message }, { status: 403 });
}

// ─── Role / Ownership Checks ──────────────────────────────────────────────────
//
// verifyAuth() only proves the caller is a signed-in user — it says nothing
// about what they're allowed to do. Most API routes in this app currently skip
// this second step entirely (see app/api/clients/[id]/route.ts before this
// helper existed: any authenticated user, any role, could PUT/DELETE/PATCH any
// client). Use these helpers in every route that touches another party's data,
// and prefer extending them over re-deriving role checks ad hoc per route.

export interface AppUser {
  id: string;
  /** Il valore salvato: può essere anche uno dei ruoli per mansione (lib/roles.ts) o, per dati vecchi, qualcosa di inatteso. */
  role?: string;
  clientId?: string;
  status?: string;
  extraRoles?: string[];
  portalLevel?: string;
  /** Mansione (lib/mansioni.ts): decide cosa si vede nei report, non gli accessi alle altre pagine. */
  mansione?: unknown;
}

/** Look up the Firestore profile (role, clientId) for an authenticated caller. */
/**
 * Solo staff. Per le route che *scrivono credenziali* (i token OAuth di
 * LinkedIn, Meta, TikTok, YouTube): oggi nessun flusso permette a un cliente
 * di collegare da sé i propri account, quindi non c'è motivo perché un utente
 * con ruolo "Cliente" possa scrivere o cancellare token — nemmeno i propri.
 * Se un domani quel flusso esisterà, questa è la riga da allentare
 * deliberatamente, non per distrazione.
 */
export async function denyUnlessStaff(uid: string): Promise<NextResponse | null> {
  if (!isStaffUser(await getAppUser(uid))) return forbiddenResponse();
  return null;
}

/**
 * Autorizzazione per tutte le route sotto /api/clients/[id]: lo staff vede
 * qualunque cliente, un utente con ruolo "Cliente" solo il proprio.
 *
 * Restituisce la Response da ritornare quando l'accesso va negato, oppure
 * `null` quando è consentito — così a ogni route bastano due righe subito
 * dopo verifyAuth, senza ripetere la stessa logica trenta volte (e senza
 * dimenticarsene, che è esattamente quello che era successo).
 *
 * Non ri-verifica il token: prende l'uid già validato da verifyAuth.
 */
export async function denyUnlessClientAllowed(uid: string, clientId: string): Promise<NextResponse | null> {
  const user = await getAppUser(uid);
  if (!isStaffUser(user) && !ownsClientResource(user, clientId)) return forbiddenResponse();
  return null;
}

/**
 * Profilo di chi chiama, con una copia in memoria di 30 secondi per istanza del server: ogni chiamata API lo rilegge per
 * i permessi, e una pagina ne fa diverse insieme. Un cambio di ruolo o una disattivazione valgono entro 30 secondi.
 */
const APP_USER_TTL_MS = 30_000;
const appUserCache = new Map<string, { at: number; p: Promise<AppUser | null> }>();

export function clearAppUserCache(uid?: string): void {
  if (uid) appUserCache.delete(uid); else appUserCache.clear();
}

export async function getAppUser(uid: string): Promise<AppUser | null> {
  const hit = appUserCache.get(uid);
  if (hit && Date.now() - hit.at < APP_USER_TTL_MS) return hit.p;
  const p = (async () => {
    const snap = await adminDb.collection('users').doc(uid).get();
    if (!snap.exists) return null;
    return { id: snap.id, ...(snap.data() as Omit<AppUser, 'id'>) };
  })();
  appUserCache.set(uid, { at: Date.now(), p });
  // Un errore non resta in memoria
  p.catch(() => appUserCache.delete(uid));
  if (appUserCache.size > 500) appUserCache.delete(appUserCache.keys().next().value as string);
  return p;
}

/**
 * True per chi ha un ruolo dello staff che esiste (Amministratore, Project Manager, le mansioni, Collaboratore) ed è attivo.
 * Prima valeva «chiunque non sia Cliente»: un utente senza ruolo, con un ruolo scritto male o inattivo passava per staff.
 * Ora si nega (docs/ruoli.md): un ruolo sconosciuto non ha accesso.
 */
export function isStaffUser(user: AppUser | null): boolean {
  return hasStaffRole(user);
}

/** True when an active "Cliente"-role user's own clientId matches the resource's client id. */
export function ownsClientResource(user: AppUser | null, clientId: string): boolean {
  return isPortalUser(user) && user!.clientId === clientId;
}

/**
 * Controllo per CAPACITÀ (lib/roles.ts) e, per quelle legate a un cliente, per CLIENTE ASSEGNATO.
 * Restituisce la Response da ritornare se l'accesso va negato, oppure `null`.
 *
 * Per ora vale la modalità «observe» (ROLES_ENFORCEMENT non impostata): non blocca, scrive nel log «sarebbe negato»
 * e lascia passare. Si passa a «enforce» solo dopo la prova con un account per ruolo (lib/roles-guard.ts).
 * Va chiamata DOPO denyUnlessStaff / denyUnlessClientAllowed, che restano il controllo di base.
 */
export async function denyUnlessCan(uid: string, capability: Capability, clientId?: string): Promise<NextResponse | null> {
  const user = await getAppUser(uid);

  let client: ClientRef | null = null;
  if (clientId && isClientScoped(capability)) {
    const snap = await adminDb.collection('clients').doc(clientId).get();
    if (snap.exists) {
      const d = snap.data() as { managedBy?: string[]; socialManagerId?: string; backupManagerId?: string };
      client = { id: clientId, managedBy: d.managedBy, socialManagerId: d.socialManagerId, backupManagerId: d.backupManagerId };
    }
  }
  const financialsGranted = capability === 'economics.view' ? await canViewFinancialsServer(adminDb, user) : false;

  const decision = decideAccess({ user, capability, client, financialsGranted });
  if (decision.allowed) return null;

  const mode = enforcementMode(process.env.ROLES_ENFORCEMENT);
  console.warn(describeDenial(mode, uid, user?.role, capability, clientId, decision.reason!));
  return shouldBlock(decision, mode) ? forbiddenResponse() : null;
}

// ─── Token Store (AES-256-CBC) ────────────────────────────────────────────────

const ENCRYPTION_KEY_HEX = process.env.ENCRYPTION_KEY || '';

function getEncryptionKey(): Buffer | null {
  if (!ENCRYPTION_KEY_HEX || ENCRYPTION_KEY_HEX.length !== 64) return null;
  return Buffer.from(ENCRYPTION_KEY_HEX, 'hex');
}

/**
 * Encrypt a token string with AES-256-CBC.
 * Returns "iv:encrypted" hex string.
 */
export function encryptToken(token: string): string {
  const key = getEncryptionKey();
  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('[api-auth] ENCRYPTION_KEY is not configured — refusing to store token in plain text in production. Set ENCRYPTION_KEY as a 64-char hex string in your environment variables.');
    }
    console.warn('[api-auth] ENCRYPTION_KEY not set — storing token in plain text (DEV only)');
    return token;
  }

  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt a token string previously encrypted with encryptToken.
 */
export function decryptToken(encryptedToken: string): string {
  const key = getEncryptionKey();
  if (!key) return encryptedToken; // DEV plain text fallback
  const [ivHex, encryptedHex] = encryptedToken.split(':');
  if (!ivHex || !encryptedHex) return encryptedToken;
  const iv = Buffer.from(ivHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

// ─── Client Integration Token Helpers ────────────────────────────────────────

export type IntegrationPlatform = 'meta' | 'google' | 'linkedin' | 'tiktok' | 'youtube' | 'gbp' | 'klaviyo';

export interface IntegrationToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number; // Unix timestamp ms
  accountId?: string; // Ad account / GA4 property / etc.
  extra?: Record<string, string>;
}

/**
 * Save an integration token for a specific client in Firestore.
 * The access token is encrypted before storage.
 */
export async function saveClientToken(
  clientId: string,
  platform: IntegrationPlatform,
  tokenData: IntegrationToken
): Promise<void> {
  const encrypted: Record<string, any> = {
    ...tokenData,
    accessToken: encryptToken(tokenData.accessToken),
    updatedAt: Date.now()
  };

  if (tokenData.refreshToken) {
    encrypted.refreshToken = encryptToken(tokenData.refreshToken);
  }

  // Rimuovi campi undefined per non far arrabbiare Firestore
  Object.keys(encrypted).forEach(key => {
    if (encrypted[key] === undefined) delete encrypted[key];
  });
  
  if (encrypted.extra) {
    Object.keys(encrypted.extra).forEach(key => {
      if (encrypted.extra[key] === undefined) delete encrypted.extra[key];
    });
  }

  await adminDb
    .collection('clients')
    .doc(clientId)
    .collection('integrations')
    .doc(platform)
    .set({ ...encrypted, updatedAt: Date.now() }, { merge: true });
}

/**
 * Retrieve and decrypt an integration token for a client.
 * Returns null if the integration is not configured.
 */
export async function getClientToken(
  clientId: string,
  platform: IntegrationPlatform
): Promise<IntegrationToken | null> {
  const snap = await adminDb
    .collection('clients')
    .doc(clientId)
    .collection('integrations')
    .doc(platform)
    .get();

  if (!snap.exists) return null;
  const data = snap.data() as IntegrationToken;

  return {
    ...data,
    accessToken: decryptToken(data.accessToken),
    refreshToken: data.refreshToken ? decryptToken(data.refreshToken) : undefined,
  };
}

// ─── Cron / Automation Secret Verification ───────────────────────────────────

export function verifyCronSecret(request: Request): boolean {
  const secret = request.headers.get('x-cron-secret');
  return secret === process.env.CRON_SECRET;
}
