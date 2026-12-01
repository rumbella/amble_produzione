// Indirizzi pubblici e stabili dei contenuti. Usare SEMPRE queste funzioni per link e condivisioni.
export const livePath = () => '/live';
export const setPath = (setSlug: string) => `/set/${setSlug}`;
export const setTrackPath = (setSlug: string, trackSlug: string) => `/set/${setSlug}/${trackSlug}`;
export const playlistPath = (slug: string) => `/playlist/${slug}`;
export const playlistTrackPath = (slug: string, trackSlug: string) => `/playlist/${slug}/${trackSlug}`;
export const podcastPath = (slug: string) => `/podcast/${slug}`;
export const podcastEpisodePath = (slug: string, episodeSlug: string) => `/podcast/${slug}/${episodeSlug}`;

/** URL assoluto sul dominio in uso (Netlify oggi, radioamble.live domani) */
export function absoluteUrl(path: string): string {
  const base = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_PUBLIC_SITE_URL || window.location.origin;
  return base.replace(/\/$/, '') + path;
}
