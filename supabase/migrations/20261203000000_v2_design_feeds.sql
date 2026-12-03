-- v2: design feed collections. A project with layout 'feed' shows every image as a grid
-- straight on /portfolio (one collection per employer/client), each image linked to the
-- post it was published in. Run after 20261114010000_v2_project_links.sql.

alter table public.v2_projects
  add column layout text not null default 'case'
  constraint v2_projects_layout_check check (layout in ('case', 'feed'));

alter table public.v2_project_images
  -- Where the design was published (Instagram post, Behance…), shown as "View post".
  add column source_url text
    constraint v2_project_images_source_check check (source_url is null or (source_url ~ '^https?://' and char_length(source_url) <= 500)),
  -- Small copy for grids (~400px); `path` stays the full image for the viewer and print.
  add column thumb_path text,
  -- Picked for the home page and the printed portfolio.
  add column featured boolean not null default false,
  add column posted_on date;

-- One row per post within a collection, so a pasted list can be imported twice safely.
create unique index v2_project_images_source_idx
  on public.v2_project_images (project_id, source_url)
  where source_url is not null;
