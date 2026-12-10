/**
 * Verifica server-side dell'ID token Firebase (via jose + JWKS Google)
 * e controllo dei ruoli/permessi in Firestore (admins/{uid}), più scrittura auditLog via REST.
 *
 * Condiviso tra Vercel (api/*.ts) e Netlify (netlify/functions/*.mts).
 * Il prefisso "_" impedisce a Vercel di esporre questo file come endpoint HTTP.
 *
 * Variabili d'ambiente richieste:
 *   FIREBASE_PROJECT_ID   ID del progetto Firebase
 *   FIREBASE_DATABASE_ID  ID del database Firestore (es. ai-studio-...)
 */

import { randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export type AdminPermission = 'home' | 'sponsorships' | 'messages' | 'stats';
export type AdminRole = 'super' | 'editor';

export interface VerifiedAdmin {
  uid: string;
  email: string;
  name?: string;
  role: AdminRole;
  permissions: AdminPermission[];
  token: string;
}

export type AuthCheckResult =
  | { ok: true; admin: VerifiedAdmin }
  | { ok: false; status: 401 | 403 | 500 | 502; error: string };

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const PROJECT_ID_RE = /^[a-z0-9-]+$/;
const DATABASE_ID_RE = /^[a-zA-Z0-9._()-]+$/;
const UID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const VALID_PERMS = new Set<AdminPermission>(['home', 'sponsorships', 'messages', 'stats']);

function getFirebaseEnv(): { projectId: string; databaseId: string } | null {
  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const databaseId = (process.env.FIREBASE_DATABASE_ID || '').trim();
  if (!projectId || !databaseId) return null;
  if (!PROJECT_ID_RE.test(projectId) || !DATABASE_ID_RE.test(databaseId)) return null;
  return { projectId, databaseId };
}

export function isAuthConfigured(): boolean {
  return getFirebaseEnv() !== null;
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : null;
}

interface FirestoreValue {
  stringValue?: string;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
}

interface FirestoreDocResponse {
  fields?: Record<string, FirestoreValue>;
}

function parseAdminDoc(
  uid: string,
  fallbackEmail: string,
  token: string,
  doc: FirestoreDocResponse,
): VerifiedAdmin | null {
  const fields = doc.fields;
  if (!fields) return null;

  const role = fields.role?.stringValue;
  if (role !== 'super' && role !== 'editor') return null;

  // Coerente con firestore.rules: adminData().get('active', true) == true
  const active = fields.active?.booleanValue !== false;
  if (!active) return null;

  const rawPerms = fields.permissions?.arrayValue?.values ?? [];
  const permissions: AdminPermission[] = [];
  for (const v of rawPerms) {
    const s = v.stringValue as AdminPermission | undefined;
    if (s && VALID_PERMS.has(s) && !permissions.includes(s)) {
      permissions.push(s);
    }
  }

  const email = (fields.email?.stringValue || fallbackEmail).trim().toLowerCase();
  const name = fields.name?.stringValue?.trim() || undefined;

  return {
    uid,
    email,
    ...(name ? { name } : {}),
    role,
    permissions,
    token,
  };
}

/**
 * Verifica:
 * 1) Header Authorization: Bearer <idToken>
 * 2) Firma RS256, scadenza, aud e iss del token Firebase tramite chiavi pubbliche Google (jose)
 * 3) Presenza di admins/{uid} su Firestore con active === true e permesso richiesto (o role === 'super')
 */
export async function verifyAdminRequest(
  request: Request,
  requiredPerm: AdminPermission,
): Promise<AuthCheckResult> {
  const env = getFirebaseEnv();
  if (!env) {
    return { ok: false, status: 500, error: 'Configurazione Firebase mancante sul server' };
  }

  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, error: 'Autenticazione richiesta' };
  }

  let uid: string;
  let tokenEmail = '';
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${env.projectId}`,
      audience: env.projectId,
      algorithms: ['RS256'],
    });
    if (typeof payload.sub !== 'string' || !UID_RE.test(payload.sub)) {
      return { ok: false, status: 401, error: 'Token non valido' };
    }
    uid = payload.sub;
    if (typeof payload.email === 'string') {
      tokenEmail = payload.email.trim().toLowerCase();
    }
  } catch {
    return { ok: false, status: 401, error: 'Sessione non valida o scaduta. Accedi nuovamente.' };
  }

  const adminUrl = `https://firestore.googleapis.com/v1/projects/${env.projectId}/databases/${env.databaseId}/documents/admins/${encodeURIComponent(uid)}`;
  let docRes: Response;
  try {
    docRes = await fetch(adminUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (err) {
    console.error('[auth] Errore lettura admins su Firestore:', err);
    return { ok: false, status: 502, error: 'Impossibile verificare i permessi su Firestore' };
  }

  if (docRes.status === 404 || docRes.status === 403) {
    return { ok: false, status: 403, error: 'Accesso non autorizzato' };
  }
  if (docRes.status === 401) {
    return { ok: false, status: 401, error: 'Token rifiutato da Firestore' };
  }
  if (!docRes.ok) {
    console.error(`[auth] Firestore admins ha risposto ${docRes.status}`);
    return { ok: false, status: 502, error: 'Errore durante la verifica dei permessi' };
  }

  let docJson: FirestoreDocResponse;
  try {
    docJson = (await docRes.json()) as FirestoreDocResponse;
  } catch {
    return { ok: false, status: 502, error: 'Risposta Firestore non leggibile' };
  }

  const admin = parseAdminDoc(uid, tokenEmail, token, docJson);
  if (!admin) {
    return { ok: false, status: 403, error: 'Account amministratore non attivo o non valido' };
  }

  const allowed = admin.role === 'super' || admin.permissions.includes(requiredPerm);
  if (!allowed) {
    return { ok: false, status: 403, error: 'Permessi insufficienti per questa sezione' };
  }

  return { ok: true, admin };
}

/**
 * Scrive una voce in auditLog tramite Firestore REST :commit con server timestamp
 * (soddisfa `incoming().at == request.time` in firestore.rules) usando lo stesso token dell'utente.
 * Non lancia errori verso il chiamante: eventuali fallimenti vengono loggati sul server.
 */
export async function writeServerAuditLog(
  admin: VerifiedAdmin,
  entry: { section: string; action: string; detail?: string },
): Promise<boolean> {
  const env = getFirebaseEnv();
  if (!env) return false;

  const docId = randomUUID();
  const docName = `projects/${env.projectId}/databases/${env.databaseId}/documents/auditLog/${docId}`;

  const fields: Record<string, { stringValue: string }> = {
    uid: { stringValue: admin.uid },
    email: { stringValue: admin.email },
    section: { stringValue: entry.section.trim().slice(0, 40) },
    action: { stringValue: entry.action.trim().slice(0, 60) },
  };
  const trimmedDetail = entry.detail?.trim();
  if (trimmedDetail) {
    fields.detail = { stringValue: trimmedDetail.slice(0, 300) };
  }

  const commitUrl = `https://firestore.googleapis.com/v1/projects/${env.projectId}/databases/${env.databaseId}/documents:commit`;
  try {
    const res = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${admin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            currentDocument: { exists: false },
            updateTransforms: [
              {
                fieldPath: 'at',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      console.error(`[auditLog] Scrittura fallita (${res.status}) per ${entry.section}/${entry.action}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[auditLog] Errore durante la scrittura su Firestore:', err);
    return false;
  }
}
