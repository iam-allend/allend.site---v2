'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  addFeedImage, addProjectImage, deleteProjectImage, instagramPreview, reorderProjectImages, setImageFeatured, sortFeedByDate,
} from '@/app/admin/actions';
import { compressImage, MAX_IMAGE_BYTES } from '@/lib/compress';
import { MEDIA_BUCKET, MEDIA_ROOT } from '@/lib/format';
import { instagramCode, instagramDate, instagramUrl } from '@/lib/instagram-link';
import { createBrowserDb } from '@/lib/supabase/browser';
import { toast } from '@/lib/toast';
import type { ProjectImage } from '@/lib/types';
import { IconExternal, IconTrash } from './icons';
import { Sortable } from './Sortable';
import { Uploader } from './Uploader';

type Image = ProjectImage & { url: string; thumb: string };
type RowState = 'wait' | 'work' | 'done' | 'dup' | 'fail';
type Row = { url: string; code: string | null; state: RowState; note: string };
type Meta = { source: string | null; postedOn: string | null; caption: string | null };

const WORKERS = 3; // parallel imports: fast enough, gentle on Instagram
const PAUSE_MS = 400; // per worker, between posts
const THUMB_BYTES = 40 * 1024;
const MAX_LINKS = 300;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fromBase64 = (data: string, type: string) => new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type });

/**
 * Feed collection editor: paste many post links, each becomes a stored image (full ≤100 KB
 * plus a grid thumbnail) linked to its post. Failed links can take a manual upload instead.
 */
