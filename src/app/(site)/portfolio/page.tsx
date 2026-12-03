import type { Metadata } from 'next';
import Link from 'next/link';
import { Pager } from '@/components/Pager';
import { FeedCollections, type FeedBlock } from '@/components/site/FeedCollections';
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

  // Feed collections sit under the cards on the first page of "All" or their own category.
  const blocks: FeedBlock[] = result.page === 1
    ? feeds.filter((f) => !active || f.category === active).map((f) => ({
        slug: f.slug,
        title: t(f.title),
        meta: [t(f.role), t(f.period) || f.year].filter(Boolean).join(' · '),
        items: f.images.map((img, i) => ({
          thumb: mediaUrl(img.thumb_path ?? img.path, img.bucket),
          full: mediaUrl(img.path, img.bucket),
          width: img.width,
          height: img.height,
          alt: img.alt ? t(img.alt) : `${t(f.title)} ${i + 1}`,
          source: img.source_url ?? null,
        })),
      })).filter((b) => b.items.length > 0)
    : [];

  const categoryName = (slug: string) => t(categories.find((cat) => cat.slug === slug)?.name);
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
            {result.items.length === 0 && blocks.length === 0 && <p className="empty">{t(copy.work.empty)}</p>}
            {result.items.map((p, i) => (
              <WorkCard key={p.id} project={p} lang={lang} categoryName={categoryName(p.category)} eager={i < 2} />
            ))}
          </div>
          {result.total > 0 && <Pager
            path="/portfolio"
            params={{ c: active ?? undefined }}
            page={result.page}
            per={result.per}
            pages={result.pages}
            total={result.total}
            labels={{ showing: t(copy.pager.showing), of: t(copy.pager.of), perPage: t(copy.pager.perPage), prev: t(copy.pager.prev), next: t(copy.pager.next) }}
          />}
          {blocks.length > 0 && (
            <div className="feeds">
              <header className="feeds-head">
                <h2>{t(copy.work.feeds)}</h2>
                <p>{t(copy.work.feedsIntro)}</p>
              </header>
              <FeedCollections
                blocks={blocks}
                labels={{ designs: t(copy.work.designs), viewPost: t(copy.work.viewPost), prev: t(copy.project.prevPhoto), next: t(copy.project.nextPhoto), close: t(copy.project.close) }}
              />
            </div>
          )}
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
