import React, { useState, useEffect, useMemo, FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import {
  User as UserIcon,
  Mail,
  Lock,
  Smile,
  LogOut,
  Heart,
  Music,
  Mic,
  Disc3,
  ArrowRight,
  Sparkles,
  Pencil,
  CheckCircle2,
  AlertCircle,
  Trash2,
  X,
  Calendar,
  ShieldCheck,
} from 'lucide-react';
import { DJSET_ITEMS, getDjSetSongs } from '../data/djsets';
import { MUSIC_PLAYLISTS, PODCAST_ITEMS, getPlaylistSongs, getPodcastSongs } from '../data/podcasts';
import { MUSIK_TALK_EPISODES } from '../data/shows';
import { usePlayer, RETURN_TO_STORAGE_KEY } from '../contexts/PlayerContext';
import { InstallButton } from './InstallApp';
import { showToast } from './AppToast';
import { livePath, playlistTrackPath, podcastEpisodePath, setTrackPath } from '../lib/shareLinks';

// Beautiful selection of music avatars for quick signups and profile editing
const PRESET_AVATARS = [
  { name: 'Flamingo Studio', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_studio.png' },
  { name: 'Flamingo Jazz', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_jazz.png' },
  { name: 'Flamingo Reggae', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_reggae.png' },
  { name: 'Flamingo Disco', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_disco.png' },
  { name: 'Flamingo Rock', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_rovk.png' },
  { name: 'Flamingo Street', url: 'https://radioamble-cdn.b-cdn.net/avatars/flamingo_street.png' },
];

function mapFirebaseAuthError(err: any, fallback: string): string {
  const code: string = err?.code || '';
  switch (code) {
    case 'auth/unauthorized-domain':
      console.error('Firebase unauthorized domain:', err);
      return 'Accesso con Google temporaneamente non disponibile';
    case 'auth/operation-not-allowed':
      return 'Questo metodo di accesso non è al momento disponibile. Usa Google.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Credenziali non valide. Controlla email e password.';
    case 'auth/invalid-email':
      return 'Inserisci un indirizzo email valido.';
    case 'auth/email-already-in-use':
      return 'Questa email è già registrata.';
    case 'auth/weak-password':
      return 'La password deve contenere almeno 6 caratteri.';
    case 'auth/too-many-requests':
      return 'Troppi tentativi. Riprova tra qualche minuto.';
    case 'auth/network-request-failed':
      return 'Connessione assente. Controlla internet e riprova.';
    case 'auth/requires-recent-login':
      return 'Per motivi di sicurezza, conferma nuovamente il tuo accesso e riprova.';
    default:
      return fallback;
  }
}

function parseCreatedAtDate(value: unknown, fallbackIso?: string): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export function ProfilePage({ userLikes: propUserLikes, toggleLike: propToggleLike }: { userLikes?: string[]; toggleLike?: (id: string) => void }) {
  const player = usePlayer();
  const userLikes = propUserLikes ?? player.userLikes;
  const toggleLike = propToggleLike ?? player.toggleLike;
  const {
    user,
    redirectError,
    clearRedirectError,
    signIn,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    resendVerificationEmail,
    updateUserProfile,
    reauthenticateWithGoogle,
    reauthenticateWithPassword,
    deleteAccount,
    logOut,
  } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form state
  const [registerName, setRegisterName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(PRESET_AVATARS[0].url);

  // Status and errors
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Logged-in profile state
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [joinedDate, setJoinedDate] = useState<Date | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  // Account deletion state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Return to origin page after login (e.g. if user clicked Like while logged out)
  useEffect(() => {
    if (!user) return;
    try {
      const returnTo = sessionStorage.getItem(RETURN_TO_STORAGE_KEY);
      if (returnTo && returnTo.startsWith('/') && returnTo !== '/profile' && !returnTo.startsWith('/admin')) {
        sessionStorage.removeItem(RETURN_TO_STORAGE_KEY);
        navigate(returnTo, { replace: true });
      }
    } catch {
      // ignore storage errors
    }
  }, [user, navigate]);

  // Surface any error coming back from signInWithRedirect
  useEffect(() => {
    if (redirectError && !user) {
      setErrorMsg(mapFirebaseAuthError(redirectError, 'Accesso con Google non riuscito. Riprova.'));
    }
  }, [redirectError, user]);

  // Reset avatar fallback when user photo changes
  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  // Load account creation date from Firestore (fallback to Firebase Auth metadata)
  useEffect(() => {
    let active = true;
    if (!user) {
      setJoinedDate(null);
      return;
    }

    const fallbackDate = parseCreatedAtDate(null, user.metadata?.creationTime);
    setJoinedDate(fallbackDate);

    getDoc(doc(db, 'users', user.uid))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const parsed = parseCreatedAtDate(snap.data()?.createdAt, user.metadata?.creationTime);
          if (parsed) setJoinedDate(parsed);
        }
      })
      .catch(() => {
        // keep Auth metadata fallback
      });

    return () => {
      active = false;
    };
  }, [user]);

  const resetMessages = () => {
    setErrorMsg('');
    setSuccessMsg('');
    clearRedirectError();
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) {
      setErrorMsg("Inserisci sia l'email che la password.");
      return;
    }
    resetMessages();
    setLoading(true);
    try {
      await signInWithEmail(loginEmail.trim(), loginPassword);
      setSuccessMsg('Accesso effettuato con successo!');
    } catch (err: any) {
      setErrorMsg(mapFirebaseAuthError(err, "Errore durante l'accesso. Riprova."));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    resetMessages();
    const email = loginEmail.trim();
    if (!email) {
      setErrorMsg('Inserisci la tua email nel campo sopra per reimpostare la password.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(email);
      setSuccessMsg("Ti abbiamo inviato un'email per reimpostare la password");
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential') {
        // Show the same message even if the email is not registered
        setSuccessMsg("Ti abbiamo inviato un'email per reimpostare la password");
      } else {
        setErrorMsg(mapFirebaseAuthError(err, "Non è stato possibile inviare l'email di recupero. Riprova."));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (!registerName.trim() || !registerEmail.trim() || !registerPassword) {
      setErrorMsg('Tutti i campi sono obbligatori.');
      return;
    }
    resetMessages();
    setLoading(true);
    try {
      await signUpWithEmail(registerEmail.trim(), registerPassword, registerName.trim(), selectedAvatar);
      setSuccessMsg("Registrazione completata! Ti abbiamo inviato anche un'email di conferma e verifica all'indirizzo indicato.");
    } catch (err: any) {
      setErrorMsg(mapFirebaseAuthError(err, 'Errore durante la registrazione. Riprova.'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setLoading(true);
    try {
      await signIn();
      if (auth.currentUser) {
        setSuccessMsg('Accesso completato!');
      }
    } catch (err: any) {
      setErrorMsg(mapFirebaseAuthError(err, 'Accesso con Google non riuscito. Riprova.'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logOut();
      navigate('/');
      showToast('Sei uscito');
    } catch (err) {
      console.error('Logout error:', err);
      showToast('Errore durante la disconnessione', 'error');
    }
  };

  const openEditProfile = () => {
    if (!user) return;
    setEditName(user.displayName || '');
    setEditAvatar(user.photoURL || PRESET_AVATARS[0].url);
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) {
      showToast('Inserisci un nome valido', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile(trimmed, editAvatar);
      setIsEditingProfile(false);
      showToast('Profilo aggiornato', 'success');
    } catch (err) {
      console.error('Failed to update profile:', err);
      showToast('Non sono riuscito ad aggiornare il profilo', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerification(true);
    try {
      await resendVerificationEmail();
      showToast('Email di verifica inviata', 'success');
    } catch (err: any) {
      console.error('Failed to resend verification email:', err);
      showToast(mapFirebaseAuthError(err, "Impossibile inviare l'email di verifica ora"), 'error');
    } finally {
      setResendingVerification(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleteError('');
    setDeletingAccount(true);
    try {
      await deleteAccount();
      navigate('/');
      showToast('Account eliminato');
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setNeedsReauth(true);
        setDeleteError("Per motivi di sicurezza, conferma nuovamente l'accesso e riprova.");
      } else {
        setDeleteError(mapFirebaseAuthError(err, "Non sono riuscito a eliminare l'account. Riprova."));
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleReauthAndDelete = async (method: 'google' | 'password') => {
    setDeleteError('');
    if (method === 'password' && !reauthPassword) {
      setDeleteError('Inserisci la tua password attuale per confermare.');
      return;
    }
    setDeletingAccount(true);
    try {
      if (method === 'google') {
        await reauthenticateWithGoogle();
      } else {
        await reauthenticateWithPassword(reauthPassword);
      }
      await deleteAccount();
      navigate('/');
      showToast('Account eliminato');
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        setDeletingAccount(false);
        return;
      }
      setDeleteError(mapFirebaseAuthError(err, 'Conferma non riuscita. Riprova.'));
    } finally {
      setDeletingAccount(false);
    }
  };

  // Maps a liked itemId (e.g. 'playlist_song:1:3') back to an elegant card object
  const getLikedItemDetails = (itemId: string) => {
    if (itemId === 'radio-amble-live') {
      return {
        title: 'Radio Amblè - Diretta Live',
        under: 'Streaming radio in diretta 24/7',
        icon: <Sparkles size={16} className="text-[#ff4646]" />,
        path: livePath(),
        typeLabel: 'DIRETTA',
      };
    }

    const parts = itemId.split(':');
    const type = parts[0];

    if (type === 'musiktalk_ep' && parts.length >= 2) {
      const epId = Number(parts[1]);
      const ep = MUSIK_TALK_EPISODES.find((e) => e.id === epId);
      if (!ep) return null;
      return {
        title: ep.title,
        under: `Musik & Talk • ${ep.author}`,
        icon: <Mic size={16} className="text-emerald-400" />,
        path: podcastEpisodePath('musik-talk', ep.slug),
        typeLabel: 'PODCAST',
      };
    }

    if (parts.length < 3) return null;
    const parentId = Number(parts[1]);
    const songIndex = Number(parts[2]);

    if (type === 'playlist_song') {
      const playlist = MUSIC_PLAYLISTS.find((p) => p.id === parentId);
      const songs = playlist ? getPlaylistSongs(parentId) : [];
      const song = songs[songIndex];
      if (!playlist || !song) return null;
      return {
        title: song.title,
        under: `${playlist.title} • ${playlist.author}`,
        icon: <Music size={16} className="text-yellow-400" />,
        path: playlistTrackPath(playlist.slug, song.slug),
        typeLabel: 'PLAYLIST',
      };
    }

    if (type === 'podcast_episode') {
      const podcast = PODCAST_ITEMS.find((p) => p.id === parentId);
      const songs = podcast ? getPodcastSongs(parentId) : [];
      const song = songs[songIndex];
      if (!podcast || !song) return null;
      return {
        title: song.title,
        under: `${podcast.title} • ${podcast.author}`,
        icon: <Mic size={16} className="text-emerald-400" />,
        path: podcastEpisodePath(podcast.slug, song.slug),
        typeLabel: 'PODCAST',
      };
    }

    if (type === 'djset_track') {
      const djset = DJSET_ITEMS.find((p) => p.id === parentId);
      const songs = getDjSetSongs(parentId);
      const song = songs[songIndex];
      if (!djset || !song) return null;
      return {
        title: song.title,
        under: `${djset.title} • ${djset.author}`,
        icon: <Disc3 size={16} className="text-pink-400" />,
        path: setTrackPath(djset.slug, song.slug),
        typeLabel: 'DJ SET',
      };
    }

    return null;
  };

  const likedItems = useMemo(() => {
    return userLikes
      .map((itemId) => ({ itemId, details: getLikedItemDetails(itemId) }))
      .filter((entry): entry is { itemId: string; details: NonNullable<ReturnType<typeof getLikedItemDetails>> } => entry.details !== null);
  }, [userLikes]);

  const providerIds = user?.providerData.map((p) => p.providerId) ?? [];
  const hasGoogleProvider = providerIds.includes('google.com');
  const hasPasswordProvider = providerIds.includes('password');
  const googleProviderPhoto = user?.providerData.find((p) => p.providerId === 'google.com')?.photoURL || '';
  const providerLabel = [
    hasGoogleProvider ? 'Google' : null,
    hasPasswordProvider ? 'Email' : null,
  ]
    .filter(Boolean)
    .join(', ') || (user?.isAnonymous ? 'Ospite' : 'Account');

  const formattedJoinDate = joinedDate
    ? joinedDate.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  return (
    <div className="absolute inset-0 overflow-y-auto z-10 w-full h-full min-h-full bg-[#0a0a0a] flex flex-col p-4 sm:p-10 page-top-spacing md:pl-[104px]">
      <div className="w-full max-w-[640px] mx-auto pb-24 md:pb-10 flex flex-col gap-6">
        {/* LOGGED IN VIEW */}
        {user ? (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col gap-6"
          >
            {/* Header profile details */}
            <div className="glass-panel p-6 flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                <div className="relative shrink-0">
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Ascoltatore'}
                      className="w-20 h-20 rounded-full object-cover border-2 border-white/20 shadow-md"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-white/10 flex items-center justify-center border-2 border-white/20">
                      <UserIcon size={36} className="text-white/60" />
                    </div>
                  )}
                  <div className="absolute bottom-0 right-0 w-5 h-5 bg-emerald-500 rounded-full border-2 border-[#0a0a0a]" title="Attivo" />
                </div>

                <div className="flex-1 min-w-0 flex flex-col">
                  <h2 className="font-space font-medium text-2xl text-white tracking-wider truncate">
                    {user.displayName || 'Ascoltatore Amblè'}
                  </h2>
                  <p className="font-sans text-sm text-white/50 lowercase truncate">
                    {user.email || 'account.anonimo@radioamble.it'}
                  </p>

                  {/* Account metadata */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 justify-center sm:justify-start text-xs text-white/60 font-sans">
                    {formattedJoinDate && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={13} className="text-white/40" />
                        Iscritto dal {formattedJoinDate}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-white/40" />
                      Accesso con: <strong className="text-white/85 font-medium">{providerLabel}</strong>
                    </span>
                  </div>

                  {/* Email verification status for email/password accounts */}
                  {hasPasswordProvider && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                      {user.emailVerified ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-sans">
                          <CheckCircle2 size={14} />
                          Email verificata
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 font-sans">
                            <AlertCircle size={14} />
                            Email non verificata
                          </span>
                          <button
                            type="button"
                            onClick={handleResendVerification}
                            disabled={resendingVerification}
                            className="text-xs font-sans underline text-white/80 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {resendingVerification ? 'Invio in corso...' : 'Reinvia email di verifica'}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2.5 justify-center sm:justify-end pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={isEditingProfile ? () => setIsEditingProfile(false) : openEditProfile}
                  className="px-4 py-2 bg-white/10 hover:bg-white/15 border border-white/10 rounded-lg text-white transition-all flex items-center gap-2 text-xs font-space tracking-widest uppercase cursor-pointer"
                >
                  {isEditingProfile ? <X size={14} /> : <Pencil size={14} />}
                  {isEditingProfile ? 'CHIUDI' : 'MODIFICA PROFILO'}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 py-2 bg-white/10 hover:bg-white/15 border border-white/10 rounded-lg text-white hover:text-[#ff4646] transition-all flex items-center gap-2 text-xs font-space tracking-widest uppercase cursor-pointer"
                >
                  <LogOut size={14} />
                  ESCI
                </button>
              </div>

              {/* Inline Edit Profile Form */}
              {isEditingProfile && (
                <form
                  onSubmit={handleSaveProfile}
                  className="pt-4 border-t border-white/10 flex flex-col gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <label className="font-space text-[9px] text-white/50 tracking-wider uppercase pl-1">
                      Nome visualizzato
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      maxLength={60}
                      placeholder="Il tuo nome"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                      disabled={savingProfile}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 pl-1">
                      <label className="font-space text-[9px] text-white/50 tracking-wider uppercase">
                        Avatar
                      </label>
                      {hasGoogleProvider && googleProviderPhoto && (
                        <button
                          type="button"
                          onClick={() => setEditAvatar(googleProviderPhoto)}
                          className={`text-[11px] font-sans px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                            editAvatar === googleProviderPhoto
                              ? 'bg-white text-black border-white font-medium'
                              : 'bg-white/5 text-white/80 border-white/15 hover:bg-white/10'
                          }`}
                        >
                          Usa foto Google
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-6 gap-2 bg-white/5 p-2 rounded-lg border border-white/5">
                      {PRESET_AVATARS.map((av) => (
                        <button
                          key={av.name}
                          type="button"
                          onClick={() => setEditAvatar(av.url)}
                          className={`relative rounded-md overflow-hidden aspect-square border transition-all cursor-pointer ${
                            editAvatar === av.url
                              ? 'border-white scale-105 shadow-md'
                              : 'border-transparent hover:border-white/30'
                          }`}
                          title={av.name}
                        >
                          <img src={av.url} alt={av.name} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      disabled={savingProfile}
                      className="px-4 py-2 rounded-lg text-xs font-space tracking-widest uppercase text-white/60 hover:text-white transition-colors cursor-pointer"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-5 py-2 bg-white text-black hover:bg-white/90 rounded-lg text-xs font-space tracking-widest uppercase font-semibold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {savingProfile ? 'SALVATAGGIO...' : 'SALVA'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* User Likes container */}
            <div className="flex flex-col gap-3">
              <h3 className="font-space text-xs tracking-[0.2em] text-white/50 uppercase pl-1 mt-2">
                I TUOI BRANI PREFERITI ({likedItems.length})
              </h3>

              {likedItems.length === 0 ? (
                <div className="glass-panel p-8 flex flex-col items-center justify-center text-center py-12">
                  <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-4">
                    <Heart size={20} strokeWidth={1} className="text-white/40" />
                  </div>
                  <p className="font-sans text-white/60 text-sm max-w-sm">
                    Nessun brano salvato nei preferiti. Sfiora l&apos;icona del cuore mentre ascolti musica per ritrovarlo qui!
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {likedItems.map(({ itemId, details }) => (
                    <div
                      key={itemId}
                      className="glass-panel hover:bg-white/5 p-4 flex items-center gap-4 transition-all group"
                    >
                      {/* Audio Type Icon */}
                      <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                        {details.icon}
                      </div>

                      {/* Title and details */}
                      <div
                        onClick={() => navigate(details.path)}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <h4 className="font-sans font-medium text-sm text-white truncate group-hover:text-[#ff462b] transition-colors">
                          {details.title}
                        </h4>
                        <p className="font-sans text-xs text-white/50 truncate">
                          {details.under}
                        </p>
                      </div>

                      {/* Type & Unlike */}
                      <div className="flex items-center gap-3">
                        <span className="text-[8px] font-space tracking-wider text-white/40 bg-white/5 border border-white/5 px-2 py-0.5 rounded-full uppercase">
                          {details.typeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleLike(itemId)}
                          className="p-1.5 hover:scale-115 transition-transform text-[#ff4646] hover:text-white/40 cursor-pointer"
                          title="Rimuovi dai preferiti"
                        >
                          <Heart size={16} strokeWidth={2.5} className="fill-[#ff4646]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Danger Zone: Delete Account */}
            <div className="mt-4 pt-6 border-t border-white/10 flex flex-col gap-3">
              {!showDeleteConfirm ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm(true);
                    setNeedsReauth(false);
                    setDeleteError('');
                    setReauthPassword('');
                  }}
                  className="self-start inline-flex items-center gap-2 text-xs font-space tracking-widest uppercase text-red-400/80 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Trash2 size={14} />
                  Elimina account
                </button>
              ) : (
                <div className="p-5 rounded-xl bg-red-950/30 border border-red-500/30 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-space text-xs tracking-widest uppercase text-red-400 font-semibold">
                        Elimina account definitivamente
                      </h4>
                      <p className="font-sans text-xs text-white/70 mt-1">
                        Questa azione cancella il tuo profilo e tutti i preferiti salvati e non può essere annullata.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteConfirm(false);
                        setNeedsReauth(false);
                        setDeleteError('');
                      }}
                      className="text-white/40 hover:text-white transition-colors cursor-pointer"
                      aria-label="Chiudi conferma"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {deleteError && (
                    <p className="text-xs text-red-300 font-sans bg-red-950/50 border border-red-500/20 rounded-lg px-3 py-2">
                      {deleteError}
                    </p>
                  )}

                  {needsReauth ? (
                    <div className="flex flex-col gap-3 pt-1">
                      {hasPasswordProvider && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="password"
                            placeholder="Inserisci la tua password attuale"
                            value={reauthPassword}
                            onChange={(e) => setReauthPassword(e.target.value)}
                            disabled={deletingAccount}
                            className="flex-1 bg-black/40 border border-white/15 rounded-lg px-3 py-2 text-sm text-white placeholder-white/35 focus:outline-none focus:border-red-400/50"
                          />
                          <button
                            type="button"
                            onClick={() => handleReauthAndDelete('password')}
                            disabled={deletingAccount}
                            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-space tracking-widest uppercase font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {deletingAccount ? 'ELIMINAZIONE...' : 'CONFERMA ED ELIMINA'}
                          </button>
                        </div>
                      )}
                      {hasGoogleProvider && (
                        <button
                          type="button"
                          onClick={() => handleReauthAndDelete('google')}
                          disabled={deletingAccount}
                          className="w-full sm:w-auto self-start px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-space tracking-widest uppercase font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {deletingAccount ? 'ELIMINAZIONE...' : "RIFAI L'ACCESSO CON GOOGLE ED ELIMINA"}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleConfirmDeleteAccount}
                        disabled={deletingAccount}
                        className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-space tracking-widest uppercase font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {deletingAccount ? 'ELIMINAZIONE...' : 'SÌ, ELIMINA ACCOUNT'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDeleteConfirm(false);
                          setDeleteError('');
                        }}
                        disabled={deletingAccount}
                        className="px-4 py-2 bg-white/10 hover:bg-white/15 text-white rounded-lg text-xs font-space tracking-widest uppercase transition-colors cursor-pointer"
                      >
                        ANNULLA
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        ) : (
          /* NOT LOGGED IN / REGISTER WIZARD */
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="glass-panel p-6 sm:p-8 flex flex-col"
          >
            <div className="text-center mb-8">
              <h2 className="font-space font-bold text-2xl sm:text-3xl tracking-[0.1em] text-white uppercase">
                Profilo Radio Amblè
              </h2>
              <p className="font-sans text-xs sm:text-sm text-white/60 mt-2 max-w-md mx-auto">
                Accedi per salvare i brani, ascoltare i dj set e ricreare la tua atmosfera preferita.
              </p>
            </div>

            {/* Error and Success notices */}
            {errorMsg && (
              <div className="mb-5 p-3 rounded-lg bg-red-950/40 border border-red-500/20 text-red-300 text-xs text-center font-sans">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="mb-5 p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/20 text-emerald-300 text-xs text-center font-sans">
                {successMsg}
              </div>
            )}

            {/* Google Authentication (Primary Highlight) */}
            <div className="flex flex-col gap-4 mb-6">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-3 px-3 sm:px-4 bg-white hover:bg-white/95 text-[#1a1a1a] font-space tracking-wider text-[11px] sm:text-xs uppercase font-semibold rounded-lg transition-all hover:scale-[1.01] active:scale-100 flex items-center justify-center gap-2 sm:gap-3 shadow-xl whitespace-nowrap cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
                </svg>
                {loading ? 'CONNETTENDO...' : 'ACCEDI / REGISTRATI CON GOOGLE'}
              </button>

              <div className="relative flex items-center justify-center py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/10"></div>
                </div>
                <span className="relative px-3 bg-[#0a0a0a] text-[9px] tracking-widest font-space text-white/40 uppercase">
                  oppure usa i dati di accesso
                </span>
              </div>
            </div>

            {/* Tabs Selector */}
            <div className="flex border-b border-white/10 mb-6 bg-white/5 rounded-lg p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  resetMessages();
                }}
                className={`flex-1 py-2 text-xs sm:text-sm font-space tracking-wider font-light rounded transition-colors uppercase cursor-pointer ${
                  activeTab === 'login' ? 'bg-white/10 text-white font-medium' : 'text-white/60 hover:text-white'
                }`}
              >
                Accedi
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  resetMessages();
                }}
                className={`flex-1 py-2 text-xs sm:text-sm font-space tracking-wider font-light rounded transition-colors uppercase cursor-pointer ${
                  activeTab === 'register' ? 'bg-white/10 text-white font-medium' : 'text-white/60 hover:text-white'
                }`}
              >
                Registrati
              </button>
            </div>

            {/* TAB CONTENT: LOGIN */}
            {activeTab === 'login' && (
              <div className="flex flex-col gap-3">
                <form onSubmit={handleLogin} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">Email</label>
                    <div className="relative">
                      <Mail size={16} className="absolute left-3 top-3.5 text-white/40" />
                      <input
                        type="email"
                        placeholder="la-tua-email@esempio.com"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-lg pl-10 pr-4 py-3 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">Password</label>
                    <div className="relative">
                      <Lock size={16} className="absolute left-3 top-3.5 text-white/40" />
                      <input
                        type="password"
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-lg pl-10 pr-4 py-3 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                        disabled={loading}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 mt-4 bg-white/15 hover:bg-white/20 hover:text-white border border-white/10 text-white font-space tracking-widest text-xs uppercase font-medium rounded-lg transition-all hover:scale-[1.01] active:scale-100 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? 'ACCESSO IN CORSO...' : 'ACCEDI'}
                    <ArrowRight size={14} />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={loading}
                  className="self-center mt-1 text-xs font-sans text-white/50 hover:text-white underline underline-offset-4 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Password dimenticata?
                </button>
              </div>
            )}

            {/* TAB CONTENT: REGISTER */}
            {activeTab === 'register' && (
              <form onSubmit={handleRegister} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">Nome Completo / Nickname</label>
                  <div className="relative">
                    <Smile size={16} className="absolute left-3 top-3.5 text-white/40" />
                    <input
                      type="text"
                      placeholder="Il tuo nome sullo schermo"
                      value={registerName}
                      onChange={(e) => setRegisterName(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-10 pr-4 py-3 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">Email</label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3 top-3.5 text-white/40" />
                    <input
                      type="email"
                      placeholder="la-tua-email@esempio.com"
                      value={registerEmail}
                      onChange={(e) => setRegisterEmail(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-10 pr-4 py-3 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">Password</label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3 top-3.5 text-white/40" />
                    <input
                      type="password"
                      placeholder="Inserisci almeno 6 caratteri"
                      value={registerPassword}
                      onChange={(e) => setRegisterPassword(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-10 pr-4 py-3 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
                      disabled={loading}
                    />
                  </div>
                </div>

                {/* Avatar Selection Grid */}
                <div className="flex flex-col gap-2 mt-1">
                  <label className="font-space text-[9px] text-white/50 tracking-wider font-light uppercase pl-1">
                    Scegli il tuo Avatar musicale
                  </label>
                  <div className="grid grid-cols-6 gap-2 bg-white/5 p-2 rounded-lg border border-white/5">
                    {PRESET_AVATARS.map((av) => (
                      <button
                        key={av.name}
                        type="button"
                        onClick={() => setSelectedAvatar(av.url)}
                        className={`relative rounded-md overflow-hidden aspect-square border transition-all cursor-pointer ${
                          selectedAvatar === av.url ? 'border-white scale-105 shadow-md' : 'border-transparent hover:border-white/30'
                        }`}
                      >
                        <img src={av.url} alt={av.name} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 mt-4 bg-white/15 hover:bg-white/20 hover:text-white border border-white/10 text-white font-space tracking-widest text-xs uppercase font-medium rounded-lg transition-all hover:scale-[1.01] active:scale-100 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? 'CREAZIONE ACCOUNT...' : 'REGISTRATI'}
                  <ArrowRight size={14} />
                </button>
              </form>
            )}
          </motion.div>
        )}

        <InstallButton className="w-full mt-4" />
      </div>
    </div>
  );
}
