// Genera public/share-index.json: per ogni indirizzo pubblico, titolo/descrizione/copertina per le anteprime social.
// Eseguito automaticamente prima di "vite build".
import { writeFileSync, mkdirSync } from 'node:fs';
import type { ShareIndex } from '../og/injectMeta';
import { DJSET_ITEMS, getDjSetSongs } from '../src/data/djsets';
import { MUSIC_PLAYLISTS, PODCAST_ITEMS, getPlaylistSongs, getPodcastSongs } from '../src/data/podcasts';
import { MUSIK_TALK_EPISODES, PROGRAMMI_ITEMS } from '../src/data/shows';
import {
  livePath,
  setPath,
  setTrackPath,
  playlistPath,
  playlistTrackPath,
  podcastPath,
  podcastEpisodePath,
} from '../src/lib/shareLinks';

const DEFAULT_IMAGE = 'https://radioamble-cdn.b-cdn.net/logo_radioamble.png';
const clip = (s: string | undefined, n = 180) => {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};
const safeImage = (url?: string) => (url && /^https:\/\//i.test(url) ? url : DEFAULT_IMAGE);

const index: ShareIndex = {
  [livePath()]: {
    title: 'In diretta',
    description: 'La radio che trasmette dalla vetrina dell’Amblè, Firenze. DJ set, podcast e talk dal vivo.',
    image: DEFAULT_IMAGE,
    type: 'music.radio_station',
  },
};

for (const set of DJSET_ITEMS) {
  const setImg = safeImage(set.imageUrl);
  index[setPath(set.slug)] = {
    title: set.title,
    description: clip(set.teaser || `DJ set di ${set.author} su Radio Amblè`),
    image: setImg,
    type: 'music.playlist',
  };
  for (const track of getDjSetSongs(set.id)) {
    index[setTrackPath(set.slug, track.slug)] = {
      title: `${track.title} · ${set.title}`,
      description: clip(`Ascolta ${track.title} di ${set.author} su Radio Amblè`),
      image: safeImage(track.backgroundUrl || track.imageUrl || set.imageUrl),
      type: 'music.song',
    };
  }
}

for (const playlist of MUSIC_PLAYLISTS) {
  const playlistImg = safeImage(playlist.imageUrl);
  index[playlistPath(playlist.slug)] = {
    title: playlist.title,
    description: clip(playlist.teaser || `Playlist di ${playlist.author} su Radio Amblè`),
    image: playlistImg,
    type: 'music.playlist',
  };
  for (const track of getPlaylistSongs(playlist.id)) {
    index[playlistTrackPath(playlist.slug, track.slug)] = {
      title: `${track.title} · ${playlist.title}`,
      description: clip(`Ascolta ${track.title} dalla playlist ${playlist.title} su Radio Amblè`),
      image: safeImage(track.backgroundUrl || track.imageUrl || playlist.imageUrl),
      type: 'music.song',
    };
  }
}

for (const podcast of PODCAST_ITEMS) {
  const podcastImg = safeImage(podcast.imageUrl);
  index[podcastPath(podcast.slug)] = {
    title: podcast.title,
    description: clip(podcast.teaser || `Podcast di ${podcast.author} su Radio Amblè`),
    image: podcastImg,
    type: 'music.playlist',
  };
  for (const ep of getPodcastSongs(podcast.id)) {
    index[podcastEpisodePath(podcast.slug, ep.slug)] = {
      title: `${ep.title} · ${podcast.title}`,
      description: clip(`Ascolta ${ep.title} da ${podcast.title} su Radio Amblè`),
      image: safeImage(ep.backgroundUrl || ep.imageUrl || podcast.imageUrl),
      type: 'music.song',
    };
  }
}

const musikTalk = PROGRAMMI_ITEMS.find((p) => p.slug === 'musik-talk');
const musikTalkImg = safeImage(
  musikTalk?.imageUrl || 'https://radioamble-cdn.b-cdn.net/Musik%20%26%20Talk/post%20animato%20musik%26talk%20%20(5).jpg',
);
index[podcastPath('musik-talk')] = {
  title: musikTalk?.title || 'Musik & Talk',
  description: clip(
    musikTalk?.teaser ||
      'Interviste intime, storie indimenticabili ed eccezionali selezioni musicali su Radio Amblè.',
  ),
  image: musikTalkImg,
  type: 'music.playlist',
};
for (const ep of MUSIK_TALK_EPISODES) {
  index[podcastEpisodePath('musik-talk', ep.slug)] = {
    title: `${ep.title} · Musik & Talk`,
    description: clip(`Ascolta ${ep.title} (${ep.author}) su Radio Amblè`),
    image: safeImage(ep.imageUrl || musikTalkImg),
    type: 'music.song',
  };
}

mkdirSync('public', { recursive: true });
writeFileSync('public/share-index.json', JSON.stringify(index));
console.log(`share-index.json: ${Object.keys(index).length} indirizzi`);
