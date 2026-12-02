-- =============================================================================
-- Website newsletter ("The Baltik's Flyer")
--
-- Issues are written in the portal admin (Website → Flyer) and read by the
-- public website (baltiksbagel.com, a separate Vercel project) with the anon
-- key. This is the first table anon can read, so access is deliberately narrow:
--   • anon/authenticated may SELECT only the listed columns, and only rows
--     whose status is 'published' (drafts stay private);
--   • nobody but the service role (portal admin actions) can write.
-- Photos live in the public 'newsletter-images' bucket, uploaded by the
-- service role from the admin; files use random (UUID) names.
-- =============================================================================

create table if not exists public.newsletter_issues (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  number       integer not null unique check (number > 0),
  issue_date   date not null,
  title        text not null check (length(title) between 1 and 200),
  dek          text not null default '' check (length(dek) <= 1000),
  -- Ordered story blocks; same shape as the website's FlyerBlock type
  -- (feature / product / list / faq / note).
  blocks       jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  status       text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   text,
  updated_by   text
);

create index if not exists newsletter_issues_published_idx
  on public.newsletter_issues (issue_date desc)
  where status = 'published';

alter table public.newsletter_issues enable row level security;

-- Column-level grants (same hardening pattern as products/customers): the
-- API roles can read only these columns, never created_by/updated_by.
revoke all on public.newsletter_issues from anon, authenticated;
grant select (id, slug, number, issue_date, title, dek, blocks, status, published_at)
  on public.newsletter_issues to anon, authenticated;

drop policy if exists "public reads published newsletter issues" on public.newsletter_issues;
create policy "public reads published newsletter issues"
  on public.newsletter_issues for select
  to anon, authenticated
  using (status = 'published');

-- Photo bucket: public read by URL, 2 MB per file, images only. Uploads go
-- through the service role (portal admin), so no storage.objects policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('newsletter-images', 'newsletter-images', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
