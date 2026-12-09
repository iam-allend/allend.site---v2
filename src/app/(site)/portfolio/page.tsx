import type { Metadata } from 'next';
import Link from 'next/link';
import { Pager } from '@/components/Pager';
import { DesignTile, type DesignTileData } from '@/components/site/DesignTile';
import { FeedLightbox, type FeedCollection, type FeedLabels } from '@/components/site/FeedCollections';
import { WorkCard } from '@/components/site/WorkCard';
import { copy } from '@/lib/copy';
import { getCategories, getCategoryCounts, getFeeds, getProjectPage, pageParams } from '@/lib/content';
import { mediaUrl } from '@/lib/format';
import { translator, tr } from '@/lib/i18n';
import { getLang } from '@/lib/lang';
import type { ProjectCard } from '@/lib/types';
import { workRows, type WorkItem } from '@/lib/work-rows';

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

  // Design projects show as 4:5 tiles (feed collections spread into one tile per post);
  // everything else keeps the web card. workRows lays them out in sort order, one kind per
  // row: two web cards, or three designs.
  const day = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const collections: Record<string, FeedCollection> = {};
  const tilesOf = (p: ProjectCard): DesignTileData[] => {
    const feed = p.layout === 'feed' ? feeds.find((f) => f.slug === p.slug) : undefined;
    if (feed) {
      const title = t(feed.title);
      const brand = t(feed.client) || title;
      const facts = [
        { label: t(copy.project.client), value: t(feed.client) },
        { label: t(copy.project.role), value: t(feed.role) },
        { label: t(copy.project.period), value: t(feed.period) || (feed.year ?? '') },
        { label: t(copy.project.scope), value: t(feed.scope) },
      ].filter((f) => f.value);
      collections[feed.slug] = {
        title,
        brand,
        facts,
        overview: t(feed.overview) || t(feed.summary) || null,
        highlights: feed.highlights.map((h) => t(h)).filter(Boolean),
        links: feed.links.map((l) => ({ label: l.label ?? new URL(l.url).hostname.replace(/^www\./, ''), url: l.url })),
        items: feed.images.map((img, i) => ({
          full: mediaUrl(img.path, img.bucket),
          width: img.width,
          height: img.height,
          alt: `${title} ${i + 1}`,
          caption: img.alt ? t(img.alt) : null,
          source: img.source_url ?? null,
          date: img.posted_on ? day.format(new Date(img.posted_on)) : null,
        })),
      };
      return feed.images.map((img, i) => ({
          key: img.id,
          thumb: mediaUrl(img.thumb_path ?? img.path, img.bucket),
          width: img.width,
          height: img.height,
          alt: img.alt ? t(img.alt) : `${title} ${i + 1}`,
          feed: { slug: feed.slug, index: i },
          badge: img.source_url?.includes('instagram.com') ? 'Instagram' : null,
          date: img.posted_on ? day.format(new Date(img.posted_on)) : null,
          title: brand,
          sub: [brand === title ? null : title, t(feed.role)].filter(Boolean).join(' · ') || null,
          text: img.alt ? t(img.alt) : null,
          cta: null,
      }));
    }
    const cover = p.images[0];
    const photos = p.photos?.[0]?.count ?? p.images.length;
    return [{
        key: p.id,
        thumb: cover ? mediaUrl(cover.path, cover.bucket) : null,
        width: cover?.width ?? null,
        height: cover?.height ?? null,
        alt: t(p.title),
        href: `/portfolio/${p.slug}`,
        badge: photos > 0 ? `${photos} ${t(copy.work.photos)}` : null,
        date: null,
        title: t(p.title),
        sub: [t(p.client), p.year].filter(Boolean).join(' · ') || null,
        text: t(p.summary) || null,
        cta: t(copy.work.details),
    }];
  };
  const rows = workRows<ProjectCard, DesignTileData>(result.items.flatMap((p): WorkItem<ProjectCard, DesignTileData>[] =>
    p.category === 'design'
      ? tilesOf(p).map((d) => ({ kind: 'design', key: d.key, item: d }))
      : [{ kind: 'web', key: p.id, item: p }],
  ));
  const feedLabels: FeedLabels = {
    viewPost: t(copy.work.viewPost),
    prev: t(copy.project.prevPhoto),
    next: t(copy.project.nextPhoto),
    close: t(copy.project.close),
    caption: t(copy.work.caption),
    about: t(copy.work.aboutCollection),
    whatIDid: t(copy.project.whatIDid),
  };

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
          <div className="work-rows">
            {result.items.length === 0 && <p className="empty">{t(copy.work.empty)}</p>}
            {rows.map((row, r) => (
              <div key={row.key} className={`work-grid ${row.kind}`}>
                {row.kind === 'web'
                  ? row.items.map((p) => <WorkCard key={p.id} project={p} lang={lang} categoryName={categoryName(p.category)} eager={r === 0} />)
                  : row.items.map((d) => <DesignTile key={d.key} tile={d} />)}
              </div>
            ))}
          </div>
          {Object.keys(collections).length > 0 && <FeedLightbox collections={collections} labels={feedLabels} />}
          <Pager
            fixed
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
