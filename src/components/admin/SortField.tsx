'use client';

import { useEffect, useRef, useState } from 'react';

export type UsedSort = { sort: number; title: string };

/**
 * Project order input. Lists the numbers other projects already use and refuses a taken
 * one: the field turns red, says which project has it, and the browser blocks the submit
 * (the server action checks again). "Pakai" fills the next free number.
 */
export function SortField({ value, used }: { value: number; used: UsedSort[] }) {
  const [text, setText] = useState(String(value));
  const input = useRef<HTMLInputElement>(null);
  const sorted = [...used].sort((a, b) => a.sort - b.sort);
  const taken = text.trim() === '' ? undefined : sorted.find((u) => u.sort === Number(text));
  const free = (sorted.at(-1)?.sort ?? -10) + 10;

  useEffect(() => {
    input.current?.setCustomValidity(taken ? `Urutan ${taken.sort} sudah dipakai “${taken.title}”.` : '');
  }, [taken]);

  return (
    <label className="f sort-field">
      <span>Urutan <small>kecil tampil lebih dulu</small></span>
      <input
        ref={input}
        name="sort"
        type="number"
        min={0}
        max={100000}
        required
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-invalid={taken ? 'true' : undefined}
      />
      {taken ? (
        <small className="sort-taken">Sudah dipakai “{taken.title}”. Pilih nomor lain.</small>
      ) : null}
      {sorted.length > 0 && (
        <small className="sort-used">
          Terpakai:{' '}
          {sorted.map((u) => (
            <span key={`${u.sort}-${u.title}`} className={taken?.sort === u.sort ? 'hit' : undefined} title={u.title}>{u.sort}</span>
          ))}
          <button type="button" onClick={() => setText(String(free))}>Pakai {free}</button>
        </small>
      )}
    </label>
  );
}
