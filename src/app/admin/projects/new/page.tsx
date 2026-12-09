import type { Metadata } from 'next';
import Link from 'next/link';
import { ProjectForm } from '@/components/admin/ProjectForm';
import { requireAdmin } from '@/lib/auth';
import type { Category } from '@/lib/types';

export const metadata: Metadata = { title: 'Proyek baru' };

export default async function NewProjectPage() {
  const { db } = await requireAdmin();
  const [{ data: categories }, { data: all }] = await Promise.all([
    db.from('v2_categories').select('*').order('sort'),
    db.from('v2_projects').select('sort, title').order('sort'),
  ]);
  const used = (all ?? []).map((p) => ({ sort: p.sort as number, title: (p.title as { id: string }).id }));

  return (
    <>
      <div className="adm-head">
        <div>
          <p className="adm-crumb"><Link href="/admin/projects">Proyek</Link> /</p>
          <h1>Proyek baru</h1>
          <p>Gambar bisa ditambahkan setelah proyek dibuat.</p>
        </div>
      </div>
      <ProjectForm categories={(categories ?? []) as Category[]} nextSort={(used.at(-1)?.sort ?? 0) + 10} usedSorts={used} />
    </>
  );
}
