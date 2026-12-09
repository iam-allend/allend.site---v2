'use server';

// All admin writes. Each action re-checks the session (requireAdmin), validates with
// the shared zod schemas, writes through RLS, then refreshes cached public content.

import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { CONTENT_TAG } from '@/lib/content';
import { dbError, formObject, invalidState, type FormState } from '@/lib/forms';
import {
  educationSchema, experienceSchema, profileSchema, projectSchema, skillGroupSchema,
} from '@/lib/validation';
import { MEDIA_BUCKET, MEDIA_ROOT } from '@/lib/format';
import { fetchInstagramPreview, instagramCode, instagramDate, instagramUrl } from '@/lib/instagram';
import { z } from 'zod';

type Db = Awaited<ReturnType<typeof requireAdmin>>['db'];

/** Deletes v2 uploads only; migrated v1 files (other bucket or outside v2/) are left alone. */
async function removeOwnFiles(db: Db, files: { bucket: string; path: string }[]) {
  const own = files.filter((f) => f.bucket === MEDIA_BUCKET && f.path.startsWith(`${MEDIA_ROOT}/`)).map((f) => f.path);
  if (own.length) await db.storage.from(MEDIA_BUCKET).remove(own);
}

/** Image rows → file list including the grid thumbnail of feed images. */
const withThumbs = (rows: { bucket: string; path: string; thumb_path?: string | null }[]) =>
  rows.flatMap((r) => [{ bucket: r.bucket, path: r.path }, ...(r.thumb_path ? [{ bucket: r.bucket, path: r.thumb_path }] : [])]);

function published() {
  revalidateTag(CONTENT_TAG);
  revalidatePath('/admin', 'layout');
}

/** Drops the public page cache so changes made outside the admin (scripts, SQL) show at once. */
export async function refreshSite() {
  await requireAdmin();
  published();
}

/* ---------- projects ---------- */

export async function saveProject(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireAdmin();
  const parsed = projectSchema.safeParse(formObject(form, ['featured']));
  if (!parsed.success) return invalidState(parsed.error);

  // Each project keeps its own order number (the form checks too; this guards stale pages).
  let clash = db.from('v2_projects').select('title').eq('sort', parsed.data.sort).limit(1);
  if (id) clash = clash.neq('id', id);
  const { data: taken } = await clash.maybeSingle();
  if (taken) return { error: `Urutan ${parsed.data.sort} sudah dipakai “${(taken.title as { id: string }).id}”.`, invalid: ['sort'] };

  if (id) {
    const { error } = await db.from('v2_projects').update(parsed.data).eq('id', id);
    if (error) return dbError(error.message);
    published();
    return { ok: 'Proyek tersimpan.' };
  }

  const { data, error } = await db.from('v2_projects').insert(parsed.data).select('id').single();
  if (error) return dbError(error.message);
  published();
  redirect(`/admin/projects/${data.id}?toast=created`);
}

export async function deleteProject(id: string) {
  const { db } = await requireAdmin();
  const { data: images } = await db.from('v2_project_images').select('bucket, path, thumb_path').eq('project_id', id);
  await removeOwnFiles(db, withThumbs(images ?? []));
  await db.from('v2_projects').delete().eq('id', id);
  published();
  redirect('/admin/projects?toast=deleted');
}

export async function addProjectImage(projectId: string, path: string, width: number, height: number) {
  const { db } = await requireAdmin();
  if (!path.startsWith(`${MEDIA_ROOT}/projects/${projectId}/`)) throw new Error('Unexpected upload path');
  const { count } = await db.from('v2_project_images').select('id', { count: 'exact', head: true }).eq('project_id', projectId);
  await db.from('v2_project_images').insert({ project_id: projectId, path, width, height, sort: count ?? 0 });
  published();
}

export async function deleteProjectImage(imageId: string) {
  const { db } = await requireAdmin();
  const { data } = await db.from('v2_project_images').delete().eq('id', imageId).select('bucket, path, thumb_path').single();
  await removeOwnFiles(db, data ? withThumbs([data]) : []);
  published();
}

