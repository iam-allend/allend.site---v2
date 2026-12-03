'use client';

import { useEffect, useRef, useState } from 'react';

export type FeedItem = { thumb: string; full: string; width: number | null; height: number | null; alt: string; source: string | null };
export type FeedBlock = { slug: string; title: string; category: string; meta: string; summary: string; items: FeedItem[] };
type Labels = { designs: string; viewPost: string; prev: string; next: string; close: string };

const SWIPE_PX = 40;

/**
 * A design feed collection as a full-width card in the /portfolio grid: header facts, then
 * every design as a 4:5 tile (lazy thumbnails). A tile opens a lightbox with the full image,
 * prev/next (buttons, arrow keys, swipe) and a link to the original post.
 */
export function FeedCard({ block, labels }: { block: FeedBlock; labels: Labels }) {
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
    <article id={block.slug} className="wcard feed-card rv">
      <header className="feed-card-head">
        <div className="feed-card-top">
          <span className="feed-card-cat">{block.category}</span>
          <span className="data">{count} {labels.designs}</span>
        </div>
        {block.meta && <p className="wcard-meta">{block.meta}</p>}
        <h3>{block.title}</h3>
        {block.summary && <p className="wcard-summary">{block.summary}</p>}
      </header>

      <ul className="feed-tiles">
        {block.items.map((it, i) => (
          <li key={it.full}>
            <button type="button" onClick={() => setIndex(i)} aria-label={it.alt}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.thumb} alt="" width={it.width ?? 1080} height={it.height ?? 1350} loading="lazy" decoding="async" />
            </button>
          </li>
        ))}
      </ul>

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
              <span className="feed-box-title">{block.title}</span>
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
    </article>
  );
}
