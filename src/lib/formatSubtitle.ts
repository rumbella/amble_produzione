/**
 * Normalizza una stringa per confronti di uguaglianza:
 * rimuove accenti (NFD), collassa spazi multipli, rimuove spazi ai bordi e converte in minuscolo.
 */
function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Unisce le parti del sottotitolo con " • " eliminando:
 * - valori vuoti o undefined/null;
 * - duplicati (senza distinzione di maiuscole, accenti o spazi extra, anche dentro parti già unite da " • ");
 * - eventuali parti uguali al titolo (se passato come secondo argomento).
 */
export function formatSubtitle(
  parts: (string | undefined | null)[],
  title?: string,
): string {
  const titleKey = title ? normalizeKey(title) : '';
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of parts) {
    if (typeof raw !== 'string') continue;
    for (const piece of raw.split(/\s*•\s*/)) {
      const cleaned = piece.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      const key = normalizeKey(cleaned);
      if (!key) continue;
      if (titleKey && key === titleKey) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
    }
  }

  return result.join(' • ');
}
