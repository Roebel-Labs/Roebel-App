-- Ortis place onboarding (spec: docs/superpowers/specs/2026-12-03-ortis-rebrand-onboarding.md §6).
-- One row per person: chosen country / Bundesland / Heimatort, the news area (radius or drawn
-- polygons), Erkunden interests and the optional birthday.
--
-- Trust model = elli_rides / account_follows: wallet-keyed (no Supabase auth session in the app),
-- RLS on, NO direct grants. Home location, drawn areas and birthday are personal data, so the
-- table is only reachable through the two security-definer RPCs below, scoped to the caller's
-- own wallet. birth_date lives here rather than on public.users because users is broadly readable.
--
-- The app mirrors the row in AsyncStorage (place.prefs.v1) and works before this migration exists.

create table if not exists public.user_place_prefs (
  wallet_address text primary key references public.users(wallet_address) on delete cascade,
  country     text not null default 'DE',
  state_code  text check (state_code is null or state_code in
                ('bw','by','be','bb','hb','hh','he','mv','ni','nw','rp','sl','sn','st','sh','th')),
  home_ags    text check (home_ags is null or home_ags ~ '^[0-9]{8}$'),
  home_name   text check (home_name is null or char_length(home_name) <= 120),
  home_lat    double precision check (home_lat is null or home_lat between -90 and 90),
  home_lng    double precision check (home_lng is null or home_lng between -180 and 180),
  region_mode text check (region_mode in ('radius','drawn')),
  radius_km   int check (radius_km is null or radius_km between 1 and 500),
  -- Array of GeoJSON Polygon coordinate rings ([[[lng,lat],…]], …) when region_mode = 'drawn'.
  regions     jsonb check (regions is null or jsonb_typeof(regions) = 'array'),
  interests   text[],
  extra_places text[],  -- further followed Gemeinden (AGS); not yet handled by the RPC draft below
  birth_date  date check (birth_date is null or birth_date between date '1900-01-01' and current_date),
  updated_at  timestamptz not null default now(),
  check (wallet_address = lower(wallet_address))
);

alter table public.user_place_prefs enable row level security;
revoke all on public.user_place_prefs from anon, authenticated;
-- No policies, no grants: only the RPCs below (and the service role) touch the table.

create or replace function public.get_my_place_prefs(p_wallet text)
returns public.user_place_prefs
language sql stable security definer set search_path = public as $$
  select * from public.user_place_prefs
  where p_wallet is not null and wallet_address = lower(p_wallet)
$$;

-- Upsert from a jsonb patch: only keys present in p_prefs are written, so each onboarding
-- step can save just its own fields.
create or replace function public.upsert_my_place_prefs(p_wallet text, p_prefs jsonb)
returns public.user_place_prefs
language plpgsql security definer set search_path = public as $$
declare
  w text := lower(p_wallet);
  r public.user_place_prefs;
begin
  if w is null or not exists (select 1 from public.users u where u.wallet_address = w) then
    raise exception 'unknown wallet';
  end if;

  insert into public.user_place_prefs (wallet_address) values (w)
  on conflict (wallet_address) do nothing;

  update public.user_place_prefs set
    country     = case when p_prefs ? 'country'     then coalesce(p_prefs->>'country', 'DE') else country end,
    state_code  = case when p_prefs ? 'state_code'  then p_prefs->>'state_code' else state_code end,
    home_ags    = case when p_prefs ? 'home_ags'    then p_prefs->>'home_ags' else home_ags end,
    home_name   = case when p_prefs ? 'home_name'   then p_prefs->>'home_name' else home_name end,
    home_lat    = case when p_prefs ? 'home_lat'    then (p_prefs->>'home_lat')::double precision else home_lat end,
    home_lng    = case when p_prefs ? 'home_lng'    then (p_prefs->>'home_lng')::double precision else home_lng end,
    region_mode = case when p_prefs ? 'region_mode' then p_prefs->>'region_mode' else region_mode end,
    radius_km   = case when p_prefs ? 'radius_km'   then (p_prefs->>'radius_km')::int else radius_km end,
    regions     = case when p_prefs ? 'regions'     then nullif(p_prefs->'regions', 'null'::jsonb) else regions end,
    interests   = case when p_prefs ? 'interests'
                    then case when jsonb_typeof(p_prefs->'interests') = 'array'
                              then array(select jsonb_array_elements_text(p_prefs->'interests'))
                              else null end
                    else interests end,
    birth_date  = case when p_prefs ? 'birth_date'  then (p_prefs->>'birth_date')::date else birth_date end,
    updated_at  = now()
  where wallet_address = w
  returning * into r;

  return r;
end;
$$;

revoke all on function public.get_my_place_prefs(text) from public;
revoke all on function public.upsert_my_place_prefs(text, jsonb) from public;
grant execute on function public.get_my_place_prefs(text) to anon, authenticated;
grant execute on function public.upsert_my_place_prefs(text, jsonb) to anon, authenticated;
