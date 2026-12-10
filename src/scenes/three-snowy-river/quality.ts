/**
 * Lightweight quality gate for the Snowy River scene.
 * Lite mode auto-activates on coarse-pointer (touch) small-screen devices,
 * or can be forced via `?lite=1` (force off with `?lite=0`).
 * The flag persists in localStorage so it survives SPA navigation and reloads.
 */
function resolveFlag(key: string): boolean | null {
  if (typeof window === 'undefined') return null;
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
  return null;
}

function detectLite(): boolean {
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) <= 820;
  return Boolean(coarse && small);
}

export const LITE = resolveFlag('lite') ?? detectLite();
export const SNOW_COUNT = LITE ? 3_072 : 8_192;
export const SHADOW_MAP_SIZE = LITE ? 1_024 : 1_536;
