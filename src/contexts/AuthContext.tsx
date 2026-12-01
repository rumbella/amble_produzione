import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  EmailAuthProvider,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  deleteUser,
  reauthenticateWithPopup,
  reauthenticateWithCredential,
} from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

interface AuthContextType {
  user: User | null;
  profileVersion: number;
  loading: boolean;
  redirectError: unknown | null;
  clearRedirectError: () => void;
  signIn: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, name: string, photoURL?: string) => Promise<void>;
  signInDemoUser: (name: string, photoURL: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  updateUserProfile: (displayName: string, photoURL: string) => Promise<void>;
  reauthenticateWithGoogle: () => Promise<void>;
  reauthenticateWithPassword: (password: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  logOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profileVersion, setProfileVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [redirectError, setRedirectError] = useState<unknown | null>(null);

  const clearRedirectError = () => setRedirectError(null);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      console.error('Google redirect auth error:', err);
      setRedirectError(err);
    });

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      try {
        if (currentUser) {
          const userRef = doc(db, 'users', currentUser.uid);
          const userSnap = await getDoc(userRef);
          if (!userSnap.exists()) {
            try {
              await setDoc(
                userRef,
                {
                  email: currentUser.email || 'anonimo@radioamble.it',
                  displayName: currentUser.displayName || 'Ascoltatore Amblè',
                  photoURL: currentUser.photoURL || '',
                  createdAt: new Date(),
                  likes: [],
                },
                { merge: true }
              );
            } catch (e) {
              console.warn('[Auth Init] Could not create initial user doc:', e);
            }
          }
        }
      } catch (err) {
        console.error('[Auth Init] Quietly caught Firestore read error on auth change:', err);
      } finally {
        setUser(currentUser);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const signIn = async () => {
    if (isAuthenticating) return;
    setIsAuthenticating(true);
    setRedirectError(null);
    const provider = new GoogleAuthProvider();
    try {
      if (isStandalonePwa()) {
        await signInWithRedirect(auth, provider);
        return;
      }
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      const code = error?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, provider);
        return;
      }
      console.error('Google auth error:', error);
      throw error;
    } finally {
      setIsAuthenticating(false);
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (error) {
      console.error('Email login error:', error);
      throw error;
    }
  };

  const signUpWithEmail = async (email: string, pass: string, name: string, photoURL?: string) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const safePhoto = photoURL || '';
      await updateProfile(cred.user, {
        displayName: name,
        photoURL: safePhoto,
      });
      await cred.user.reload();
      setUser(auth.currentUser);
      setProfileVersion((v) => v + 1);

      const userRef = doc(db, 'users', cred.user.uid);
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        await setDoc(
          userRef,
          {
            displayName: name,
            photoURL: safePhoto,
          },
          { merge: true }
        );
      } else {
        await setDoc(
          userRef,
          {
            email,
            displayName: name,
            photoURL: safePhoto,
            createdAt: new Date(),
            likes: [],
          },
          { merge: true }
        );
      }

      try {
        await sendEmailVerification(cred.user);
      } catch (emailErr) {
        console.warn('Could not send verification email:', emailErr);
      }
    } catch (error) {
      console.error('Email signup error:', error);
      throw error;
    }
  };

  const signInDemoUser = async (name: string, photoURL: string) => {
    if (isAuthenticating) return;
    setIsAuthenticating(true);
    try {
      const cred = await signInAnonymously(auth);
      await updateProfile(cred.user, {
        displayName: name,
        photoURL,
      });
      await cred.user.reload();
      setUser(auth.currentUser);
      setProfileVersion((v) => v + 1);

      const userRef = doc(db, 'users', cred.user.uid);
      await setDoc(
        userRef,
        {
          email: 'anonimo@radioamble.it',
          displayName: name,
          photoURL,
          createdAt: new Date(),
          likes: [],
        },
        { merge: true }
      );
    } catch (error) {
      console.error('Demo registration error:', error);
      throw error;
    } finally {
      setIsAuthenticating(false);
    }
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('Nessun utente autenticato');
    await sendEmailVerification(auth.currentUser);
  };

  const updateUserProfile = async (displayName: string, photoURL: string) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Nessun utente autenticato');
    const trimmedName = displayName.trim();
    const safePhoto = photoURL.trim();

    await updateProfile(current, {
      displayName: trimmedName,
      photoURL: safePhoto,
    });
    await current.reload();
    setUser(auth.currentUser);
    setProfileVersion((v) => v + 1);

    const userRef = doc(db, 'users', current.uid);
    try {
      await updateDoc(userRef, {
        displayName: trimmedName,
        photoURL: safePhoto,
      });
    } catch (err: any) {
      if (err?.code === 'not-found') {
        await setDoc(
          userRef,
          {
            email: current.email || 'anonimo@radioamble.it',
            displayName: trimmedName,
            photoURL: safePhoto,
            createdAt: new Date(),
            likes: [],
          },
          { merge: true }
        );
      } else {
        throw err;
      }
    }
  };

  const reauthenticateWithGoogle = async () => {
    const current = auth.currentUser;
    if (!current) throw new Error('Nessun utente autenticato');
    const provider = new GoogleAuthProvider();
    await reauthenticateWithPopup(current, provider);
  };

  const reauthenticateWithPassword = async (password: string) => {
    const current = auth.currentUser;
    if (!current || !current.email) throw new Error('Nessun utente autenticato');
    const credential = EmailAuthProvider.credential(current.email, password);
    await reauthenticateWithCredential(current, credential);
  };

  const deleteAccount = async () => {
    const current = auth.currentUser;
    if (!current) throw new Error('Nessun utente autenticato');
    const userRef = doc(db, 'users', current.uid);

    let backupData: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        backupData = snap.data();
        await deleteDoc(userRef);
      }
    } catch (err) {
      console.error('Failed to delete user document:', err);
      throw err;
    }

    try {
      await deleteUser(current);
    } catch (err: any) {
      if (backupData) {
        try {
          await setDoc(userRef, backupData);
        } catch (restoreErr) {
          console.warn('Could not restore user doc after failed deleteUser:', restoreErr);
        }
      }
      throw err;
    }
  };

  const logOut = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profileVersion,
        loading,
        redirectError,
        clearRedirectError,
        signIn,
        signInWithEmail,
        signUpWithEmail,
        signInDemoUser,
        resetPassword,
        resendVerificationEmail,
        updateUserProfile,
        reauthenticateWithGoogle,
        reauthenticateWithPassword,
        deleteAccount,
        logOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
