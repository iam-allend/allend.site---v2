import type { Metadata } from 'next';
import { PrintButton } from '@/components/admin/PrintButton';
import { emphasise } from '@/components/site/emphasis';
import { requireAdmin } from '@/lib/auth';
import { getEducation, getExperiences, getProfile, getSkillGroups } from '@/lib/content';
import { mediaUrl, period } from '@/lib/format';
import { translator, type I18n, type Lang } from '@/lib/i18n';
import type { Category, Project, ProjectImage } from '@/lib/types';

// Printable portfolio: pick projects, preview them as A4 pages, print to PDF from the browser.
// The options live in the URL (a GET form), so a setup can be bookmarked and reprinted.

export async function generateMetadata(): Promise<Metadata> {
  const profile = await getProfile();
  return { title: { absolute: `Portofolio ${profile.full_name}` } };
}

type Search = { lang?: string; p?: string | string[]; sel?: string; img?: string; max?: string; cv?: string };

const L = {
  role: { id: 'Peran', en: 'Role' },
  period: { id: 'Periode', en: 'Period' },
  scope: { id: 'Lingkup', en: 'Scope' },
  client: { id: 'Klien', en: 'Client' },
  team: { id: 'Tim', en: 'Team' },
  experience: { id: 'Pengalaman', en: 'Experience' },
  education: { id: 'Pendidikan', en: 'Education' },
  skills: { id: 'Keahlian', en: 'Skills' },
  contents: { id: 'Isi portofolio', en: 'In this portfolio' },
  work: { id: 'Yang saya kerjakan', en: 'What I did' },
  designs: { id: 'desain', en: 'designs' },
  of: { id: 'dari', en: 'of' },
  more: { id: 'Selengkapnya di', en: 'More at' },
} satisfies Record<string, I18n>;

const MAX_OPTIONS = ['6', '9', '12', '18', 'all'] as const;
const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** Images printed for a project: design work shows a grid (★ picks first), others up to three. */
function pickImages(p: Project, mode: string, max: number): ProjectImage[] {
  const all = [...p.images].sort((a, b) => a.sort - b.sort);
  if (p.category !== 'design') return all.slice(0, 3);
  const starred = all.filter((i) => i.featured);
  const pool = mode === 'featured' && starred.length > 0 ? starred : all;
  return pool.slice(0, max);
}