/** Saves a dragged order: `ids` is the project's full image list, first to last. */
export async function reorderProjectImages(projectId: string, ids: string[]) {
  const { db } = await requireAdmin();
  const { data: images } = await db.from('v2_project_images').select('id, sort').eq('project_id', projectId);
  if (!images || images.length !== ids.length) throw new Error('Daftar gambar berubah, muat ulang halaman.');
  const current = new Map(images.map((i) => [i.id, i.sort]));
  if (ids.some((id) => !current.has(id))) throw new Error('Gambar tidak dikenal');
  const changed = ids.map((id, sort) => ({ id, sort })).filter(({ id, sort }) => current.get(id) !== sort);
  for (let i = 0; i < changed.length; i += 20) {
    const results = await Promise.all(changed.slice(i, i + 20).map(({ id, sort }) => db.from('v2_project_images').update({ sort }).eq('id', id)));
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(failed.error.message);
  }
  published();
}

export async function setImageFeatured(imageId: string, featured: boolean) {
  const { db } = await requireAdmin();
  const { error } = await db.from('v2_project_images').update({ featured }).eq('id', imageId);
  if (error) throw new Error(error.message);
  published();
}

/* ---------- feed collections ---------- */

export type PreviewResult =
  | { ok: true; source: string; code: string; postedOn: string | null; caption: string | null; type: string; data: string }
  | { ok: false; error: string };

/** Fetches one Instagram post's image for the browser to compress and upload (base64, no storage yet). */
export async function instagramPreview(url: string): Promise<PreviewResult> {
  await requireAdmin();
  const code = instagramCode(url);
  if (!code) return { ok: false, error: 'bukan link post Instagram' };
  try {
    const { image, type, caption } = await fetchInstagramPreview(code);
    return { ok: true, source: instagramUrl(code), code, postedOn: instagramDate(code), caption, type, data: Buffer.from(image).toString('base64') };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'gagal' };
  }
}

