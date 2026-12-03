'use client';

import { useEffect, useRef, useState } from 'react';

export type FeedItem = {
  thumb: string;
  full: string;
  width: number | null;
  height: number | null;
  alt: string;
  source: string | null;
  /** Short date under the brand in the overlay, e.g. "Okt 2025". */
  date: string | null;
};
export type FeedBlock = { slug: string; title: string; brand: string; items: FeedItem[] };
type Labels = { viewPost: string; prev: string; next: string; close: string };

const SWIPE_PX = 40;

/**
 * A design feed collection spread into the /portfolio grid: every design is its own 4:5
 * tile (narrower than a web card) with a minimal overlay (brand + month). A tile opens a
 * lightbox that steps through the collection, with a link to the original post.
 * The tiles sit in their own full-width row group, three across, so they never leave gaps
 * beside the wider web cards.
 */
export function FeedTiles({ block, labels }: { block: FeedBlock; labels: Labels }) {
  const [index, setIndex] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const swipe = useRef<number | null>(null);

  const count = block.items.length;
  const item = index === null ? null : block.items[index];
  const step = (d: number) => setIndex((i) => (i === null ? i : (i + d + count) % count));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (index !== null && !el.open) el.showModal();
    if (index === null && el.open) el.close();
  }, [index]);

  // Warm the neighbours so stepping feels instant.
  useEffect(() => {
    if (index === null) return;
    for (const d of [1, -1]) new Image().src = block.items[(index + d + count) % count].full;
  }, [index, block.items, count]);

  return (
    <div id={block.slug} className="dtiles">
      {block.items.map((it, i) => (
        <button key={it.full} type="button" className="dtile rv" onClick={() => setIndex(i)} aria-label={it.alt}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={it.thumb} alt="" width={it.width ?? 1080} height={it.height ?? 1350} loading="lazy" decoding="async" />
          <span className="dtile-info">
            <strong>{block.brand}</strong>
            {it.date && <span>{it.date}</span>}
          </span>
        </button>
      ))}

      <dialog
        ref={dialog}
        className="feed-box"
        aria-label={block.title}
        onClose={() => setIndex(null)}
        onClick={(e) => e.target === e.currentTarget && setIndex(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') step(1);
          if (e.key === 'ArrowLeft') step(-1);
        }}
        onPointerDown={(e) => { swipe.current = e.clientX; }}
        onPointerUp={(e) => {
          const dx = swipe.current === null ? 0 : e.clientX - swipe.current;
          swipe.current = null;
          if (Math.abs(dx) > SWIPE_PX) step(dx < 0 ? 1 : -1);
        }}
      >
        {item && index !== null && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={item.full} src={item.full} alt={item.alt} width={item.width ?? 1080} height={item.height ?? 1350} draggable={false} />
            <figcaption>
              <span className="data">{String(index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
              <span className="feed-box-title">{block.brand}</span>
              {item.date && <span>{item.date}</span>}
              {item.source && <a href={item.source} target="_blank" rel="noreferrer">{labels.viewPost} ↗</a>}
            </figcaption>
          </figure>
        )}
        {count > 1 && (
          <>
            <button type="button" className="feed-nav prev" onClick={() => step(-1)} aria-label={labels.prev}>←</button>
            <button type="button" className="feed-nav next" onClick={() => step(1)} aria-label={labels.next}>→</button>
          </>
        )}
        <button type="button" className="feed-close" onClick={() => setIndex(null)} aria-label={labels.close}>×</button>
      </dialog>
    </div>
  );
}