export default async function PrintPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { db } = await requireAdmin();
  const q = await searchParams;
  const lang: Lang = q.lang === 'en' ? 'en' : 'id';
  const t = translator(lang);
  const imgMode = q.img === 'all' ? 'all' : 'featured';
  const maxKey = MAX_OPTIONS.find((m) => m === q.max) ?? '9';
  const max = maxKey === 'all' ? Infinity : Number(maxKey);
  const withCv = q.cv !== '0';

  const [{ data: rows }, { data: cats }, profile, experiences, education, skillGroups] = await Promise.all([
    db
      .from('v2_projects')
      .select('*, images:v2_project_images(id, bucket, path, width, height, alt, sort, featured, posted_on, source_url)')
      .order('sort')
      .order('sort', { referencedTable: 'images' }),
    db.from('v2_categories').select('slug, name, sort').order('sort'),
    getProfile(),
    getExperiences(false),
    getEducation(),
    getSkillGroups(),
  ]);
  const projects = (rows ?? []) as (Project & { status: string })[];
  const categories = (cats ?? []) as Category[];
  const catName = (slug: string) => t(categories.find((c) => c.slug === slug)?.name) || slug;

  // Without a saved choice: featured projects plus every design collection.
  const picked = q.sel
    ? new Set([q.p ?? []].flat())
    : new Set(projects.filter((p) => p.status === 'published' && (p.featured || p.category === 'design')).map((p) => p.id));
  const chosen = projects.filter((p) => picked.has(p.id));

  const socials = Object.values(profile.socials ?? {}).filter((s): s is string => Boolean(s));
  const contacts = [profile.email, profile.location, 'allend.site', ...socials.map(bare)].filter(Boolean);
  const about = (t(profile.about) || t(profile.intro)).split(/\n+/).filter(Boolean);
  const skills = skillGroups.map((g) => ({ title: t(g.title), names: g.skills.map((s) => t(s.name).replace(/^\*(.+)\*$/, '$1')) }));
  const day = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  return (
    <>
      <div className="adm-head pr-controls-head">
        <div>
          <h1>Cetak portofolio</h1>
          <p>Pilih isi, lalu cetak dan pilih “Simpan sebagai PDF”. Gunakan ukuran A4, margin default, dan aktifkan “Grafis latar”.</p>
        </div>
        <PrintButton />
      </div>

      <form className="pr-controls" method="get">
        <input type="hidden" name="sel" value="1" />
        <div className="pr-opts">
          <label className="f">
            <span>Bahasa</span>
            <select name="lang" defaultValue={lang}>
              <option value="id">Indonesia</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="f">
            <span>Halaman profil & CV</span>
            <select name="cv" defaultValue={withCv ? '1' : '0'}>
              <option value="1">Sertakan</option>
              <option value="0">Tanpa</option>
            </select>
          </label>
          <label className="f">
            <span>Gambar desain</span>
            <select name="img" defaultValue={imgMode}>
              <option value="featured">Unggulan ★ saja (kalau ada)</option>
              <option value="all">Semua, sesuai urutan</option>
            </select>
          </label>
          <label className="f">
            <span>Maks. gambar per koleksi</span>
            <select name="max" defaultValue={maxKey}>
              {MAX_OPTIONS.map((m) => <option key={m} value={m}>{m === 'all' ? 'Semua' : m}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="pr-pick">
          <legend>Proyek ({chosen.length} dipilih)</legend>
          {projects.map((p) => {
            const stars = p.images.filter((i) => i.featured).length;
            return (
              <label key={p.id}>
                <input type="checkbox" name="p" value={p.id} defaultChecked={picked.has(p.id)} />
                <span className="name">{t(p.title)}</span>
                <span className="meta">
                  {catName(p.category)} · {p.images.length} gambar{stars ? ` · ${stars}★` : ''}
                  {p.status !== 'published' ? ' · draf' : ''}
                </span>
              </label>
            );
          })}
        </fieldset>
        <button type="submit" className="btn ghost">Perbarui pratinjau</button>
      </form>

      <article className="pr-doc" lang={lang}>
        {withCv && (
          <section className="pr-sheet pr-cover">
            <header className="pr-hero">
              <p className="pr-eyebrow">Portfolio · {new Date().getFullYear()}</p>
              <h1>{profile.full_name}</h1>
              <p className="pr-headline">{t(profile.headline)}</p>
              <p className="pr-contacts">{contacts.map((c) => <span key={c}>{c}</span>)}</p>
            </header>
            {about.length > 0 && <div className="pr-about">{about.slice(0, 3).map((a) => <p key={a}>{emphasise(a)}</p>)}</div>}

            <div className="pr-cols">
              <div>
                <h2 className="pr-h">{t(L.experience)}</h2>
                <ol className="pr-timeline">
                  {experiences.map((e) => {
                    const span = period(e.started_on, e.ended_on, lang);
                    return (
                      <li key={e.id}>
                        <p className="when">{span.from} – {span.to}</p>
                        <p className="what"><strong>{t(e.role)}</strong> · {e.organization}</p>
                        {e.summary && <p className="desc">{emphasise(t(e.summary))}</p>}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <div>
                {education.length > 0 && (
                  <>
                    <h2 className="pr-h">{t(L.education)}</h2>
                    <ol className="pr-timeline">
                      {education.map((e) => {
                        const span = period(e.started_on, e.ended_on, lang);
                        return (
                          <li key={e.id}>
                            <p className="when">{span.from} – {span.to}</p>
                            <p className="what"><strong>{t(e.program)}</strong> · {e.institution}</p>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                )}
                {skills.length > 0 && (
                  <>
                    <h2 className="pr-h">{t(L.skills)}</h2>
                    <dl className="pr-skills">
                      {skills.map((g) => (
                        <div key={g.title}><dt>{g.title}</dt><dd>{g.names.join(', ')}</dd></div>
                      ))}
                    </dl>
                  </>
                )}
                {chosen.length > 0 && (
                  <>
                    <h2 className="pr-h">{t(L.contents)}</h2>
                    <ol className="pr-index">
                      {chosen.map((p) => <li key={p.id}><span>{t(p.title)}</span><span>{catName(p.category)}</span></li>)}
                    </ol>
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {chosen.map((p) => {
          const images = pickImages(p, imgMode, max);
          const design = p.category === 'design';
          const facts = [
            { label: t(L.client), value: t(p.client) },
            { label: t(L.role), value: t(p.role) },
            { label: t(L.period), value: t(p.period) || (p.year ?? '') },
            { label: t(L.scope), value: t(p.scope) },
          ].filter((f) => f.value);
          const text = t(p.overview) || t(p.summary);
          const highlights = p.highlights.map((h) => t(h)).filter(Boolean);
          return (
            <section key={p.id} className={`pr-sheet pr-project${design ? ' is-design' : ''}`}>
              <header className="pr-phead">
                <p className="pr-eyebrow">
                  {catName(p.category)}
                  {p.year ? ` · ${p.year}` : ''}
                  {design && p.images.length > images.length ? ` · ${images.length} ${t(L.of)} ${p.images.length} ${t(L.designs)}` : ''}
                </p>
                <h2>{t(p.title)}</h2>
                {t(p.summary) && t(p.summary) !== text && <p className="pr-summary">{t(p.summary)}</p>}
              </header>
              {facts.length > 0 && (
                <dl className="pr-facts">
                  {facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
                </dl>
              )}
              {text && <p className="pr-text">{emphasise(text)}</p>}

              {!design && images.length > 0 && (
                <div className={`pr-shots n${images.length}`}>
                  {images.map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={img.id} src={mediaUrl(img.path, img.bucket)} alt={t(img.alt)} />
                  ))}
                </div>
              )}

              {highlights.length > 0 && (
                <div className="pr-points">
                  <h3 className="pr-h">{t(L.work)}</h3>
                  <ul>{highlights.map((h) => <li key={h}>{emphasise(h)}</li>)}</ul>
                </div>
              )}

              {design && images.length > 0 && (
                <div className="pr-grid">
                  {images.map((img) => (
                    <figure key={img.id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaUrl(img.path, img.bucket)} alt="" />
                      {img.posted_on && <figcaption>{day.format(new Date(img.posted_on))}</figcaption>}
                    </figure>
                  ))}
                </div>
              )}

              {p.links.length > 0 && (
                <p className="pr-links">
                  {t(L.more)}{' '}
                  {p.links.map((x) => <span key={x.url}>{bare(x.url)}</span>)}
                </p>
              )}
            </section>
          );
        })}
      </article>
    </>
  );
}
