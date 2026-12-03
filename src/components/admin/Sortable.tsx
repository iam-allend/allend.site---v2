'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from '@/lib/toast';

const HOLD_MS = 260; // touch: press and hold before the drag starts (shorter moves scroll)
const MOUSE_SLOP = 5; // mouse: drag starts after this many pixels
const EDGE = 72; // auto-scroll band at the top and bottom of the window

type Pending = { key: string; x: number; y: number; touch: boolean; timer: number | null };

/**
 * Press-and-hold to drag items into a new order (mouse, pen and touch). A ghost follows the
 * pointer while the item's own slot moves through the list; the window scrolls near its
 * edges. Dropping calls `onSave` with every key in the new order; a failed save rolls back.
 * Buttons, links and inputs inside an item keep working (they never start a drag).
 */
export function Sortable<T>({ items, keyOf, render, onSave, className, disabled = false }: {
  items: T[];
  keyOf: (item: T) => string;
  render: (item: T, index: number) => ReactNode;
  onSave: (keys: string[]) => Promise<void>;
  className?: string;
  disabled?: boolean;
}) {
  const [order, setOrder] = useState(items);
  const [dragKey, setDragKey] = useState<string | null>(null);
  // Ghost box: the held item's own size and start position, set in the same render that shows it.
  const [ghostBox, setGhostBox] = useState<{ width: number; height: number; x: number; y: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);
  const active = useRef<{ key: string; offX: number; offY: number; x: number; y: number; before: string[] } | null>(null);
  const frame = useRef(0);
  const orderRef = useRef(order);
  orderRef.current = order;

  // Server data wins whenever no drag or save is in flight.
  useEffect(() => {
    if (!active.current && !saving) setOrder(items);
  }, [items, saving]);

  const keys = (list: T[]) => list.map(keyOf);

  /** Move the dragged item into the slot under the pointer. */
  const hitTest = () => {
    const a = active.current;
    if (!a || !box.current) return;
    const el = document.elementFromPoint(a.x, a.y)?.closest<HTMLElement>('[data-sort-key]');
    const over = el && box.current.contains(el) ? el.dataset.sortKey : null;
    if (!over || over === a.key) return;
    setOrder((list) => {
      const from = list.findIndex((it) => keyOf(it) === a.key);
      const to = list.findIndex((it) => keyOf(it) === over);
      if (from < 0 || to < 0) return list;
      const next = [...list];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  };

  const placeGhost = () => {
    const a = active.current;
    if (a && ghost.current) ghost.current.style.transform = `translate(${a.x - a.offX}px, ${a.y - a.offY}px)`;
  };

  // Auto-scroll while the pointer rests near the top or bottom edge.
  const tick = () => {
    const a = active.current;
    if (!a) return;
    const speed = a.y < EDGE ? -(EDGE - a.y) / 4 : a.y > innerHeight - EDGE ? (a.y - (innerHeight - EDGE)) / 4 : 0;
    if (speed) {
      scrollBy(0, speed);
      hitTest();
    }
    frame.current = requestAnimationFrame(tick);
  };

  const start = (key: string, x: number, y: number) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-sort-key="${CSS.escape(key)}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    active.current = { key, offX: x - r.left, offY: y - r.top, x, y, before: keys(orderRef.current) };
    setGhostBox({ width: r.width, height: r.height, x: r.left, y: r.top });
    setDragKey(key);
    document.documentElement.classList.add('is-sorting');
    navigator.vibrate?.(8);
    frame.current = requestAnimationFrame(tick);
  };

  const cleanup = () => {
    if (pending.current?.timer) clearTimeout(pending.current.timer);
    pending.current = null;
    cancelAnimationFrame(frame.current);
    document.documentElement.classList.remove('is-sorting');
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onCancel);
    document.removeEventListener('touchmove', blockScroll);
  };

  function blockScroll(e: TouchEvent) {
    if (active.current) e.preventDefault();
  }

  function onMove(e: PointerEvent) {
    const p = pending.current;
    if (p && !active.current) {
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.touch) {
        if (moved > 8) cleanup(); // the finger is scrolling, not holding
      } else if (moved > MOUSE_SLOP) {
        pending.current = null;
        start(p.key, e.clientX, e.clientY);
      }
      return;
    }
    const a = active.current;
    if (!a) return;
    a.x = e.clientX;
    a.y = e.clientY;
    placeGhost();
    hitTest();
  }

  function onCancel() {
    const a = active.current;
    cleanup();
    if (a) {
      active.current = null;
      setDragKey(null);
    }
  }

  async function onUp() {
    const a = active.current;
    cleanup();
    if (!a) return;
    active.current = null;
    setDragKey(null);
    // Swallow the click that follows a drag so the item's own click handler stays quiet.
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, true), 80);
    const after = keys(orderRef.current);
    if (after.join() === a.before.join()) return;
    setSaving(true);
    try {
      await onSave(after);
      toast('Urutan disimpan.');
    } catch (err) {
      const back = new Map(orderRef.current.map((it) => [keyOf(it), it]));
      setOrder(a.before.map((k) => back.get(k)!).filter(Boolean));
      toast(err instanceof Error ? err.message : 'Urutan gagal disimpan.', 'err');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => cleanup, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (key: string) => (e: React.PointerEvent) => {
    if (disabled || saving || e.button !== 0 || active.current) return;
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select, label')) return;
    const touch = e.pointerType !== 'mouse';
    if (!touch) e.preventDefault(); // no text selection or native image drag
    pending.current = {
      key,
      x: e.clientX,
      y: e.clientY,
      touch,
      timer: touch ? window.setTimeout(() => {
        const p = pending.current;
        if (!p) return;
        pending.current = null;
        start(p.key, p.x, p.y);
      }, HOLD_MS) : null,
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    if (touch) document.addEventListener('touchmove', blockScroll, { passive: false });
  };

  const dragged = dragKey ? order.find((it) => keyOf(it) === dragKey) : undefined;

  return (
    <>
      <div ref={box} className={`${className ?? ''} sortable${saving ? ' is-saving' : ''}`}>
        {order.map((item, i) => {
          const key = keyOf(item);
          return (
            <div
              key={key}
              data-sort-key={key}
              className={`sort-item${key === dragKey ? ' is-slot' : ''}`}
              onPointerDown={onPointerDown(key)}
              onContextMenu={(e) => pending.current && e.preventDefault()}
            >
              {render(item, i)}
            </div>
          );
        })}
      </div>
      {dragged !== undefined && (
        <div
          ref={ghost}
          className="sort-ghost"
          aria-hidden="true"
          style={ghostBox ? { width: ghostBox.width, height: ghostBox.height, transform: `translate(${ghostBox.x}px, ${ghostBox.y}px)` } : undefined}
        >
          {render(dragged, order.indexOf(dragged))}
        </div>
      )}
    </>
  );
}

function stop(e: Event) {
  e.stopPropagation();
}
