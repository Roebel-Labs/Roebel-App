-- "Röbel in Zahlen" feed tab: cached, already-shaped Stadtstack data per municipality (AGS).
-- Written and read only by the town-data edge function (service role). The Stadtstack partner
-- key must stay server-side, and the cache keeps us far below its 30 requests/minute limit.
create table if not exists public.town_data_cache (
  ags        text primary key,
  payload    jsonb not null,
  fetched_at timestamptz not null default now()
);

alter table public.town_data_cache enable row level security;
-- No policies on purpose: anon/authenticated get nothing; the service role bypasses RLS.
revoke all on public.town_data_cache from anon, authenticated;
