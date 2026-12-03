// Pure Instagram link helpers, shared by the admin importer (browser) and lib/instagram (server).

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const IG_EPOCH_MS = 1314220021721;

/** Shortcode from any post, reel or tv link (with or without a username segment). */
export function instagramCode(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (!/(^|\.)instagram\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export const instagramUrl = (code: string) => `https://www.instagram.com/p/${code}/`;

/**
 * Publish date (YYYY-MM-DD) without a request: a shortcode is the base64 media id, and
 * the id's high bits are milliseconds since Instagram's epoch. Null for odd codes.
 */
export function instagramDate(code: string): string | null {
  const B64 = BigInt(64);
  let id = BigInt(0);
  for (const c of code.slice(0, 11)) id = id * B64 + BigInt(ALPHABET.indexOf(c));
  const ms = Number(id >> BigInt(23)) + IG_EPOCH_MS;
  return ms > IG_EPOCH_MS && ms < Date.now() + 864e5 ? new Date(ms).toISOString().slice(0, 10) : null;
}
