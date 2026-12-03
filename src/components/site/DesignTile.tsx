import Link from 'next/link';

/** One design on /portfolio: a case-study project (links to its page) or a feed post (opens the lightbox). */
export type DesignTileData = {
  key: string;
  thumb: string | null;
  width: number | null;
  height: number | null;
  alt: string;
  /** Case study: its detail page. */
  href?: string;
  /** Feed post: collection slug and position, read by <FeedLightbox>. */
  feed?: { slug: string; index: number };
  badge: string | null;
  date: string | null;
  title: string;
  sub: string | null;
  text: string | null;
  cta: string | null;
};

/**
 * 4:5 design tile. The image carries the tile; facts sit in an overlay that rises on hover
 * or focus (always shown, shortened, on touch screens).
 */
export function DesignTile({ tile }: { tile: DesignTileData }) {
  const body = (
    <>
      {tile.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={tile.thumb} alt="" width={tile.width ?? 1080} height={tile.height ?? 1350} loading="lazy" decoding="async" />
      ) : (
        <span className="dtile-blank" aria-hidden="true" />
      )}
      {tile.badge && <span className="dtile-badge">{tile.badge}</span>}
      <span className="dtile-info">
        {tile.date && <span className="dtile-date data">{tile.date}</span>}
        <strong>{tile.title}</strong>
        {tile.sub && <span className="dtile-sub">{tile.sub}</span>}
        {tile.text && <span className="dtile-text">{tile.text}</span>}
        {tile.cta && <span className="dtile-cta">{tile.cta} →</span>}
      </span>
    </>
  );

  if (tile.href) {
    return <Link className="dtile rv" href={tile.href} aria-label={tile.title}>{body}</Link>;
  }
  return (
    <button type="button" className="dtile rv" data-feed={tile.feed?.slug} data-index={tile.feed?.index} aria-label={tile.alt}>
      {body}
    </button>
  );
}
