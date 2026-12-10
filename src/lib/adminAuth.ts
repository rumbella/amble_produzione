import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';

export type AdminPermission = 'home' | 'sponsorships' | 'messages' | 'stats';
export type AdminRole = 'super' | 'editor';

export const ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'home',
  'sponsorships',
  'messages',
  'stats',
] as const;

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  home: 'Homepage',
  sponsorships: 'Sponsorizzazioni',
  messages: 'Messaggi in diretta',
  stats: 'Statistiche',
};

const VALID_PERM_SET = new Set<string>(ADMIN_PERMISSIONS);

export function sanitizePermissions(raw: unknown): AdminPermission[] {
  if (!Array.isArray(raw)) return [];
  const out: AdminPermission[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_PERM_SET.has(item) && !out.includes(item as AdminPermission)) {
      out.push(item as AdminPermission);
    }
  }
  return out;
}

export interface AdminRecord {
  uid: string;
  role: AdminRole;
  email: string;
  name?: string;
  permissions: AdminPermission[];
  active: boolean;
  addedBy?: string;
  addedAt?: Date | null;
}

export interface AdminInvite {
  email: string;
  name?: string;
  permissions: AdminPermission[];
  invitedBy: string;
  invitedAt?: Date | null;
}

export interface AuditLogEntry {
  id: string;
  uid: string;
  email: string;
  section: string;
  action: string;
  detail?: string;
  at: Date | null;
}

export function timestampToDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatRomeDateTime(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString('it-IT');
  }
}

export function hasAdminPerm(admin: AdminRecord | null, perm: AdminPermission): boolean {
  if (!admin || !admin.active) return false;
  if (admin.role === 'super') return true;
  return admin.permissions.includes(perm);
}

export function parseAdminRecord(uid: string, data: Record<string, unknown>): AdminRecord | null {
  const role = data.role;
  if (role !== 'super' && role !== 'editor') return null;
  return {
    uid,
    role,
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : undefined,
    permissions: sanitizePermissions(data.permissions),
    active: data.active !== false,
    addedBy: typeof data.addedBy === 'string' && data.addedBy.trim() ? data.addedBy.trim() : undefined,
    addedAt: timestampToDate(data.addedAt),
  };
}

export function parseAdminInvite(emailId: string, data: Record<string, unknown>): AdminInvite {
  return {
    email: emailId.trim().toLowerCase(),
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : undefined,
    permissions: sanitizePermissions(data.permissions),
    invitedBy: typeof data.invitedBy === 'string' ? data.invitedBy : '',
    invitedAt: timestampToDate(data.invitedAt),
  };
}

/**
 * Scrive una voce in auditLog rispettando esattamente firestore.rules:
 * keys hasOnly ['uid', 'email', 'action', 'section', 'detail', 'at'],
 * uid == request.auth.uid, at == serverTimestamp(), limiti lunghezza.
 */
export async function writeClientAuditLog(
  user: User,
  entry: { section: string; action: string; detail?: string },
): Promise<boolean> {
  try {
    const payload: Record<string, unknown> = {
      uid: user.uid,
      email: (user.email || '').trim().toLowerCase(),
      section: entry.section.trim().slice(0, 40),
      action: entry.action.trim().slice(0, 60),
      at: serverTimestamp(),
    };
    const trimmedDetail = entry.detail?.trim();
    if (trimmedDetail) {
      payload.detail = trimmedDetail.slice(0, 300);
    }
    await addDoc(collection(db, 'auditLog'), payload);
    return true;
  } catch (err) {
    console.error('[auditLog] Errore scrittura client:', err);
    return false;
  }
}

export type AdminResolutionResult =
  | { status: 'authorized'; admin: AdminRecord; justActivated?: boolean }
  | { status: 'suspended'; admin: AdminRecord }
  | { status: 'unverified_invite' }
  | { status: 'denied' };

/**
 * Risolve il profilo amministratore dell'utente autenticato:
 * 1) Legge admins/{uid}. Se esiste, verifica active.
 * 2) Se non esiste, controlla adminInvites/{email.toLowerCase()}.
 *    Se esiste un invito e l'email Google è verificata, crea admins/{uid},
 *    elimina l'invito e registra "accesso attivato" in auditLog.
 */
export async function resolveOrActivateAdmin(user: User): Promise<AdminResolutionResult> {
  const adminRef = doc(db, 'admins', user.uid);
  const adminSnap = await getDoc(adminRef);

  if (adminSnap.exists()) {
    const parsed = parseAdminRecord(user.uid, adminSnap.data() as Record<string, unknown>);
    if (!parsed) return { status: 'denied' };
    if (!parsed.active) return { status: 'suspended', admin: parsed };
    return { status: 'authorized', admin: parsed };
  }

  const emailLower = (user.email || '').trim().toLowerCase();
  if (!emailLower) return { status: 'denied' };

  const inviteRef = doc(db, 'adminInvites', emailLower);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch {
    return { status: 'denied' };
  }

  if (!inviteSnap.exists()) {
    return { status: 'denied' };
  }

  if (!user.emailVerified) {
    return { status: 'unverified_invite' };
  }

  const inviteData = inviteSnap.data() as Record<string, unknown>;
  const permissions = sanitizePermissions(inviteData.permissions);
  const invitedBy = typeof inviteData.invitedBy === 'string' ? inviteData.invitedBy : '';
  const inviteName = typeof inviteData.name === 'string' ? inviteData.name.trim() : '';
  const resolvedName = (inviteName || user.displayName || '').trim();

  const newAdminPayload: Record<string, unknown> = {
    role: 'editor',
    email: emailLower,
    permissions,
    active: true,
    addedBy: invitedBy,
    addedAt: serverTimestamp(),
  };
  if (resolvedName) {
    newAdminPayload.name = resolvedName.slice(0, 80);
  }

  await setDoc(adminRef, newAdminPayload);

  try {
    await deleteDoc(inviteRef);
  } catch (err) {
    console.warn('[adminAuth] Impossibile eliminare invito già attivato:', err);
  }

  await writeClientAuditLog(user, {
    section: 'accessi',
    action: 'accesso attivato',
    detail: `Primo accesso da invito (${permissions.length ? permissions.join(', ') : 'nessun permesso'})`,
  });

  const createdSnap = await getDoc(adminRef);
  if (createdSnap.exists()) {
    const parsed = parseAdminRecord(user.uid, createdSnap.data() as Record<string, unknown>);
    if (parsed && parsed.active) {
      return { status: 'authorized', admin: parsed, justActivated: true };
    }
  }

  return {
    status: 'authorized',
    justActivated: true,
    admin: {
      uid: user.uid,
      role: 'editor',
      email: emailLower,
      ...(resolvedName ? { name: resolvedName } : {}),
      permissions,
      active: true,
      addedBy: invitedBy,
      addedAt: new Date(),
    },
  };
}

export function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
