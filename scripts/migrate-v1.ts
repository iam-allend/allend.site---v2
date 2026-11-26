// One-off: move portfolio projects (text + images) from the v1 tables into v2.
//
//   npx tsx --env-file=.env.local scripts/migrate-v1.ts           dry run: prints the plan, writes nothing
//   npx tsx --env-file=.env.local scripts/migrate-v1.ts --apply   writes to v2 tables + storage
//
// v1 text is single-language; the bilingual copy below was written from it.
// Matched v2 projects only get fields that are still empty (never overwritten), links that are
// missing, and images when they have none. Images are re-encoded to WebP ≤ 100 KB and uploaded to
// uploads/v2/projects/<id>/v1-<v1 image id>.webp, so re-running skips what is already there.
// v1 tables and the project-images bucket are left untouched.

import sharp from 'sharp';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const APPLY = process.argv.includes('--apply');
const MAX_BYTES = 100 * 1024;

type I18n = { id: string; en: string };
type Link = { kind: 'live' | 'repo' | 'other'; label: string | null; url: string };
type Content = {
  v1: string; // v1 slug
  v2?: string; // existing v2 slug to merge into
  slug: string;
  category: 'web' | 'design' | 'it' | 'other';
  featured: boolean;
  sort: number;
  year: string;
  title: I18n;
  client: I18n;
  summary: I18n;
  overview: I18n;
  scope: I18n;
  role: I18n;
  period: I18n;
  highlights: I18n[];
  links: Link[];
  images: boolean; // migrate v1 images
};

const t = (id: string, en: string): I18n => ({ id, en });
const personal = t('Proyek pribadi', 'Personal project');
const fullstack = t('Full-stack developer', 'Full-stack developer');