const feedImageSchema = z.object({
  path: z.string().max(300),
  thumb_path: z.string().max(300).nullable(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  source_url: z.string().regex(/^https:\/\/\S+$/).max(500).nullable(),
  posted_on: z.iso.date().nullable(),
  caption: z.string().max(2200).nullable(),
});

/** Records an uploaded feed image (full + thumbnail). Returns 'duplicate' if the post is already in. */
export async function addFeedImage(projectId: string, input: z.input<typeof feedImageSchema>): Promise<'ok' | 'duplicate'> {
  const { db } = await requireAdmin();
  const img = feedImageSchema.parse(input);
  const prefix = `${MEDIA_ROOT}/projects/${projectId}/`;
  if (!img.path.startsWith(prefix) || (img.thumb_path && !img.thumb_path.startsWith(prefix))) throw new Error('Unexpected upload path');
  const { data: last } = await db.from('v2_project_images').select('sort').eq('project_id', projectId).order('sort', { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from('v2_project_images').insert({
    project_id: projectId,
    path: img.path,
    thumb_path: img.thumb_path,
    width: img.width,
    height: img.height,
    source_url: img.source_url,
    posted_on: img.posted_on,
    alt: img.caption ? { id: img.caption, en: img.caption } : null,
    sort: (last?.sort ?? -1) + 1,
  });
  if (error?.code === '23505') {
    await removeOwnFiles(db, withThumbs([{ bucket: MEDIA_BUCKET, path: img.path, thumb_path: img.thumb_path }]));
    return 'duplicate';
  }
  if (error) throw new Error(error.message);
  published();
  return 'ok';
}

/** Newest post first; images without a date keep their relative order at the end. */
export async function sortFeedByDate(projectId: string) {
  const { db } = await requireAdmin();
  const { data } = await db.from('v2_project_images').select('id, sort, posted_on').eq('project_id', projectId).order('sort');
  if (!data) return;
  const ids = [...data]
    .sort((a, b) => (a.posted_on && b.posted_on ? b.posted_on.localeCompare(a.posted_on) : a.posted_on ? -1 : b.posted_on ? 1 : a.sort - b.sort))
    .map((i) => i.id);
  await reorderProjectImages(projectId, ids);
}

/* ---------- experience & education ---------- */

export async function saveExperience(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireAdmin();
  const parsed = experienceSchema.safeParse(formObject(form, ['on_home']));
  if (!parsed.success) return invalidState(parsed.error);
  const { error } = id
    ? await db.from('v2_experiences').update(parsed.data).eq('id', id)
    : await db.from('v2_experiences').insert(parsed.data);
  if (error) return dbError(error.message);
  published();
  redirect('/admin/history?toast=saved');
}

export async function deleteExperience(id: string) {
  const { db } = await requireAdmin();
  await db.from('v2_experiences').delete().eq('id', id);
  published();
}

export async function saveEducation(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireAdmin();
  const parsed = educationSchema.safeParse(formObject(form));
  if (!parsed.success) return invalidState(parsed.error);
  const { error } = id
    ? await db.from('v2_education').update(parsed.data).eq('id', id)
    : await db.from('v2_education').insert(parsed.data);
  if (error) return dbError(error.message);
  published();
  redirect('/admin/history?toast=saved');
}

export async function deleteEducation(id: string) {
  const { db } = await requireAdmin();
  await db.from('v2_education').delete().eq('id', id);
  published();
}

/* ---------- skills ---------- */

export async function saveSkillGroup(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireAdmin();
  const parsed = skillGroupSchema.safeParse(formObject(form));
  if (!parsed.success) return invalidState(parsed.error);
  const { skills, ...group } = parsed.data;

  let groupId = id;
  if (groupId) {
    const { error } = await db.from('v2_skill_groups').update(group).eq('id', groupId);
    if (error) return dbError(error.message);
  } else {
    const { data, error } = await db.from('v2_skill_groups').insert(group).select('id').single();
    if (error) return dbError(error.message);
    groupId = data.id;
  }

  // The textarea is the source of truth for the group's skills.
  await db.from('v2_skills').delete().eq('group_id', groupId);
  if (skills.length) {
    const { error } = await db.from('v2_skills').insert(skills.map((name, sort) => ({ group_id: groupId, name, sort })));
    if (error) return dbError(error.message);
  }
  published();
  return id ? { ok: 'Grup tersimpan.' } : redirect('/admin/skills?toast=created');
}

export async function deleteSkillGroup(id: string) {
  const { db } = await requireAdmin();
  await db.from('v2_skill_groups').delete().eq('id', id);
  published();
}

/* ---------- messages ---------- */

export async function setMessageRead(id: string, read: boolean) {
  const { db } = await requireAdmin();
  await db.from('v2_messages').update({ read_at: read ? new Date().toISOString() : null }).eq('id', id);
  revalidatePath('/admin', 'layout');
}

export async function setMessageArchived(id: string, archived: boolean) {
  const { db } = await requireAdmin();
  const now = new Date().toISOString();
  await db.from('v2_messages').update(archived ? { archived_at: now, read_at: now } : { archived_at: null }).eq('id', id);
  revalidatePath('/admin', 'layout');
}

export async function deleteMessage(id: string) {
  const { db } = await requireAdmin();
  await db.from('v2_messages').delete().eq('id', id);
  revalidatePath('/admin', 'layout');
}

/* ---------- profile ---------- */

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  const { db } = await requireAdmin();
  const parsed = profileSchema.safeParse(formObject(form, ['available']));
  if (!parsed.success) return invalidState(parsed.error);
  const { github, linkedin, instagram, ...profile } = parsed.data;
  const socials = Object.fromEntries(Object.entries({ github, linkedin, instagram }).filter(([, v]) => v));
  const { error } = await db.from('v2_profile').update({ ...profile, socials }).eq('id', 1);
  if (error) return dbError(error.message);
  published();
  return { ok: 'Profil tersimpan.' };
}

/** Points the profile at a newly uploaded avatar or CV and removes the old file. */
export async function setProfileFile(field: 'avatar_path' | 'cv_path', path: string | null) {
  const { db } = await requireAdmin();
  const prefix = `${MEDIA_ROOT}/${field === 'cv_path' ? 'cv' : 'avatar'}/`;
  if (path && !path.startsWith(prefix)) throw new Error('Unexpected upload path');
  const { data: current } = await db.from('v2_profile').select(field).eq('id', 1).single<Record<typeof field, string | null>>();
  await db.from('v2_profile').update({ [field]: path }).eq('id', 1);
  const old = current?.[field];
  if (old && old !== path) await removeOwnFiles(db, [{ bucket: MEDIA_BUCKET, path: old }]);
  published();
}
