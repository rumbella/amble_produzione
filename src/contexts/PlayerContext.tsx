import React, { createContext, useContext, useState, useRef, useEffect, ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { arrayRemove, arrayUnion, doc, getDoc, increment, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import type { NowPlaying } from '../components/MiniPlayer';
import { useMediaSession } from '../hooks/useMediaSession';
import { showToast } from '../components/AppToast';
import { celebrateLikeMilestone } from '../lib/likeMilestones';

export const RETURN_TO_STORAGE_KEY = 'ra_return_to';

export interface PlayerContextType {
  isPlaying: boolean;
  isLoading: boolean;
  currentTrackUrl: string | null;
  nowPlaying: NowPlaying | null;
  setNowPlaying: React.Dispatch<React.SetStateAction<NowPlaying | null>>;
  togglePlay: (trackUrl?: string, meta?: NowPlaying) => void;
  playTrack: (trackUrl: string, meta?: NowPlaying) => void;
  pauseTrack: () => void;
  stop: () => void;
  userLikes: string[];
  toggleLike: (itemId: string, originRect?: DOMRect | null) => Promise<void>;
  streamUrl: string;
}

const STREAM_URL = "https://mqugxowc-lbmedia.radioca.st/stream";

const LIVE_META: NowPlaying = {
  title: 'Radio Amblè Live',
  subtitle: 'In diretta dall’Amblè',
  image: 'https://radioamble-cdn.b-cdn.net/logo_radioamble.png',
  href: '/',
};

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTrackUrl, setCurrentTrackUrl] = useState<string | null>(null);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [userLikes, setUserLikes] = useState<string[]>([]);
  const confirmedLikesRef = useRef<Set<string>>(new Set());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playAttemptRef = useRef(0);

  useEffect(() => {
    if (!isLoading) return;
    const timeoutId = window.setTimeout(() => {
      setIsLoading(false);
      setIsPlaying(false);
    }, 20000);
    return () => window.clearTimeout(timeoutId);
  }, [isLoading]);

  // Fetch user likes from Firestore when user changes
  useEffect(() => {
    async function fetchUserLikes() {
      if (user) {
        const userRef = doc(db, 'users', user.uid);
        try {
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const data = snap.data();
            const likes: string[] = Array.isArray(data.likes) ? data.likes : [];
            confirmedLikesRef.current = new Set(likes);
            setUserLikes(likes);
          } else {
            confirmedLikesRef.current = new Set();
            setUserLikes([]);
          }
        } catch (err) {
          console.error("Failed to load user likes", err);
          confirmedLikesRef.current = new Set();
          setUserLikes([]);
        }
      } else {
        confirmedLikesRef.current = new Set();
        setUserLikes([]);
      }
    }
    fetchUserLikes();
  }, [user]);

  const playTrack = (trackUrl: string, meta?: NowPlaying) => {
    if (!audioRef.current) return;
    if (isLoading && currentTrackUrl === trackUrl) return;
    if (meta) setNowPlaying(meta);
    else if (trackUrl === STREAM_URL) setNowPlaying(LIVE_META);
    const attemptId = ++playAttemptRef.current;
    if (currentTrackUrl !== trackUrl || trackUrl === STREAM_URL) {
      if (trackUrl === STREAM_URL) {
        audioRef.current.src = `${trackUrl}?cb=${Date.now()}`;
        audioRef.current.load();
      } else {
        audioRef.current.src = trackUrl;
      }
      setCurrentTrackUrl(trackUrl);
    }
    setIsLoading(true);
    const playPromise = audioRef.current.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        if (attemptId === playAttemptRef.current) {
          setIsPlaying(true);
        }
      }).catch(err => {
        if (attemptId === playAttemptRef.current) {
          setIsLoading(false);
        }
        if (err.name !== 'AbortError' && err.name !== 'NotSupportedError') {
          setIsPlaying(false);
        }
      });
    } else {
      setIsPlaying(true);
    }
  };

  const pauseTrack = () => {
    if (!audioRef.current) return;
    audioRef.current.pause();
    setIsPlaying(false);
    setIsLoading(false);
  };

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTrackUrl(null);
    setNowPlaying(null);
  };

  const togglePlay = (trackUrl: string = STREAM_URL, meta?: NowPlaying) => {
    if (!audioRef.current) return;

    if (isPlaying && currentTrackUrl === trackUrl) {
      pauseTrack();
    } else {
      if (isLoading && currentTrackUrl === trackUrl) return;
      playTrack(trackUrl, meta);
    }
  };

  useMediaSession({
    meta: nowPlaying,
    playing: isPlaying,
    isLive: currentTrackUrl === STREAM_URL,
    onPlay: () => {
      if (currentTrackUrl) playTrack(currentTrackUrl, nowPlaying ?? undefined);
      else togglePlay();
    },
    onPause: pauseTrack,
    onStop: stop,
  });

  const toggleLike = async (itemId: string, originRect?: DOMRect | null) => {
    if (!user) {
      const currentPath = window.location.pathname;
      if (currentPath !== '/profile' && !currentPath.startsWith('/admin')) {
        try {
          sessionStorage.setItem(RETURN_TO_STORAGE_KEY, `${currentPath}${window.location.search}`);
        } catch {
          // ignore storage errors
        }
      }
      showToast('Accedi per salvare i preferiti');
      navigate('/profile');
      return;
    }

    const exists = userLikes.includes(itemId);
    setUserLikes((curr) =>
      exists
        ? curr.filter((id) => id !== itemId)
        : curr.includes(itemId)
        ? curr
        : [...curr, itemId]
    );

    const userRef = doc(db, 'users', user.uid);
    const statRef = doc(db, 'stats', itemId);
    const canWriteStat = itemId.length > 0 && itemId.length <= 128;

    const createUserDocFallback = async () => {
      await setDoc(
        userRef,
        {
          email: user.email || 'anonimo@radioamble.it',
          displayName: user.displayName || 'Ascoltatore Amblè',
          photoURL: user.photoURL || '',
          createdAt: new Date(),
          likes: exists ? [] : [itemId],
        },
        { merge: true }
      );
    };

    const saveUserOnly = async () => {
      await updateDoc(userRef, {
        likes: exists ? arrayRemove(itemId) : arrayUnion(itemId),
      });
    };

    const onLikeSaved = () => {
      if (exists) {
        confirmedLikesRef.current.delete(itemId);
      } else {
        confirmedLikesRef.current.add(itemId);
        void celebrateLikeMilestone(user.uid, confirmedLikesRef.current.size, originRect);
      }
    };

    try {
      let includeStat = canWriteStat;
      if (exists && canWriteStat) {
        try {
          const statSnap = await getDoc(statRef);
          includeStat = statSnap.exists() && Number(statSnap.data()?.likes ?? 0) >= 1;
        } catch {
          includeStat = false;
        }
      }

      if (includeStat) {
        const batch = writeBatch(db);
        batch.update(userRef, {
          likes: exists ? arrayRemove(itemId) : arrayUnion(itemId),
        });
        batch.set(
          statRef,
          { likes: increment(exists ? -1 : 1) },
          { merge: true }
        );
        await batch.commit();
      } else {
        await saveUserOnly();
      }
      onLikeSaved();
    } catch (err: any) {
      if (err?.code === 'not-found') {
        try {
          await createUserDocFallback();
          onLikeSaved();
          return;
        } catch (createErr) {
          console.error('Failed to create user doc while saving like', createErr);
        }
      } else {
        console.error('Failed to update like batch, retrying user doc only:', err);
        try {
          await saveUserOnly();
          onLikeSaved();
          return;
        } catch (retryErr: any) {
          if (retryErr?.code === 'not-found') {
            try {
              await createUserDocFallback();
              onLikeSaved();
              return;
            } catch (createErr) {
              console.error('Failed to create user doc on retry', createErr);
            }
          } else {
            console.error('Failed to update user likes on retry', retryErr);
          }
        }
      }
      setUserLikes((curr) =>
        exists
          ? curr.includes(itemId)
            ? curr
            : [...curr, itemId]
          : curr.filter((id) => id !== itemId)
      );
      showToast('Non sono riuscito a salvare il preferito', 'error');
    }
  };

  return (
    <PlayerContext.Provider
      value={{
        isPlaying,
        isLoading,
        currentTrackUrl,
        nowPlaying,
        setNowPlaying,
        togglePlay,
        playTrack,
        pauseTrack,
        stop,
        userLikes,
        toggleLike,
        streamUrl: STREAM_URL,
      }}
    >
      {children}
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => { setIsLoading(false); setIsPlaying(true); }}
        onWaiting={() => setIsLoading(true)}
        onPause={() => setIsLoading(false)}
        onEnded={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
        onError={() => {
          if (!audioRef.current?.src || audioRef.current?.src === window.location.href) return;
          setIsPlaying(false);
          setIsLoading(false);
        }}
      />
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
}
