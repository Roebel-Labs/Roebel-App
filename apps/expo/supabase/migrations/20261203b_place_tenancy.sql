-- Ortis multi-tenancy (2026-12-03): every piece of local content belongs to a Gemeinde,
-- identified by its AGS (Amtlicher Gemeindeschlüssel, Destatis — the same key the Ortis
-- onboarding stores as the Heimatort). Everything that exists today is Röbel/Müritz
-- (13071124), so the column default keeps the live Röbel app and every existing insert
-- path unchanged.
--
-- Town agents (apps/web/src/lib/event-requests/crawl.ts) seed public events and news for
-- pilot towns with status 'seeded'. The Röbel production app only ever reads
-- events.status = 'approved' and news_articles.status = 'published', so seeded rows from
-- other towns can never leak into it; the Ortis app reads 'seeded' rows for its places.

-- 1. Place registry ------------------------------------------------------------------
create table if not exists public.places (
  ags         text primary key,
  name        text not null,
  state_code  text not null,
  lat         double precision,
  lng         double precision,
  -- live = real community on Ortis; seeding = agents collect public data; placeholder = nothing yet
  status      text not null default 'placeholder' check (status in ('live', 'seeding', 'placeholder')),
  created_at  timestamptz not null default now()
);

alter table public.places enable row level security;
drop policy if exists places_public_read on public.places;
create policy places_public_read on public.places for select using (true);
grant select on public.places to anon, authenticated;

insert into public.places (ags, name, state_code, lat, lng, status) values
  ('13071124', 'Röbel/Müritz',   'mv', 53.3762, 12.6059, 'live'),
  ('13071107', 'Neubrandenburg', 'mv', 53.5573, 13.2600, 'seeding'),
  ('01053020', 'Büchen',         'sh', 53.4809, 10.6165, 'seeding'),
  ('12064472', 'Strausberg',     'bb', 52.5796, 13.8820, 'seeding')
on conflict (ags) do update set status = excluded.status;

-- 2. place_ags on local content -------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['events', 'news_articles', 'posts', 'restaurants', 'businesses', 'accounts', 'marketplace_listings'] loop
    execute format('alter table public.%I add column if not exists place_ags text not null default %L', t, '13071124');
    execute format('create index if not exists %I on public.%I (place_ags)', t || '_place_ags_idx', t);
  end loop;
end $$;

-- 3. 'seeded' status (agent-collected, not reviewed by a person) ----------------------
do $$
declare c record;
begin
  for c in
    select conrelid::regclass::text as tbl, conname
    from pg_constraint
    where conrelid in ('public.events'::regclass, 'public.news_articles'::regclass)
      and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.events add constraint events_status_check
  check (status in ('pending', 'approved', 'rejected', 'seeded'));
alter table public.news_articles add constraint news_articles_status_check
  check (status in ('draft', 'published', 'archived', 'seeded'));

-- Where a seeded row came from (shown as "Quelle" in the app, used for de-duplication).
alter table public.events        add column if not exists source_url text;
alter table public.news_articles add column if not exists source_url text;
create unique index if not exists news_articles_source_url_uidx
  on public.news_articles (source_url) where source_url is not null;
create index if not exists events_place_date_idx on public.events (place_ags, date);

-- 4. Agent sources per place ----------------------------------------------------------
alter table public.event_sources add column if not exists place_ags text not null default '13071124';
alter table public.event_sources add column if not exists kind text not null default 'events';
do $$ begin
  alter table public.event_sources add constraint event_sources_kind_check check (kind in ('events', 'news'));
exception when duplicate_object then null; end $$;
create unique index if not exists event_sources_url_kind_uidx on public.event_sources (url, kind);

-- Inserted DISABLED: main's event-sources cron (crawl.ts) still files every enabled source as
-- a Röbel event request. Enable them once feat/place-seed-agents (place-aware seeding) is on
-- main:  update public.event_sources set enabled = true where place_ags <> '13071124';
insert into public.event_sources (name, url, place_ags, kind, enabled) values
  ('Neubrandenburg · Veranstaltungen (mvp.de)', 'https://www.mvp.de/neubrandenburg/veranstaltungen/',                 '13071107', 'events', false),
  ('Stadt Neubrandenburg · Pressemeldungen',    'https://www.neubrandenburg.de/media/rss/Pressemeldungen.xml',        '13071107', 'news', false),
  ('Gemeinde Büchen · Veranstaltungskalender',  'https://www.buechen.de/buechen-aktuell/veranstaltungskalender',      '01053020', 'events', false),
  ('Gemeinde Büchen · Büchen informiert',       'https://www.buechen.de/buechen-aktuell/buechen-informiert',          '01053020', 'news', false),
  ('Stadt Strausberg · Veranstaltungen',        'https://www.stadt-strausberg.de/veranstaltungen/',                   '12064472', 'events', false),
  ('Stadt Strausberg · Aktuelles',              'https://www.stadt-strausberg.de/aktuelles/',                         '12064472', 'news', false)
on conflict (url, kind) do nothing;
