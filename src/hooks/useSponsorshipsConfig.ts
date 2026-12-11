import { useEffect, useState } from 'react';
import {
  EMPTY_SPONSORSHIPS_CONFIG,
  isSponsorshipsConfig,
  normalizeSponsorshipsConfig,
  SPONSORSHIPS_CONFIG_URL,
  SponsorshipsConfig,
} from '../types/sponsorships';

const LOCAL_KEY = 'ra_sponsorships_config';

let cachedConfig: SponsorshipsConfig | null = null;
let inFlightFetch: Promise<SponsorshipsConfig | null> | null = null;
const listeners = new Set<(next: SponsorshipsConfig) => void>();

function readLocal(): SponsorshipsConfig | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isSponsorshipsConfig(parsed) ? normalizeSponsorshipsConfig(parsed) : null;
  } catch {
    return null;
  }
}

function writeLocal(config: SponsorshipsConfig) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(config));
  } catch {
    /* storage non disponibile: pazienza */
  }
}

function getInitialConfig(): SponsorshipsConfig {
  if (cachedConfig) return cachedConfig;
  const local = readLocal();
  cachedConfig = local ?? EMPTY_SPONSORSHIPS_CONFIG;
  return cachedConfig;
}

export function setLocalSponsorshipsConfig(config: SponsorshipsConfig) {
  cachedConfig = config;
  writeLocal(config);
  listeners.forEach((fn) => fn(config));
}

export async function fetchSponsorshipsConfig(): Promise<SponsorshipsConfig | null> {
  try {
    const res = await fetch(SPONSORSHIPS_CONFIG_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return isSponsorshipsConfig(data) ? normalizeSponsorshipsConfig(data) : null;
  } catch {
    return null;
  }
}

function refreshOnce(): Promise<SponsorshipsConfig | null> {
  if (!inFlightFetch) {
    inFlightFetch = fetchSponsorshipsConfig()
      .then((fresh) => {
        if (fresh) {
          const prevStr = JSON.stringify(cachedConfig);
          const nextStr = JSON.stringify(fresh);
          if (prevStr !== nextStr) {
            setLocalSponsorshipsConfig(fresh);
          } else {
            writeLocal(fresh);
          }
        }
        return fresh;
      })
      .finally(() => {
        inFlightFetch = null;
      });
  }
  return inFlightFetch;
}

/**
 * Legge /config/sponsorships.json da Bunny con cache: no-store e copia in localStorage.
 * Se il file non esiste ancora, fa fallback a una configurazione vuota.
 */
export function useSponsorshipsConfig(): SponsorshipsConfig {
  const [config, setConfig] = useState<SponsorshipsConfig>(getInitialConfig);

  useEffect(() => {
    const onUpdate = (next: SponsorshipsConfig) => {
      setConfig((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    listeners.add(onUpdate);
    refreshOnce();

    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return config;
}
