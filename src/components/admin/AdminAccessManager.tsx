import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Edit3,
  MailPlus,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  ADMIN_PERMISSION_LABELS,
  ADMIN_PERMISSIONS,
  AdminInvite,
  AdminPermission,
  AdminRecord,
  formatRomeDateTime,
  parseAdminInvite,
  parseAdminRecord,
  writeClientAuditLog,
} from '../../lib/adminAuth';

const inputCls =
  'w-full rounded-md bg-white/5 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-white/40 placeholder:text-white/30';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AdminAccessManagerProps {
  currentUser: User;
  currentAdmin: AdminRecord;
}

export function AdminAccessManager({ currentUser, currentAdmin }: AdminAccessManagerProps) {
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Stato form nuovo invito
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [invitePerms, setInvitePerms] = useState<AdminPermission[]>([...ADMIN_PERMISSIONS]);

  // Stato modifica inline di un editor
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPerms, setEditPerms] = useState<AdminPermission[]>([]);

  // Stato conferma eliminazione inline (senza window.confirm)
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [confirmCancelInvite, setConfirmCancelInvite] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [adminsSnap, invitesSnap] = await Promise.all([
        getDocs(collection(db, 'admins')),
        getDocs(collection(db, 'adminInvites')),
      ]);

      const parsedAdmins: AdminRecord[] = [];
      for (const d of adminsSnap.docs) {
        const rec = parseAdminRecord(d.id, d.data() as Record<string, unknown>);
        if (rec) parsedAdmins.push(rec);
      }
      parsedAdmins.sort((a, b) => {
        if (a.role !== b.role) return a.role === 'super' ? -1 : 1;
        return (a.email || a.uid).localeCompare(b.email || b.uid);
      });

      const parsedInvites: AdminInvite[] = invitesSnap.docs
        .map((d) => parseAdminInvite(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.invitedAt?.getTime() ?? 0) - (a.invitedAt?.getTime() ?? 0));

      setAdmins(parsedAdmins);
      setInvites(parsedInvites);
    } catch (err) {
      console.error('[AdminAccessManager] Errore caricamento accessi:', err);
      setNotice({ kind: 'error', text: 'Impossibile caricare la lista degli accessi da Firestore.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const adminNameByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of admins) {
      map.set(a.uid, a.name ? `${a.name} (${a.email})` : a.email || a.uid);
    }
    return map;
  }, [admins]);

  const togglePerm = (list: AdminPermission[], perm: AdminPermission): AdminPermission[] =>
    list.includes(perm) ? list.filter((p) => p !== perm) : [...list, perm];

  const hasAllPerms = (list: AdminPermission[]): boolean =>
    ADMIN_PERMISSIONS.every((p) => list.includes(p));

  const toggleAllPerms = (list: AdminPermission[]): AdminPermission[] =>
    hasAllPerms(list) ? [] : [...ADMIN_PERMISSIONS];

  /* ---------- Invita gestore ---------- */

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const normalizedEmail = inviteEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      setNotice({ kind: 'error', text: 'Inserisci un indirizzo email Google valido.' });
      return;
    }

    if (admins.some((a) => a.email === normalizedEmail)) {
      setNotice({
        kind: 'error',
        text: `L’account ${normalizedEmail} è già presente tra i gestori. Modifica i suoi permessi nella tabella sopra.`,
      });
      return;
    }

    setBusyKey('invite');
    try {
      const trimmedName = inviteName.trim().slice(0, 80);
      const payload: Record<string, unknown> = {
        permissions: invitePerms,
        invitedBy: currentUser.uid,
        invitedAt: serverTimestamp(),
      };
      if (trimmedName) {
        payload.name = trimmedName;
      }

      await setDoc(doc(db, 'adminInvites', normalizedEmail), payload);
      await writeClientAuditLog(currentUser, {
        section: 'accessi',
        action: 'invitato gestore',
        detail: `${normalizedEmail} · permessi: ${invitePerms.length ? invitePerms.join(', ') : 'nessuno'}`,
      });

      setInviteEmail('');
      setInviteName('');
      setInvitePerms([...ADMIN_PERMISSIONS]);
      setNotice({
        kind: 'ok',
        text: `Invito salvato per ${normalizedEmail}. Al primo accesso con Google su /admin l’account verrà attivato automaticamente.`,
      });
      await loadAll();
    } catch (err) {
      console.error('[AdminAccessManager] Errore invito:', err);
      setNotice({ kind: 'error', text: 'Errore durante il salvataggio dell’invito.' });
    } finally {
      setBusyKey(null);
    }
  };

  /* ---------- Annulla invito ---------- */

  const handleCancelInvite = async (email: string) => {
    setBusyKey(`cancel:${email}`);
    setNotice(null);
    try {
      await deleteDoc(doc(db, 'adminInvites', email));
      await writeClientAuditLog(currentUser, {
        section: 'accessi',
        action: 'annullato invito',
        detail: email,
      });
      setConfirmCancelInvite(null);
      setNotice({ kind: 'ok', text: `Invito per ${email} annullato.` });
      await loadAll();
    } catch (err) {
      console.error('[AdminAccessManager] Errore annulla invito:', err);
      setNotice({ kind: 'error', text: 'Impossibile annullare l’invito.' });
    } finally {
      setBusyKey(null);
    }
  };

  /* ---------- Modifica permessi / nome editor ---------- */

  const startEdit = (target: AdminRecord) => {
    setEditingUid(target.uid);
    setEditName(target.name ?? '');
    setEditPerms([...target.permissions]);
    setConfirmRemoveUid(null);
    setNotice(null);
  };

  const handleSaveEdit = async (target: AdminRecord) => {
    if (target.role !== 'editor') return;
    setBusyKey(`edit:${target.uid}`);
    setNotice(null);
    try {
      const trimmedName = editName.trim().slice(0, 80);
      await updateDoc(doc(db, 'admins', target.uid), {
        permissions: editPerms,
        name: trimmedName,
      });
      await writeClientAuditLog(currentUser, {
        section: 'accessi',
        action: 'modificati permessi gestore',
        detail: `${target.email} → ${editPerms.length ? editPerms.join(', ') : 'nessun permesso'}`,
      });
      setEditingUid(null);
      setNotice({ kind: 'ok', text: `Permessi aggiornati per ${target.email}.` });
      await loadAll();
    } catch (err) {
      console.error('[AdminAccessManager] Errore salvataggio editor:', err);
      setNotice({ kind: 'error', text: 'Errore durante l’aggiornamento del gestore.' });
    } finally {
      setBusyKey(null);
    }
  };

  /* ---------- Sospendi / Riattiva editor ---------- */

  const handleToggleActive = async (target: AdminRecord) => {
    if (target.role !== 'editor') return;
    const nextActive = !target.active;
    setBusyKey(`toggle:${target.uid}`);
    setNotice(null);
    try {
      await updateDoc(doc(db, 'admins', target.uid), {
        active: nextActive,
      });
      await writeClientAuditLog(currentUser, {
        section: 'accessi',
        action: nextActive ? 'riattivato gestore' : 'sospeso gestore',
        detail: target.email,
      });
      setNotice({
        kind: 'ok',
        text: nextActive ? `Account ${target.email} riattivato.` : `Account ${target.email} sospeso.`,
      });
      await loadAll();
    } catch (err) {
      console.error('[AdminAccessManager] Errore stato editor:', err);
      setNotice({ kind: 'error', text: 'Impossibile aggiornare lo stato del gestore.' });
    } finally {
      setBusyKey(null);
    }
  };

  /* ---------- Rimuovi editor ---------- */

  const handleRemoveEditor = async (target: AdminRecord) => {
    if (target.role !== 'editor') return;
    setBusyKey(`remove:${target.uid}`);
    setNotice(null);
    try {
      await deleteDoc(doc(db, 'admins', target.uid));
      await writeClientAuditLog(currentUser, {
        section: 'accessi',
        action: 'rimosso gestore',
        detail: target.email,
      });
      setConfirmRemoveUid(null);
      if (editingUid === target.uid) setEditingUid(null);
      setNotice({ kind: 'ok', text: `Gestore ${target.email} rimosso.` });
      await loadAll();
    } catch (err) {
      console.error('[AdminAccessManager] Errore rimozione editor:', err);
      setNotice({ kind: 'error', text: 'Impossibile rimuovere il gestore.' });
    } finally {
      setBusyKey(null);
    }
  };

  if (currentAdmin.role !== 'super') {
    return null;
  }

  return (
    <div className="max-w-5xl mx-auto p-5 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs uppercase tracking-widest text-white/50 flex items-center gap-2">
            <Users size={15} /> Gestione accessi e ruoli
          </h2>
          <p className="text-xs text-white/45 mt-1">
            Invita collaboratori tramite email Google e assegna i permessi per singola sezione della dashboard.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:text-white hover:border-white/35 disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Aggiorna
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-md px-4 py-3 text-sm ${
            notice.kind === 'ok'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
              : 'bg-red-500/15 text-red-300 border border-red-500/25'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Elenco gestori attuali */}
      <section className="rounded-lg border border-white/10 bg-white/[0.02] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase tracking-widest text-white/60 font-semibold flex items-center gap-2">
            <UserCheck size={14} /> Gestori abilitati ({admins.length})
          </h3>
        </div>

        {loading ? (
          <p className="text-xs text-white/45 py-4">Caricamento gestori…</p>
        ) : admins.length === 0 ? (
          <p className="text-xs text-white/45 py-4">Nessun gestore trovato.</p>
        ) : (
          <div className="space-y-3">
            {admins.map((a) => {
              const isSuperRow = a.role === 'super';
              const isEditing = editingUid === a.uid;
              const isRemoving = confirmRemoveUid === a.uid;
              const addedByLabel = a.addedBy ? adminNameByUid.get(a.addedBy) || a.addedBy : '—';

              return (
                <div
                  key={a.uid}
                  className="rounded-lg border border-white/10 bg-black/30 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {a.name || a.email || a.uid}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-space uppercase ${
                            isSuperRow
                              ? 'bg-[#ff2e55]/15 text-[#ff8aa0] border-[#ff2e55]/30'
                              : 'bg-white/10 text-white/80 border-white/15'
                          }`}
                        >
                          {isSuperRow && <Shield size={10} />}
                          {isSuperRow ? 'Super' : 'Editor'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-space uppercase ${
                            a.active
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {a.active ? 'Attivo' : 'Sospeso'}
                        </span>
                      </div>

                      <p className="text-xs text-white/65">{a.email || a.uid}</p>

                      {!isEditing && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {isSuperRow ? (
                            <span className="text-[11px] text-white/60">
                              Tutti i permessi (Homepage, Sponsorizzazioni, Messaggi, Statistiche, Accessi, Registro)
                            </span>
                          ) : a.permissions.length > 0 ? (
                            a.permissions.map((p) => (
                              <span
                                key={p}
                                className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/80"
                              >
                                {ADMIN_PERMISSION_LABELS[p]}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-amber-300/80">Nessun permesso assegnato</span>
                          )}
                        </div>
                      )}

                      <p className="text-[11px] text-white/40 pt-0.5">
                        Aggiunto il {formatRomeDateTime(a.addedAt)}
                        {a.addedBy ? ` · da ${addedByLabel}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isSuperRow ? (
                        <span className="text-[11px] text-white/40 italic px-2 py-1 rounded bg-white/[0.03] border border-white/10">
                          Gestibile solo dalla Console Firebase
                        </span>
                      ) : (
                        <>
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEdit(a)}
                              disabled={busyKey !== null}
                              className="flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/80 hover:text-white hover:border-white/40 disabled:opacity-40 cursor-pointer"
                            >
                              <Edit3 size={13} /> Modifica
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(a)}
                            disabled={busyKey !== null}
                            className="flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/80 hover:text-white hover:border-white/40 disabled:opacity-40 cursor-pointer"
                          >
                            {a.active ? <PauseCircle size={13} /> : <PlayCircle size={13} />}
                            {a.active ? 'Sospendi' : 'Riattiva'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveUid(a.uid)}
                            disabled={busyKey !== null}
                            className="flex items-center gap-1 rounded-md border border-red-500/25 px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 size={13} /> Rimuovi
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Modifica inline permessi e nome */}
                  {isEditing && !isSuperRow && (
                    <div className="rounded-md border border-white/15 bg-white/[0.03] p-3.5 space-y-3">
                      <div>
                        <label className="block text-xs text-white/60 mb-1">Nome visualizzato</label>
                        <input
                          className={inputCls}
                          value={editName}
                          maxLength={80}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Nome del gestore"
                        />
                      </div>

                      <div>
                        <p className="text-xs text-white/60 mb-1.5">Permessi sezioni</p>
                        <div className="mb-2">
                          <button
                            type="button"
                            onClick={() => setEditPerms((prev) => toggleAllPerms(prev))}
                            className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition cursor-pointer ${
                              hasAllPerms(editPerms)
                                ? 'border-white bg-white/15 text-white font-semibold'
                                : 'border-white/15 bg-white/[0.02] text-white/75 hover:border-white/35'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                                hasAllPerms(editPerms) ? 'bg-white border-white text-black' : 'border-white/30'
                              }`}
                            >
                              {hasAllPerms(editPerms) && <Check size={10} strokeWidth={3} />}
                            </span>
                            Tutti i permessi
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {ADMIN_PERMISSIONS.map((perm) => {
                            const checked = editPerms.includes(perm);
                            return (
                              <button
                                key={perm}
                                type="button"
                                onClick={() => setEditPerms((prev) => togglePerm(prev, perm))}
                                className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition cursor-pointer ${
                                  checked
                                    ? 'border-white bg-white/15 text-white font-semibold'
                                    : 'border-white/15 bg-white/[0.02] text-white/60 hover:border-white/35'
                                }`}
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                                    checked ? 'bg-white border-white text-black' : 'border-white/30'
                                  }`}
                                >
                                  {checked && <Check size={10} strokeWidth={3} />}
                                </span>
                                {ADMIN_PERMISSION_LABELS[perm]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingUid(null)}
                          className="flex items-center gap-1 rounded-md border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:text-white cursor-pointer"
                        >
                          <X size={13} /> Annulla
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(a)}
                          disabled={busyKey === `edit:${a.uid}`}
                          className="flex items-center gap-1 rounded-md bg-white text-black font-bold px-3.5 py-1.5 text-xs disabled:opacity-40 cursor-pointer"
                        >
                          <Check size={13} /> {busyKey === `edit:${a.uid}` ? 'Salvo…' : 'Salva modifiche'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Conferma inline rimozione */}
                  {isRemoving && !isSuperRow && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs">
                      <span className="text-red-200">
                        Rimuovere definitivamente <strong>{a.email}</strong> dai gestori?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveUid(null)}
                          className="px-2.5 py-1 rounded bg-white/10 text-white cursor-pointer"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditor(a)}
                          disabled={busyKey === `remove:${a.uid}`}
                          className="px-2.5 py-1 rounded bg-red-500 text-white font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          {busyKey === `remove:${a.uid}` ? 'Rimuovo…' : 'Conferma rimozione'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Form Invita gestore */}
      <section className="rounded-lg border border-white/10 bg-white/[0.02] p-4 space-y-4">
        <h3 className="text-xs uppercase tracking-widest text-white/60 font-semibold flex items-center gap-2">
          <MailPlus size={14} /> Invita gestore
        </h3>

        <form onSubmit={handleInviteSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-white/60 mb-1">Email Google *</label>
              <input
                type="email"
                required
                className={inputCls}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="nome.cognome@gmail.com"
              />
            </div>
            <div>
              <label className="block text-xs text-white/60 mb-1">Nome (facoltativo)</label>
              <input
                className={inputCls}
                value={inviteName}
                maxLength={80}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Es. Marco Rossi"
              />
            </div>
          </div>

          <div>
            <p className="text-xs text-white/60 mb-1.5">Permessi assegnati</p>
            <div className="mb-2">
              <button
                type="button"
                onClick={() => setInvitePerms((prev) => toggleAllPerms(prev))}
                className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition cursor-pointer ${
                  hasAllPerms(invitePerms)
                    ? 'border-white bg-white/15 text-white font-semibold'
                    : 'border-white/15 bg-white/[0.02] text-white/75 hover:border-white/35'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                    hasAllPerms(invitePerms) ? 'bg-white border-white text-black' : 'border-white/30'
                  }`}
                >
                  {hasAllPerms(invitePerms) && <Check size={10} strokeWidth={3} />}
                </span>
                Tutti i permessi
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ADMIN_PERMISSIONS.map((perm) => {
                const checked = invitePerms.includes(perm);
                return (
                  <button
                    key={perm}
                    type="button"
                    onClick={() => setInvitePerms((prev) => togglePerm(prev, perm))}
                    className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition cursor-pointer ${
                      checked
                        ? 'border-white bg-white/15 text-white font-semibold'
                        : 'border-white/15 bg-white/[0.02] text-white/60 hover:border-white/35'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                        checked ? 'bg-white border-white text-black' : 'border-white/30'
                      }`}
                    >
                      {checked && <Check size={10} strokeWidth={3} />}
                    </span>
                    {ADMIN_PERMISSION_LABELS[perm]}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-white/40 mt-2">
              L’invitato dovrà accedere su <code className="font-mono text-white/65">/admin</code> con questo account
              Google: il profilo gestore si attiverà automaticamente al primo login.
            </p>
          </div>

          <button
            type="submit"
            disabled={busyKey === 'invite' || !inviteEmail.trim()}
            className="flex items-center gap-2 rounded-md bg-white text-black text-xs font-bold px-4 py-2.5 disabled:opacity-40 cursor-pointer hover:bg-white/90"
          >
            <MailPlus size={14} />
            {busyKey === 'invite' ? 'Invio invito…' : 'Salva invito'}
          </button>
        </form>
      </section>

      {/* Inviti in attesa */}
      <section className="rounded-lg border border-white/10 bg-white/[0.02] p-4 space-y-3">
        <h3 className="text-xs uppercase tracking-widest text-white/60 font-semibold">
          Inviti in attesa ({invites.length})
        </h3>

        {loading ? (
          <p className="text-xs text-white/45 py-2">Caricamento inviti…</p>
        ) : invites.length === 0 ? (
          <p className="text-xs text-white/45 py-2">Nessun invito in attesa di attivazione.</p>
        ) : (
          <div className="space-y-2.5">
            {invites.map((inv) => {
              const isCanceling = confirmCancelInvite === inv.email;
              const invitedByLabel = inv.invitedBy ? adminNameByUid.get(inv.invitedBy) || inv.invitedBy : '—';
              return (
                <div
                  key={inv.email}
                  className="rounded-lg border border-white/10 bg-black/30 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-white">
                        {inv.email}
                        {inv.name ? <span className="text-white/55 font-normal"> · {inv.name}</span> : null}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {inv.permissions.length > 0 ? (
                          inv.permissions.map((p) => (
                            <span
                              key={p}
                              className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/75"
                            >
                              {ADMIN_PERMISSION_LABELS[p]}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-amber-300/80">Nessun permesso</span>
                        )}
                      </div>
                      <p className="text-[11px] text-white/40">
                        Invitato il {formatRomeDateTime(inv.invitedAt)} · da {invitedByLabel}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setConfirmCancelInvite(inv.email)}
                      disabled={busyKey !== null}
                      className="flex items-center gap-1 rounded-md border border-red-500/25 px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <X size={13} /> Annulla invito
                    </button>
                  </div>

                  {isCanceling && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs">
                      <span className="text-red-200">
                        Annullare l’invito per <strong>{inv.email}</strong>?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelInvite(null)}
                          className="px-2.5 py-1 rounded bg-white/10 text-white cursor-pointer"
                        >
                          Indietro
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelInvite(inv.email)}
                          disabled={busyKey === `cancel:${inv.email}`}
                          className="px-2.5 py-1 rounded bg-red-500 text-white font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          {busyKey === `cancel:${inv.email}` ? 'Annullo…' : 'Conferma annulla'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
