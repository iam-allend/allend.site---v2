'use client';

import { useEffect, useRef, useState } from 'react';

export type FeedItem = {
  full: string;
  width: number | null;
  height: number | null;
  alt: string;
  source: string | null;
  date: string | null;
};
export type FeedCollection = { title: string; brand: string; items: FeedItem[] };
type Labels = { viewPost: string; prev: string; next: string; close: string };

const SWIPE_PX = 40;

/**
 * One lightbox for every feed tile on the page. Tiles are server-rendered buttons carrying
 * data-feed (collection slug) and data-index; a delegated click opens that post here, and
 * prev/next (buttons, arrow keys, swipe) step through its collection.
 */
export function FeedLightbox({ collections, labels }: { collections: Record<string, FeedCollection>; labels: Labels }) {
  const [open, setOpen] = useState<{ slug: string; index: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const swipe = useRef<number | null>(null);

  const collection = open ? collections[open.slug] : null;
  const count = collection?.items.length ?? 0;
  const item = collection && open ? collection.items[open.index] : null;
  const step = (d: number) => setOpen((o) => (o ? { slug: o.slug, index: (o.index + d + count) % count } : o));

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-feed]');
      const slug = tile?.dataset.feed;
      if (!slug || !collections[slug]) return;
      setOpen({ slug, index: Number(tile.dataset.index) || 0 });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [collections]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  // Warm the neighbours so stepping feels instant.
  useEffect(() => {
    if (!collection || !open) return;
    for (const d of [1, -1]) new Image().src = collection.items[(open.index + d + count) % count].full;
  }, [open, collection, count]);

  return (
    <dialog
      ref={dialog}
      className="feed-box"
      aria-label={collection?.title}
      onClose={() => setOpen(null)}
      onClick={(e) => e.target === e.currentTarget && setOpen(null)}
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
      {item && collection && open && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={item.full} src={item.full} alt={item.alt} width={item.width ?? 1080} height={item.height ?? 1350} draggable={false} />
          <figcaption>
            <span className="data">{String(open.index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
            <span className="feed-box-title">{collection.brand}</span>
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
      <button type="button" className="feed-close" onClick={() => setOpen(null)} aria-label={labels.close}>×</button>
    </dialog>
  );
}
