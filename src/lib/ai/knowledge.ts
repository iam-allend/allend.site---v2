// Builds the assistant's knowledge block from the live v2_ content, so the bot and the site
// never disagree. Pure function of a Supabase client: the app wraps it in its cache, and
// scripts/test-ai.ts calls it directly.

import type { SupabaseClient } from '@supabase/supabase-js';

type I18n = { id: string; en: string };
const plain = (s: string) => s.replaceAll('*', '');
const both = (v: I18n | null | undefined) => (v ? (v.id === v.en ? plain(v.id) : `${plain(v.id)} / ${plain(v.en)}`) : '');
const line = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

const monthYear = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)) : 'present';

export async function fetchKnowledge(db: SupabaseClient): Promise<string> {
  const [profile, projects, experiences, education, skills] = await Promise.all([
    db.from('v2_profile').select('full_name, headline, intro, about, occupation, open_to, location, email, socials, available').single(),
    db.from('v2_projects').select('slug, category, year, title, client, summary, scope, role, highlights, links').eq('status', 'published').order('sort'),
    db.from('v2_experiences').select('role, organization, kind, started_on, ended_on, summary').order('started_on', { ascending: false }),
    db.from('v2_education').select('program, institution, started_on, ended_on, grade').order('sort'),
    db.from('v2_skill_groups').select('title, skills:v2_skills(name, sort)').order('sort').order('sort', { referencedTable: 'skills' }),
  ]);

  const failed = [profile, projects, experiences, education, skills].find((r) => r.error);
  if (failed?.error) throw new Error(`Could not load knowledge: ${failed.error.message}`);

  const p = profile.data!;
  const out: string[] = [];

  out.push('## Owner');
  out.push(line([p.full_name, both(p.headline), p.location]));
  out.push(`Now: ${both(p.occupation)}. Open to: ${both(p.open_to)}. Available for work: ${p.available ? 'yes' : 'no'}.`);
  out.push(both(p.intro));
  out.push(both(p.about));
  out.push(`Public email: ${p.email}. Links: ${Object.values(p.socials ?? {}).join(', ') || '-'}`);

  out.push('\n## Projects (site: /portfolio/<slug>)');
  for (const pr of projects.data ?? []) {
    const links = (pr.links as { kind: string; url: string }[] | null ?? []).map((l) => `${l.kind}: ${l.url}`).join(', ');
    out.push(`- ${both(pr.title)} [${pr.slug}] (${line([pr.category, pr.year, both(pr.client)])}): ${both(pr.summary)}`);
    const extra = line([both(pr.role), both(pr.scope)]);
    if (extra) out.push(`  ${extra}`);
    const points = (pr.highlights as I18n[] | null ?? []).map((h) => h.en || h.id);
    if (points.length) out.push(`  Did: ${points.join('; ')}`);
    if (links) out.push(`  Links: ${links}`);
  }

  out.push('\n## Experience');
  for (const e of experiences.data ?? []) {
    out.push(`- ${both(e.role)}, ${e.organization}${e.kind ? ` (${both(e.kind)})` : ''}, ${monthYear(e.started_on)} to ${monthYear(e.ended_on)}: ${both(e.summary)}`);
  }

  out.push('\n## Education');
  for (const ed of education.data ?? []) {
    out.push(`- ${both(ed.program)}, ${ed.institution}, ${monthYear(ed.started_on)} to ${monthYear(ed.ended_on)}${ed.grade ? `, GPA ${ed.grade}` : ''}`);
  }

  out.push('\n## Skills');
  for (const g of skills.data ?? []) {
    out.push(`- ${both(g.title)}: ${(g.skills as { name: I18n }[]).map((s) => both(s.name)).join(', ')}`);
  }

  return out.join('\n');
}