export function FeedManager({ projectId, images }: { projectId: string; images: Image[] }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, start] = useTransition();

  const known = useMemo(
    () => new Set(images.map((img) => (img.source_url ? instagramCode(img.source_url) : null)).filter(Boolean) as string[]),
    [images],
  );
  const featured = images.filter((img) => img.featured).length;

  const update = (i: number, patch: Partial<Row>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** Compress twice (viewer + grid), upload both, record the row. */
  async function store(blob: Blob, meta: Meta) {
    const [full, thumb] = [await compressImage(blob, 1350, MAX_IMAGE_BYTES), await compressImage(blob, 480, THUMB_BYTES, 240)];
    const db = createBrowserDb();
    const base = `${MEDIA_ROOT}/projects/${projectId}/${crypto.randomUUID()}`;
    const files = [{ path: `${base}.webp`, blob: full.blob }, { path: `${base}-t.webp`, blob: thumb.blob }];
    for (const f of files) {
      const { error } = await db.storage.from(MEDIA_BUCKET).upload(f.path, f.blob, { contentType: 'image/webp', cacheControl: '31536000' });
      if (error) throw new Error(error.message);
    }
    return addFeedImage(projectId, {
      path: files[0].path,
      thumb_path: files[1].path,
      width: full.width,
      height: full.height,
      source_url: meta.source,
      posted_on: meta.postedOn,
      caption: meta.caption,
    });
  }

  async function importRow(i: number, row: Row) {
    update(i, { state: 'work', note: 'Mengambil…' });
    try {
      const res = await instagramPreview(row.url);
      if (!res.ok) throw new Error(res.error);
      update(i, { note: 'Mengompres & mengunggah…' });
      const saved = await store(fromBase64(res.data, res.type), { source: res.source, postedOn: res.postedOn, caption: res.caption });
      update(i, saved === 'duplicate' ? { state: 'dup', note: 'sudah ada' } : { state: 'done', note: res.postedOn ?? 'tersimpan' });
    } catch (err) {
      update(i, { state: 'fail', note: err instanceof Error ? err.message : 'gagal' });
    }
  }

  async function run(list: Row[], indexes: number[]) {
    if (!indexes.length) return;
    setRunning(true);
    const queue = [...indexes];
    await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        await importRow(i, list[i]);
        if (queue.length) await sleep(PAUSE_MS);
      }
    }));
    setRunning(false);
    setRows((done) => {
      const ok = done.filter((r) => r.state === 'done').length;
      const failed = done.filter((r) => r.state === 'fail').length;
      toast(failed ? `${ok} tersimpan, ${failed} gagal.` : `${ok} desain tersimpan.`, failed ? 'info' : 'ok');
      return done;
    });
  }

  function begin() {
    const urls = text.match(/https?:\/\/[^\s,;"'<>]+/g) ?? [];
    if (!urls.length) return toast('Tidak ada link yang terbaca.', 'err');
    const seen = new Set(known);
    const list: Row[] = urls.slice(0, MAX_LINKS).map((url) => {
      const code = instagramCode(url);
      if (!code) return { url, code, state: 'fail', note: 'bukan link post Instagram' };
      if (seen.has(code)) return { url, code, state: 'dup', note: 'sudah ada' };
      seen.add(code);
      return { url, code, state: 'wait', note: 'antre' };
    });
    if (urls.length > MAX_LINKS) toast(`Diproses ${MAX_LINKS} link pertama; sisanya tempel lagi setelah selesai.`, 'info');
    setRows(list);
    setText('');
    run(list, list.flatMap((r, i) => (r.state === 'wait' ? [i] : [])));
  }

  const retry = () => run(rows, rows.flatMap((r, i) => (r.state === 'fail' && r.code ? [i] : [])));

  async function manual(i: number, file: File | undefined) {
    const row = rows[i];
    if (!file || !row) return;
    update(i, { state: 'work', note: 'Mengunggah file…' });
    try {
      const source = row.code ? instagramUrl(row.code) : /^https:\/\//.test(row.url) ? row.url : null;
      const saved = await store(file, { source, postedOn: row.code ? instagramDate(row.code) : null, caption: null });
      update(i, saved === 'duplicate' ? { state: 'dup', note: 'sudah ada' } : { state: 'done', note: 'diunggah manual' });
    } catch (err) {
      update(i, { state: 'fail', note: err instanceof Error ? err.message : 'gagal' });
    }
  }

  const act = (id: string, task: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    start(async () => {
      try {
        await task();
        toast(done);
      } catch {
        toast('Gagal memproses.', 'err');
      } finally {
        setBusyId(null);
      }
    });
  };

  const failed = rows.filter((r) => r.state === 'fail' && r.code).length;
  const finished = rows.filter((r) => r.state !== 'wait' && r.state !== 'work').length;

  return (
    <div className="feed-manager">
      <div className="feed-import">
        <label className="f">
          <span>Tambah dari link <small>link post Instagram, satu per baris</small></span>
          <textarea
            rows={5}
            value={text}
            disabled={running}
            placeholder={'https://www.instagram.com/p/…\nhttps://www.instagram.com/p/…'}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <p className="sort-hint">Maks. {MAX_LINKS} link sekali proses. Gambar diambil sekali lalu disimpan di sini, jadi tetap aman walau link Instagram berubah. Link yang sudah ada dilewati.</p>
        <div className="feed-import-actions">
          <button type="button" className="btn solid" disabled={running || !text.trim()} onClick={begin}>
            {running ? <><span className="spin sm" aria-hidden="true" /> Memproses {finished}/{rows.length}…</> : 'Ambil desain'}
          </button>
          {!running && failed > 0 && <button type="button" className="btn line" onClick={retry}>Coba lagi {failed} yang gagal</button>}
          {!running && rows.length > 0 && <button type="button" className="btn ghost" onClick={() => setRows([])}>Bersihkan daftar</button>}
        </div>
        {rows.length > 0 && (
          <ul className="upload-list feed-rows" aria-live="polite">
            {rows.map((r, i) => (
              <li key={`${r.url}-${i}`} className={r.state}>
                {r.state === 'work' ? <span className="spin sm" aria-hidden="true" /> : <i aria-hidden="true" />}
                <span className="name">{r.code ?? r.url}</span>
                <span className="note">
                  {r.note}
                  {r.state === 'fail' && !running && (
                    <label className="feed-manual">
                      Unggah gambar
                      <input type="file" accept="image/*" hidden onChange={(e) => { manual(i, e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="feed-toolbar">
        <span><b>{images.length}</b> desain · <b>{featured}</b> unggulan</span>
        {images.length > 1 && (
          <button
            type="button"
            className="btn line sm"
            disabled={!!busyId || running}
            onClick={() => confirm('Urutkan semua desain dari post terbaru? Urutan manual akan diganti.') && act('sort', () => sortFeedByDate(projectId), 'Diurutkan menurut tanggal.')}
          >
            Urutkan menurut tanggal post
          </button>
        )}
      </div>
      {images.length > 1 && <p className="sort-hint">Tahan lalu geser untuk mengubah urutan. ★ menandai desain unggulan (untuk beranda dan PDF).</p>}

      {images.length > 0 && (
        <Sortable
          className="media-grid feed-grid"
          items={images}
          keyOf={(img) => img.id}
          disabled={!!busyId || running}
          onSave={(ids) => reorderProjectImages(projectId, ids)}
          render={(img, i) => (
            <figure className={`media-item${busyId === img.id ? ' is-busy' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.thumb} alt={img.alt?.id ?? ''} loading="lazy" draggable={false} />
              {busyId === img.id && <span className="media-wait"><span className="spin" /></span>}
              <div className="bar">
                <span className="data" title={img.posted_on ?? undefined}>#{i + 1}</span>
                <span className="bar-actions">
                  <button
                    type="button"
                    className={img.featured ? 'on' : undefined}
                    disabled={!!busyId}
                    aria-pressed={!!img.featured}
                    aria-label={img.featured ? 'Hapus dari unggulan' : 'Jadikan unggulan'}
                    onClick={() => act(img.id, () => setImageFeatured(img.id, !img.featured), img.featured ? 'Dihapus dari unggulan.' : 'Ditandai unggulan.')}
                  >
                    ★
                  </button>
                  {img.source_url && (
                    <a href={img.source_url} target="_blank" rel="noreferrer" aria-label="Buka post"><IconExternal /></a>
                  )}
                  <button
                    type="button"
                    className="danger"
                    disabled={!!busyId}
                    aria-label="Hapus desain"
                    onClick={() => confirm('Hapus desain ini?') && act(img.id, () => deleteProjectImage(img.id), 'Desain dihapus.')}
                  >
                    <IconTrash />
                  </button>
                </span>
              </div>
            </figure>
          )}
        />
      )}

      <Uploader
        folder={`projects/${projectId}`}
        kind="image"
        multiple
        max={60}
        label="Unggah file desain"
        hint="Punya file ekspor aslinya? Unggah langsung, hasilnya lebih tajam dari gambar Instagram. Maks. 60 sekali unggah."
        onUploaded={({ path, width, height }) => addProjectImage(projectId, path, width, height)}
      />
    </div>
  );
}
