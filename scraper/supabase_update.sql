-- Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Adds the columns for categories, sources and clean dates.

alter table hackathons
  add column if not exists categories     text[] not null default '{}',
  add column if not exists source         text,
  add column if not exists start_date     date,
  add column if not exists end_date       date,
  add column if not exists prize          text,
  add column if not exists organizer      text,
  add column if not exists description    text,
  add column if not exists added_manually boolean not null default false,
  add column if not exists updated_at     timestamptz not null default now();

-- The old scraper saved garbled titles and duplicate rows. This removes those
-- old rows (the ones with no source); the new scraper adds them back cleanly.
delete from hackathons where source is null;

-- One row per link, so re-running the scraper updates rows instead of duplicating.
create unique index if not exists hackathons_url_key on hackathons (url);

-- The site reads with the public key, so allow reading only.
-- Saving happens with the service role key (scraper and the "Add" form), which
-- bypasses these rules.
alter table hackathons enable row level security;
drop policy if exists "Public can read hackathons" on hackathons;
create policy "Public can read hackathons" on hackathons for select using (true);
