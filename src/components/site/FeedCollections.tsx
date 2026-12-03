'use client';

import { useEffect, useRef, useState } from 'react';

export type FeedItem = { thumb: string; full: string; width: number | null; height: number | null; alt: string; source: string | null };
export type FeedBlock = { slug: string; title: string; meta: string; items: FeedItem[] };
type Labels = { designs: string; viewPost: string; prev: string; next: string; close: string };

const SWIPE_PX = 40;

/**
 * Design feed collections on /portfolio: one block per company, every design as a 4:5
 * grid tile (lazy thumbnails). A tile opens a lightbox with the full image, prev/next
 * (buttons, arrow keys, swipe) and a link to the original post.
 */
export function FeedCollections({ blocks, labels }: { blocks: FeedBlock[]; labels: Labels }) {
  const [open, setOpen] = useState<{ b: number; i: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const swipe = useRef<number | null>(null);

  const block = open ? blocks[open.b] : null;
  const item = block && open ? block.items[open.i] : null;
  const count = block?.items.length ?? 0;
  const step = (d: number) => setOpen((o) => (o ? { b: o.b, i: (o.i + d + blocks[o.b].items.length) % blocks[o.b].items.length } : o));

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  // Warm the neighbours so stepping feels instant.
  useEffect(() => {
    if (!open) return;
    const list = blocks[open.b].items;
    for (const d of [1, -1]) new Image().src = list[(open.i + d + list.length) % list.length].full;
  }, [open, blocks]);

  return (
    <>
      {blocks.map((b, bi) => (
        <section key={b.slug} id={b.slug} className="feed-block">
          <header className="feed-head">
            <h3>{b.title}</h3>
            <p>{b.meta}{b.meta && ' · '}<span className="data">{b.items.length} {labels.designs}</span></p>
          </header>
          <ul className="feed-tiles">
            {b.items.map((it, i) => (
              <li key={it.full}>
                <button type="button" onClick={() => setOpen({ b: bi, i })} aria-label={it.alt}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.thumb} alt="" width={it.width ?? 1080} height={it.height ?? 1350} loading="lazy" decoding="async" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <dialog
        ref={dialog}
        className="feed-box"
        aria-label={block?.title}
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
        {item && block && open && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={item.full} src={item.full} alt={item.alt} width={item.width ?? 1080} height={item.height ?? 1350} draggable={false} />
            <figcaption>
              <span className="data">{String(open.i + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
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
        <button type="button" className="feed-close" onClick={() => setOpen(null)} aria-label={labels.close}>×</button>
      </dialog>
    </>
  );
}
