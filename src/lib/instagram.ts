import 'server-only';

// Instagram post previews without an API token. Meta dropped thumbnails from oEmbed in
// Nov 2025, so this reads the public embed page (/p/<code>/embed/captioned/), which carries
// the full, uncropped image and the caption. Link parsing lives in instagram-link.ts.

export { instagramCode, instagramDate, instagramUrl } from './instagram-link';

const UA = 'facebookexternalhit/1.1';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)));

const allowedImageHost = (url: string) => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && /(\.cdninstagram\.com|\.fbcdn\.net)$/.test(hostname);
  } catch {
    return false;
  }
};

export type InstagramPreview = { image: ArrayBuffer; type: string; caption: string | null };

/** Image and caption of a public post. Throws a short Indonesian reason on failure. */
export async function fetchInstagramPreview(code: string): Promise<InstagramPreview> {
  const page = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, {
    headers: { 'user-agent': UA, 'accept-language': 'en' },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (page.status === 404) throw new Error('post tidak ditemukan');
  if (page.status === 429) throw new Error('dibatasi Instagram, coba lagi nanti');
  if (!page.ok) throw new Error(`Instagram membalas ${page.status}`);
  const html = await page.text();

  const src = html.match(/class="EmbeddedMediaImage"[^>]*?\ssrc="([^"]+)"/)?.[1]
    ?? html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  if (!src) throw new Error('gambar tidak terbaca (post privat atau dihapus?)');
  const imageUrl = decode(src);
  if (!allowedImageHost(imageUrl)) throw new Error('alamat gambar tidak dikenal');

  const img = await fetch(imageUrl, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  const type = img.headers.get('content-type') ?? '';
  if (!img.ok || !type.startsWith('image/')) throw new Error('gambar gagal diunduh');
  const image = await img.arrayBuffer();
  if (image.byteLength > MAX_IMAGE_BYTES) throw new Error('gambar terlalu besar');

  return { image, type, caption: readCaption(html) };
}

/** Instagram's own caption limit. */
const MAX_CAPTION = 2200;

/**
 * Caption text after the username link, up to the comments block (or the caption's end
 * when a post has no comments). Keeps line breaks; drops hashtags and markdown asterisks.
 */
function readCaption(html: string): string | null {
  const raw = html.match(/class="Caption">([\s\S]*?)(?:<div class="CaptionComments"|<\/div>)/)?.[1];
  if (!raw) return null;
  const text = decode(raw.replace(/<a class="CaptionUsername"[\s\S]*?<\/a>/, '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, ''))
    .replace(/(^|[ \t\n])#[\p{L}\p{N}_]+/gu, '$1')
    .replace(/\*+/g, '') // markdown-style bold some captions carry
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, MAX_CAPTION) : null;
}

/** Caption only (for refreshing posts imported before captions were read). */
export async function fetchInstagramCaption(code: string): Promise<string | null> {
  const page = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, {
    headers: { 'user-agent': UA, 'accept-language': 'en' },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  return page.ok ? readCaption(await page.text()) : null;
}
