import type { Metadata } from 'next';
import Link from 'next/link';
import { Pager } from '@/components/Pager';
import { FeedTiles, type FeedBlock } from '@/components/site/FeedCollections';
import { WorkCard } from '@/components/site/WorkCard';
import { copy } from '@/lib/copy';
import { getCategories, getCategoryCounts, getFeeds, getProjectPage, pageParams } from '@/lib/content';
import { mediaUrl } from '@/lib/format';
import { translator, tr } from '@/lib/i18n';
import { getLang } from '@/lib/lang';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: tr(copy.work.title, lang), description: tr(copy.work.intro, lang) };
}

type Search = { c?: string; page?: string; per?: string };

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lang = await getLang();
  const t = translator(lang);
  const query = await searchParams;
  const categories = await getCategories();
  const active = categories.some((cat) => cat.slug === query.c) ? query.c! : null;
  const { page, per } = pageParams(query.page, query.per);

  const [result, { counts, total }, feeds] = await Promise.all([
    getProjectPage(active, page, per),
    getCategoryCounts(),
    getFeeds(),
  ]);

  const categoryName = (slug: string) => t(categories.find((cat) => cat.slug === slug)?.name);

  // A feed collection takes its card's place in the grid, spread into one tile per design.
  const month = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const feedBlock = (slug: string): FeedBlock | null => {
    const f = feeds.find((x) => x.slug === slug);
    if (!f || f.images.length === 0) return null;
    return {
      slug: f.slug,
      title: t(f.title),
      brand: t(f.client) || t(f.title),
      items: f.images.map((img, i) => ({
        thumb: mediaUrl(img.thumb_path ?? img.path, img.bucket),
        full: mediaUrl(img.path, img.bucket),
        width: img.width,
        height: img.height,
        alt: img.alt ? t(img.alt) : `${t(f.title)} ${i + 1}`,
        source: img.source_url ?? null,
        date: img.posted_on ? month.format(new Date(img.posted_on)) : null,
      })),
    };
  };
  const feedLabels = { viewPost: t(copy.work.viewPost), prev: t(copy.project.prevPhoto), next: t(copy.project.nextPhoto), close: t(copy.project.close) };

  const filters = [
    { slug: null, label: t(copy.work.all), count: total },
    ...categories.map((cat) => ({ slug: cat.slug, label: t(cat.name), count: counts[cat.slug] ?? 0 })),
  ];

  return (
    <div className="wrap">
      <header className="page-head">
        <h1>{t(copy.work.title)}</h1>
        <p className="intro">{t(copy.work.intro)}</p>
      </header>

      <div className="work-layout">
        <div>
          <div className="grid-work">
            {result.items.length === 0 && <p className="empty">{t(copy.work.empty)}</p>}
            {result.items.map((p, i) => {
              const block = p.layout === 'feed' ? feedBlock(p.slug) : null;
              return block
                ? <FeedTiles key={p.id} block={block} labels={feedLabels} />
                : <WorkCard key={p.id} project={p} lang={lang} categoryName={categoryName(p.category)} eager={i < 2} />;
            })}
          </div>
          <Pager
            path="/portfolio"
            params={{ c: active ?? undefined }}
            page={result.page}
            per={result.per}
            pages={result.pages}
            total={result.total}
            labels={{ showing: t(copy.pager.showing), of: t(copy.pager.of), perPage: t(copy.pager.perPage), prev: t(copy.pager.prev), next: t(copy.pager.next) }}
          />
        </div>

        <aside className="cat-nav">
          <p className="cat-title">{t(copy.work.categories)}</p>
          <nav className="filters" aria-label={t(copy.work.categories)}>
            {filters.map((f) => (
              <Link
                key={f.slug ?? 'all'}
                href={f.slug ? `/portfolio?c=${f.slug}` : '/portfolio'}
                aria-current={active === f.slug ? 'page' : undefined}
                scroll={false}
              >
                <span>{f.label}</span>
                <span className="count data">{f.count}</span>
              </Link>
            ))}
          </nav>
        </aside>
      </div>
    </div>
  );
}