const CONTENT: Content[] = [
  {
    v1: 'echo-arena-interactive-learning-solution', slug: 'echo-arena', category: 'web', featured: true, sort: 12, year: '2026',
    title: t('EchoArena', 'EchoArena'),
    client: personal,
    summary: t('Platform kuis edukatif dengan jawaban suara', 'Educational quiz platform with voice answers'),
    overview: t(
      'Platform kuis edukatif berbasis web untuk siswa SD hingga SMA. Pemain menjawab lewat mikrofon, lalu speech recognition memvalidasi jawaban secara real-time tanpa mengetik. Ada mode Solo dengan materi bacaan bertahap sebelum soal terbuka, dan mode Multiplayer berbasis room untuk 2–8 pemain.',
      'A web-based educational quiz platform for primary to high school students. Players answer through the microphone and speech recognition validates the answer in real time, no typing needed. Solo mode gates questions behind step-by-step reading material; Multiplayer mode runs room-based matches for 2–8 players.',
    ),
    scope: t('Kuis solo & multiplayer, gamifikasi, dashboard multi-peran', 'Solo & multiplayer quizzes, gamification, multi-role dashboards'),
    role: fullstack,
    period: t('Jan – Apr 2026', 'Jan – Apr 2026'),
    highlights: [
      t('Jawaban suara dengan Web Speech API, termasuk penanganan noise, timeout, dan bahasa', 'Voice answers with the Web Speech API, handling noise, timeouts and language'),
      t('Gamifikasi dari nol: koin berbasis kecepatan, XP dan level, leaderboard global, streak, riwayat sesi', 'Gamification from scratch: speed-based coins, XP and levels, global leaderboard, streaks, session history'),
      t('Tiga tipe akun: pengguna terdaftar, tamu 7 hari lewat middleware berbasis cookie, serta admin dan kontributor dengan RBAC', 'Three account types: registered users, 7-day guests via cookie-based middleware, and RBAC for admins and contributors'),
      t('Design system dan animasi ditulis manual tanpa component library', 'Hand-written design system and animations, no component library'),
      t('Next.js 15, TypeScript, Supabase, Tailwind CSS', 'Next.js 15, TypeScript, Supabase, Tailwind CSS'),
    ],
    links: [
      { kind: 'live', label: null, url: 'https://echo-arena.vercel.app' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/EchoArena' },
    ],
    images: true,
  },
  {
    v1: 'lovye-digital-emotional-greeting', slug: 'lovye', category: 'web', featured: true, sort: 14, year: '2026',
    title: t('Lovye', 'Lovye'),
    client: personal,
    summary: t('Platform ucapan digital interaktif', 'Interactive digital greeting platform'),
    overview: t(
      'Platform web untuk membuat halaman ucapan digital interaktif: ulang tahun, anniversary, confess, dan lainnya. Setiap template tersusun dari scene modular yang bisa dikustomisasi tanpa mengubah kode, dengan editor live preview dan halaman publik yang dioptimalkan untuk ponsel.',
      'A web platform for building interactive digital greeting pages: birthdays, anniversaries, confessions and more. Every template is a set of modular scenes that can be customised without touching code, with a live-preview editor and mobile-first public pages.',
    ),
    scope: t('Editor template, halaman publik, akun pengguna', 'Template editor, public pages, user accounts'),
    role: fullstack,
    period: t('Mei – Agu 2026', 'May – Aug 2026'),
    highlights: [
      t('Arsitektur template berbasis scene; konten dinamis disimpan sebagai JSONB, tanpa migrasi skema', 'Scene-based template architecture; dynamic content stored as JSONB, no schema migrations'),
      t('Editor real-time dengan Zustand dan live preview transisi scene memakai Framer Motion', 'Real-time editor with Zustand and a live preview of scene transitions using Framer Motion'),
      t('Kustomisasi global: tema warna, font, latar animasi, dan musik', 'Global customisation: colour theme, fonts, animated backgrounds and music'),
      t('Halaman publik /u/[username]/[slug] dengan metadata SEO otomatis, navigasi swipe, dan auto-play', 'Public pages at /u/[username]/[slug] with automatic SEO metadata, swipe navigation and auto-play'),
      t('Next.js 16, TypeScript, Supabase (Auth, Storage, RLS), Tailwind CSS', 'Next.js 16, TypeScript, Supabase (Auth, Storage, RLS), Tailwind CSS'),
    ],
    links: [
      { kind: 'live', label: null, url: 'https://lovye.vercel.app' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/Lovye' },
    ],
    images: true,
  },
  {
    v1: 'sky-cafe-kebab-japan', slug: 'sky-cafe-kebab', category: 'web', featured: false, sort: 42, year: '2026',
    title: t('Sky Cafe Kebab Japan', 'Sky Cafe Kebab Japan'),
    client: t('Restoran kebab halal di Jepang', 'Halal kebab restaurant in Japan'),
    summary: t('Company profile & CMS restoran', 'Restaurant website & CMS'),
    overview: t(
      'Website company profile untuk restoran kebab Turki halal di Jepang, memadukan estetika minimalis Jepang dengan nuansa hangat Timur Tengah. Semua konten dinamis dan dikelola lewat CMS admin, dari menu dan banner promo sampai reservasi pelanggan.',
      'A company website for a halal Turkish kebab restaurant in Japan, blending minimalist Japanese style with warm Middle Eastern tones. All content is dynamic and managed through an admin CMS, from menus and promo banners to customer reservations.',
    ),
    scope: t('Situs publik, reservasi meja, CMS admin', 'Public site, table reservations, admin CMS'),
    role: fullstack,
    period: t('Mar 2026', 'Mar 2026'),
    highlights: [
      t('Hero parallax, menu dengan filter kategori real-time, slider promo, testimoni, dan galeri', 'Parallax hero, menu with real-time category filter, promo slider, testimonials and gallery'),
      t('Form reservasi meja, form kontak, dan tombol WhatsApp', 'Table reservation form, contact form and WhatsApp button'),
      t('CMS admin: menu, galeri, testimoni, banner, pesan, reservasi, dan dashboard statistik', 'Admin CMS: menu, gallery, testimonials, banners, messages, reservations and a stats dashboard'),
      t('SEO, mobile-first, deploy di Vercel; Next.js 14, Framer Motion, Supabase', 'SEO, mobile-first, deployed on Vercel; Next.js 14, Framer Motion, Supabase'),
    ],
    links: [
      { kind: 'live', label: null, url: 'https://skycafe-kebab.vercel.app' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/skycafe-kebab' },
    ],
    images: true,
  },
  {
    v1: 'iphone-service-solution-sistem-manajemen-service-inventory', v2: 'servis', slug: 'servis', category: 'web', featured: true, sort: 20, year: '2026',
    title: t('Sistem Manajemen Servis', 'Service Management System'),
    client: t('iPhone Service Solution', 'iPhone Service Solution'),
    summary: t('Pencatatan & pelacakan servis perangkat', 'Device service tracking'),
    overview: t(
      'Platform manajemen berbasis web untuk bisnis perbaikan iPhone. Seluruh siklus servis tercatat digital: penerimaan unit, pengerjaan oleh teknisi, sampai unit diambil pelanggan, lengkap dengan dokumentasinya.',
      'A web-based management platform for an iPhone repair business. The whole service cycle is digital: intake, technician work, and customer pick-up, all documented.',
    ),
    scope: t('Nota servis, status, inventaris sparepart, laporan', 'Service tickets, status, spare-part inventory, reports'),
    role: fullstack,
    period: t('Jun 2026', 'Jun 2026'),
    highlights: [
      t('Nota servis bernomor otomatis dan pelacakan status: pengecekan, proses, selesai, diambil', 'Auto-numbered service tickets and status tracking: checking, in progress, done, picked up'),
      t('Inventaris sparepart terintegrasi, diskon per item, garansi, dan checklist kondisi unit', 'Integrated spare-part inventory, per-item discounts, warranties and device condition checklists'),
      t('Notifikasi WhatsApp otomatis lewat Fonnte API dan nota PDF berlogo', 'Automatic WhatsApp notifications via the Fonnte API and branded PDF tickets'),
      t('Multi-peran (Admin, Super Admin, Teknisi) dengan laporan harian, periodik, dan pengeluaran', 'Multi-role (Admin, Super Admin, Technician) with daily, periodic and expense reports'),
    ],
    links: [
      { kind: 'live', label: null, url: 'https://www.iphoneservicesolution.xyz' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/ISS-Management-Service---Stok---Keuangan-' },
    ],
    images: true,
  },
  {
    v1: 'iphone-service-solution-social-media-design', v2: 'iss-content', slug: 'iss-content', category: 'design', featured: false, sort: 60, year: '2023–',
    title: t('Konten iPhone Service Solution', 'iPhone Service Solution content'),
    client: t('iPhone Service Solution', 'iPhone Service Solution'),
    summary: t('Feed, materi promosi & reels', 'Feeds, promo material & reels'),
    overview: t(
      'Materi promosi media sosial untuk iPhone Service Solution: feed, poster, banner, brosur, iklan, dan daftar harga, plus video reels untuk Instagram dan TikTok.',
      'Social media promotion for iPhone Service Solution: feeds, posters, banners, brochures, ads and price lists, plus video reels for Instagram and TikTok.',
    ),
    scope: t('Feed, reels, poster, brosur, daftar harga', 'Feeds, reels, posters, brochures, price lists'),
    role: t('Desainer grafis & content creator', 'Graphic designer & content creator'),
    period: t('Jul 2023 – sekarang', 'Jul 2023 – present'),
    highlights: [
      t('350+ desain feed dan 350+ video reels untuk Instagram dan TikTok', '350+ feed designs and 350+ video reels for Instagram and TikTok'),
      t('Ikut mendorong pertumbuhan akun dan pendapatan sekitar 150% dalam 1,5 tahun', 'Helped grow the account and revenue by about 150% within 1.5 years'),
      t('Adobe Illustrator dan Photoshop', 'Adobe Illustrator and Photoshop'),
    ],
    links: [{ kind: 'other', label: 'Instagram', url: 'https://www.instagram.com/iphoneservice_solution/' }],
    images: true,
  },
  {
    v1: 'ritecs-website-full-stack-research-community-platform', v2: 'ritecs', slug: 'ritecs', category: 'web', featured: true, sort: 10, year: '2025',
    title: t('Ritecs.org', 'Ritecs.org'),
    client: t('RITECS', 'RITECS'),
    summary: t('Platform penerbitan buku & jurnal', 'Book & journal publishing platform'),
    overview: t('', ''),
    scope: t('Publikasi jurnal & buku, keanggotaan, pembayaran, awarding', 'Journal & book publishing, membership, payments, awards'),
    role: t('Backend developer', 'Backend developer'),
    period: t('Jul – Des 2025', 'Jul – Dec 2025'),
    highlights: [
      t('Arsitektur database 14 tabel + 4 pivot dan 50+ endpoint REST API', 'Database design with 14 tables + 4 pivots and 50+ REST API endpoints'),
      t('Autentikasi register dengan OTP dan Google OAuth, plus RBAC untuk admin', 'Sign-up with OTP verification and Google OAuth, plus RBAC for admins'),
      t('Alur keanggotaan end-to-end: registrasi, bukti bayar, verifikasi admin, aktivasi 1 tahun', 'End-to-end membership: sign-up, payment proof, admin verification, one-year activation'),
      t('Soft delete pada tabel pivot, database locking untuk transaksi, eager loading dan caching untuk dashboard', 'Soft delete on pivot tables, database locking for transactions, eager loading and caching for the dashboard'),
      t('Laravel (MVC), MySQL, Eloquent; pengujian unit, API, dan integrasi', 'Laravel (MVC), MySQL, Eloquent; unit, API and integration tests'),
    ],
    links: [
      { kind: 'live', label: null, url: 'https://ritecs.org' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/Ritecs' },
    ],
    images: true,
  },
  {
    // The v1 screenshots show the old site design, so only the repo link is carried over.
    v1: 'allend-portofolio-website', v2: 'allend', slug: 'allend', category: 'web', featured: false, sort: 40, year: '2026',
    title: t('allend.site', 'allend.site'), client: personal, summary: t('', ''), overview: t('', ''), scope: t('', ''),
    role: fullstack, period: t('', ''), highlights: [],
    links: [
      { kind: 'live', label: null, url: 'https://allend.site' },
      { kind: 'repo', label: null, url: 'https://github.com/iam-allend/allend.site---v2' },
    ],
    images: false,
  },
];

// ---------------------------------------------------------------------------

const headers = { apikey: KEY, authorization: `Bearer ${KEY}` };

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, 'content-type': 'application/json', prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${body}`);
  return (body ? JSON.parse(body) : null) as T;
}

type V1Project = { id: string; slug: string };
type V1Image = { id: string; project_id: string; url: string; sort_order: number };
type V2Project = Record<string, unknown> & { id: string; slug: string; links: Link[]; highlights: I18n[] };

const empty = (v: unknown) => v == null || (typeof v === 'object' && !Array.isArray(v) && !(v as I18n).id?.trim()) || (Array.isArray(v) && v.length === 0);
const nonEmpty = (v: I18n) => Boolean(v.id.trim());

/** Re-encode to WebP under 100 KB: lower quality first, then width. */
async function toWebp(input: Buffer) {
  for (const width of [1920, 1600, 1280, 1024]) {
    for (const quality of [80, 70, 60, 50]) {
      const { data, info } = await sharp(input).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
      if (data.length <= MAX_BYTES || (width === 1024 && quality === 50)) return { data, width: info.width, height: info.height };
    }
  }
  throw new Error('unreachable');
}

async function main() {
  if (!URL_ || !KEY) throw new Error('Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  console.log(APPLY ? '== APPLY: writing to v2 ==\n' : '== DRY RUN: nothing is written (add --apply) ==\n');

  const [v1Projects, v1Images, v2Projects] = await Promise.all([
    rest<V1Project[]>('projects?select=id,slug&deleted_at=is.null'),
    rest<V1Image[]>('project_images?select=id,project_id,url,sort_order&order=sort_order'),
    rest<V2Project[]>('v2_projects?select=*'),
  ]);
  let created = 0, updated = 0, uploaded = 0, bytes = 0;

  for (const c of CONTENT) {
    const v1 = v1Projects.find((p) => p.slug === c.v1);
    if (!v1) { console.log(`skip ${c.slug}: v1 project ${c.v1} not found`); continue; }
    const existing = v2Projects.find((p) => p.slug === (c.v2 ?? c.slug));
    let projectId: string;

    if (!existing) {
      const row = {
        slug: c.slug, category: c.category, status: 'published', featured: c.featured, sort: c.sort, year: c.year,
        title: c.title, client: c.client, summary: c.summary, overview: c.overview, scope: c.scope,
        role: c.role, period: c.period, highlights: c.highlights, links: c.links,
      };
      console.log(`+ create ${c.slug} (${c.category}${c.featured ? ', featured' : ''}): ${c.title.id}`);
      if (APPLY) projectId = (await rest<V2Project[]>('v2_projects', { method: 'POST', body: JSON.stringify(row) }))[0].id;
      else projectId = 'new';
      created++;
    } else {
      projectId = existing.id;
      const patch: Record<string, unknown> = {};
      for (const key of ['client', 'summary', 'overview', 'scope', 'role', 'period'] as const) {
        if (empty(existing[key]) && nonEmpty(c[key])) patch[key] = c[key];
      }
      if (empty(existing.highlights) && c.highlights.length) patch.highlights = c.highlights;
      const have = new Set((existing.links ?? []).map((l) => l.url.replace(/\/$/, '')));
      const extra = c.links.filter((l) => !have.has(l.url.replace(/\/$/, '')));
      if (extra.length) patch.links = [...(existing.links ?? []), ...extra];
      const keys = Object.keys(patch);
      console.log(`~ update ${existing.slug}: ${keys.length ? `fill ${keys.join(', ')}` : 'text already complete'}`);
      if (keys.length) {
        if (APPLY) await rest(`v2_projects?id=eq.${existing.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
        updated++;
      }
    }

    if (!c.images) { console.log('    images: skipped (old design screenshots)'); continue; }
    const current = projectId === 'new' ? [] : await rest<{ path: string }[]>(`v2_project_images?select=path&project_id=eq.${projectId}`);
    const isFromV1 = (p: string) => p.includes('/v1-');
    if (current.length && !current.some((i) => isFromV1(i.path))) { console.log(`    images: kept the ${current.length} already in v2`); continue; }

    const images = v1Images.filter((i) => i.project_id === v1.id);
    let n = 0;
    for (const img of images) {
      n++;
      const path = `v2/projects/${projectId}/v1-${img.id}.webp`;
      if (current.some((i) => i.path === path)) continue;
      const src = Buffer.from(await (await fetch(img.url)).arrayBuffer());
      const webp = await toWebp(src);
      bytes += webp.data.length;
      uploaded++;
      if (!APPLY) continue;
      const up = await fetch(`${URL_}/storage/v1/object/uploads/${path}`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'image/webp', 'cache-control': '31536000', 'x-upsert': 'false' },
        body: new Uint8Array(webp.data),
      });
      if (!up.ok && up.status !== 409) throw new Error(`upload ${path}: ${up.status} ${await up.text()}`);
      await rest('v2_project_images', {
        method: 'POST',
        body: JSON.stringify({
          project_id: projectId, bucket: 'uploads', path, width: webp.width, height: webp.height, sort: img.sort_order ?? n,
          alt: { id: `${c.title.id}, gambar ${n}`, en: `${c.title.en}, image ${n}` },
        }),
      });
    }
    console.log(`    images: ${images.length} from v1 → WebP`);
  }

  console.log(`\n${created} new, ${updated} updated, ${uploaded} images (${Math.round(bytes / 1024)} KB total as WebP)`);
  if (APPLY) console.log('Done. Public pages refresh within an hour, or immediately after saving anything in /admin.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
