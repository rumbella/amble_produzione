import { DJSET_ITEMS, getDjSetSongs } from '../data/djsets';
import { MUSIC_PLAYLISTS, PODCAST_ITEMS, getPlaylistSongs, getPodcastSongs } from '../data/podcasts';
import { MUSIK_TALK_EPISODES } from '../data/shows';
import {
  livePath,
  playlistPath,
  playlistTrackPath,
  podcastEpisodePath,
  podcastPath,
  setPath,
  setTrackPath,
} from './shareLinks';

export type ItemCategory = 'djset' | 'playlist' | 'podcast' | 'talk' | 'live';

export interface ItemDetails {
  title: string;
  subtitle: string;
  path: string;
  typeLabel: string;
  category: ItemCategory;
}

function norm(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * Formats a subtitle from up to two parts ("A • B"):
 * - If A and B coincide, keeps only one.
 * - If the resulting subtitle coincides with the title, returns an empty string.
 */
export function formatItemSubtitle(title: string, partA?: string, partB?: string): string {
  const a = (partA || '').trim();
  const b = (partB || '').trim();
  let combined = '';

  if (a && b) {
    combined = norm(a) === norm(b) ? a : `${a} • ${b}`;
  } else {
    combined = a || b;
  }

  if (!combined || norm(combined) === norm(title)) {
    return '';
  }

  return combined;
}

/**
 * Maps any like itemId or container statId to structured display details.
 * Supports:
 * - 'radio-amble-live'
 * - 'musiktalk'
 * - 'musiktalk_ep:<id>'
 * - 'djset:<id>'
 * - 'playlist:<id>'
 * - 'podcast:<id>'
 * - 'djset_track:<id>:<index>'
 * - 'playlist_song:<id>:<index>'
 * - 'podcast_episode:<id>:<index>'
 */
export function getLikedItemDetails(itemId: string): ItemDetails | null {
  if (itemId === 'radio-amble-live') {
    return {
      title: 'Radio Amblè - Diretta Live',
      subtitle: 'Streaming radio in diretta 24/7',
      path: livePath(),
      typeLabel: 'DIRETTA',
      category: 'live',
    };
  }

  if (itemId === 'musiktalk') {
    return {
      title: 'Musik & Talk',
      subtitle: 'Francesco Farfa, Ricky le Roy & guests',
      path: podcastPath('musik-talk'),
      typeLabel: 'TALK',
      category: 'talk',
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
      subtitle: formatItemSubtitle(ep.title, 'Musik & Talk', ep.author),
      path: podcastEpisodePath('musik-talk', ep.slug),
      typeLabel: 'TALK',
      category: 'talk',
    };
  }

  if (type === 'djset' && parts.length === 2) {
    const id = Number(parts[1]);
    const djset = DJSET_ITEMS.find((p) => p.id === id);
    if (!djset) return null;
    return {
      title: djset.title,
      subtitle: formatItemSubtitle(djset.title, djset.author),
      path: setPath(djset.slug),
      typeLabel: 'DJ SET',
      category: 'djset',
    };
  }

  if (type === 'playlist' && parts.length === 2) {
    const id = Number(parts[1]);
    const playlist = MUSIC_PLAYLISTS.find((p) => p.id === id);
    if (!playlist) return null;
    return {
      title: playlist.title,
      subtitle: formatItemSubtitle(playlist.title, playlist.author),
      path: playlistPath(playlist.slug),
      typeLabel: 'PLAYLIST',
      category: 'playlist',
    };
  }

  if (type === 'podcast' && parts.length === 2) {
    const id = Number(parts[1]);
    const podcast = PODCAST_ITEMS.find((p) => p.id === id);
    if (!podcast) return null;
    return {
      title: podcast.title,
      subtitle: formatItemSubtitle(podcast.title, podcast.author),
      path: podcastPath(podcast.slug),
      typeLabel: 'PODCAST',
      category: 'podcast',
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
      subtitle: formatItemSubtitle(song.title, playlist.title, playlist.author),
      path: playlistTrackPath(playlist.slug, song.slug),
      typeLabel: 'PLAYLIST',
      category: 'playlist',
    };
  }

  if (type === 'podcast_episode') {
    const podcast = PODCAST_ITEMS.find((p) => p.id === parentId);
    const songs = podcast ? getPodcastSongs(parentId) : [];
    const song = songs[songIndex];
    if (!podcast || !song) return null;
    return {
      title: song.title,
      subtitle: formatItemSubtitle(song.title, podcast.title, podcast.author),
      path: podcastEpisodePath(podcast.slug, song.slug),
      typeLabel: 'PODCAST',
      category: 'podcast',
    };
  }

  if (type === 'djset_track') {
    const djset = DJSET_ITEMS.find((p) => p.id === parentId);
    const songs = djset ? getDjSetSongs(parentId) : [];
    const song = songs[songIndex];
    if (!djset || !song) return null;
    return {
      title: song.title,
      subtitle: formatItemSubtitle(song.title, djset.title, djset.author),
      path: setTrackPath(djset.slug, song.slug),
      typeLabel: 'DJ SET',
      category: 'djset',
    };
  }

  return null;
}

/**
 * Resolves a public share path (e.g. '/set/rufus/vol-1') back to its canonical statId.
 */
export function getStatIdFromPath(path?: string): string | undefined {
  if (!path) return undefined;
  const clean = path.split('?')[0].split('#')[0];
  if (clean === '/' || clean === '/live') return 'radio-amble-live';

  const segments = clean.split('/').filter(Boolean);
  if (segments.length === 2 && segments[0] === 'podcast' && segments[1] === 'musik-talk') {
    return 'musiktalk';
  }
  if (segments.length === 3 && segments[0] === 'podcast' && segments[1] === 'musik-talk') {
    const ep = MUSIK_TALK_EPISODES.find((e) => e.slug === segments[2]);
    return ep ? `musiktalk_ep:${ep.id}` : undefined;
  }
  if (segments[0] === 'set' && segments[1]) {
    const set = DJSET_ITEMS.find((d) => d.slug === segments[1]);
    if (!set) return undefined;
    if (segments.length === 2) return `djset:${set.id}`;
    const idx = getDjSetSongs(set.id).findIndex((s) => s.slug === segments[2]);
    return idx !== -1 ? `djset_track:${set.id}:${idx}` : undefined;
  }
  if (segments[0] === 'playlist' && segments[1]) {
    const pl = MUSIC_PLAYLISTS.find((p) => p.slug === segments[1]);
    if (!pl) return undefined;
    if (segments.length === 2) return `playlist:${pl.id}`;
    const idx = getPlaylistSongs(pl.id).findIndex((s) => s.slug === segments[2]);
    return idx !== -1 ? `playlist_song:${pl.id}:${idx}` : undefined;
  }
  if (segments[0] === 'podcast' && segments[1]) {
    const pod = PODCAST_ITEMS.find((p) => p.slug === segments[1]);
    if (!pod) return undefined;
    if (segments.length === 2) return `podcast:${pod.id}`;
    const idx = getPodcastSongs(pod.id).findIndex((s) => s.slug === segments[2]);
    return idx !== -1 ? `podcast_episode:${pod.id}:${idx}` : undefined;
  }

  return undefined;
}
