'use client';

import { useState, useTransition } from 'react';
import { addProjectImage, deleteProjectImage, reorderProjectImages } from '@/app/admin/actions';
import type { ProjectImage } from '@/lib/types';
import { toast } from '@/lib/toast';
import { IconTrash } from './icons';
import { Sortable } from './Sortable';
import { Uploader } from './Uploader';

type Image = ProjectImage & { url: string };

export function ProjectImages({ projectId, images }: { projectId: string; images: Image[] }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, start] = useTransition();

  const remove = (id: string) => {
    if (!confirm('Hapus gambar ini?')) return;
    setBusyId(id);
    start(async () => {
      try {
        await deleteProjectImage(id);
        toast('Gambar dihapus.');
      } catch {
        toast('Gagal menghapus gambar.', 'err');
      } finally {
        setBusyId(null);
      }
    });
  };

  return (
    <div className="images-manager">
      {images.length > 1 && <p className="sort-hint">Tahan lalu geser gambar untuk mengubah urutan. Gambar pertama jadi sampul.</p>}
      {images.length > 0 && (
        <Sortable
          className="media-grid"
          items={images}
          keyOf={(img) => img.id}
          disabled={!!busyId}
          onSave={(ids) => reorderProjectImages(projectId, ids)}
          render={(img, i) => (
            <figure className={`media-item${busyId === img.id ? ' is-busy' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" loading="lazy" draggable={false} />
              {i === 0 && <span className="media-tag">Sampul</span>}
              {busyId === img.id && <span className="media-wait"><span className="spin" /></span>}
              <div className="bar">
                <span className="data">#{i + 1}</span>
                <span className="bar-actions">
                  <button type="button" className="danger" disabled={!!busyId} aria-label="Hapus gambar" onClick={() => remove(img.id)}>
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
        label="Tambah gambar"
        hint="Seret ke sini atau klik. Otomatis dikompres jadi WebP ≤100 KB. Gambar pertama jadi sampul."
        onUploaded={({ path, width, height }) => addProjectImage(projectId, path, width, height)}
      />
    </div>
  );
}
