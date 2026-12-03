'use client';

import { useEffect, useRef, useState } from 'react';
import { emphasise } from './emphasis';

export type FeedItem = {
  full: string;
  width: number | null;
  height: number | null;
  alt: string;
  caption: string | null;
  source: string | null;
  date: string | null;
};
/** One collection as the lightbox panel shows it (all text already in the page language). */
export type FeedCollection = {
  title: string;
  brand: string;
  facts: { label: string; value: string }[];
  overview: string | null;
  highlights: string[];
  links: { label: string; url: string }[];
  items: FeedItem[];
};
export type FeedLabels = {
  viewPost: string; prev: string; next: string; close: string;
  caption: string; about: string; whatIDid: string;
};

const SWIPE_PX = 40;

/**
 * One lightbox for every feed tile on the page. Tiles are server-rendered buttons carrying
 * data-feed (collection slug) and data-index; a delegated click opens that post here.
 * Layout: the design on the left, a detail panel on the right (post date, Instagram
 * caption, link to the post, then the collection's facts, overview and highlights).
 * Prev/next (buttons, arrow keys, swipe on the image) step through the collection.
 */
export function FeedLightbox({ collections, labels }: { collections: Record<string, FeedCollection>; labels: FeedLabels }) {
  const [open, setOpen] = useState<{ slug: string; index: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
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

  // New post: panel back to the top; warm the neighbours so stepping feels instant.
  useEffect(() => {
    if (!collection || !open) return;
    panel.current?.scrollTo({ top: 0 });
    for (const d of [1, -1]) new Image().src = collection.items[(open.index + d + count) % count].full;
  }, [open, collection, count]);

  return (
    <dialog
      ref={dialog}
      className="feed-box"
      aria-label={collection?.title}
      onClose={() => setOpen(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      }}
    >
      {item && collection && open && (
        <div className="feed-view">
          <div
            className="feed-stage"
            onClick={(e) => e.target === e.currentTarget && setOpen(null)}
            onPointerDown={(e) => { swipe.current = e.clientX; }}
            onPointerUp={(e) => {
              const dx = swipe.current === null ? 0 : e.clientX - swipe.current;
              swipe.current = null;
              if (Math.abs(dx) > SWIPE_PX) step(dx < 0 ? 1 : -1);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={item.full} src={item.full} alt={item.alt} width={item.width ?? 1080} height={item.height ?? 1350} draggable={false} />
            {count > 1 && (
              <>
                <button type="button" className="feed-nav prev" onClick={() => step(-1)} aria-label={labels.prev}>←</button>
                <button type="button" className="feed-nav next" onClick={() => step(1)} aria-label={labels.next}>→</button>
              </>
            )}
          </div>

          <aside ref={panel} className="feed-panel">
            <header className="feed-panel-top">
              <span className="data">{String(open.index + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
              <button type="button" className="feed-close" onClick={() => setOpen(null)} aria-label={labels.close}>×</button>
            </header>

            <section className="feed-post">
              <p className="feed-post-meta">
                {item.source?.includes('instagram.com') && <span className="feed-chip">Instagram</span>}
                {item.date && <span className="data">{item.date}</span>}
              </p>
              <h2>{collection.brand}</h2>
              {item.source && <a className="feed-post-link" href={item.source} target="_blank" rel="noreferrer">{labels.viewPost} ↗</a>}
              {item.caption && (
                <>
                  <h3 className="feed-label">{labels.caption}</h3>
                  <p className="feed-caption">{item.caption}</p>
                </>
              )}
            </section>

            <section className="feed-about">
              <h3 className="feed-label">{labels.about}</h3>
              <p className="feed-about-title">{collection.title}</p>
              {collection.facts.length > 0 && (
                <dl className="feed-facts">
                  {collection.facts.map((f) => (
                    <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
                  ))}
                </dl>
              )}
              {collection.overview && <p className="feed-overview">{collection.overview}</p>}
              {collection.highlights.length > 0 && (
                <>
                  <h3 className="feed-label">{labels.whatIDid}</h3>
                  <ul className="feed-points">{collection.highlights.map((h) => <li key={h}>{emphasise(h)}</li>)}</ul>
                </>
              )}
              {collection.links.length > 0 && (
                <p className="feed-links">
                  {collection.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>)}
                </p>
              )}
            </section>
          </aside>
        </div>
      )}
    </dialog>
  );
}
