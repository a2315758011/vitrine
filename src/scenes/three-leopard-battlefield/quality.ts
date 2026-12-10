/**
 * Performance mode for the Leopard Battlefield scene.
 * Force with `?perf=1`, force off with `?perf=0`. Off by default.
 * The flag persists in localStorage so it survives SPA navigation and reloads.
 * Perf mode targets high-refresh displays (120fps+): MSAA off, DPR 1,
 * halved shadow map, halved ember particles, bloom bypassed.
 */
function resolveFlag(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const url = new URL(window.location.href);
    const forced = url.searchParams.get(key);
    if (forced === '1' || forced === '0') {
      window.localStorage.setItem('vitrine-' + key, forced);
      return forced === '1';
    }
    const saved = window.localStorage.getItem('vitrine-' + key);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    /* ignore */
  }
  return false;
}

export const PERF = resolveFlag('perf');
export const EMBER_COUNT = PERF ? 8_192 : 16_384;
export const SHADOW_MAP_SIZE = PERF ? 1_024 : 2_048;
