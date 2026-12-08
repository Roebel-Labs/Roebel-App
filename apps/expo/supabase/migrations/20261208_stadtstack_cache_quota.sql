-- Stadtstack partner API: shared response cache + per-key token bucket.
-- Spec: docs/superpowers/specs/2026-12-08-place-agents-stadtstack-design.md §3.4
--
-- The partner key allows 30 requests/minute for the whole key, so the chat agent
-- (apps/web/src/lib/stadtstack/client.ts) and the town-data edge function draw from
-- one bucket table: 24/min for chat, 6/min for town-data.
-- Service role only: RLS on, no policies, no grants to anon/authenticated.

create table if not exists public.stadtstack_cache (
  tool        text not null,
  args_hash   text not null,
  ags         text,
  response    jsonb not null,
  fetched_at  timestamptz not null default now(),
  primary key (tool, args_hash)
);

create index if not exists stadtstack_cache_ags_idx on public.stadtstack_cache (ags);

alter table public.stadtstack_cache enable row level security;
revoke all on public.stadtstack_cache from anon, authenticated;

create table if not exists public.stadtstack_quota (
  bucket          text primary key,
  tokens          numeric not null,
  capacity        int not null,
  refill_per_min  int not null,
  updated_at      timestamptz not null default now()
);

alter table public.stadtstack_quota enable row level security;
revoke all on public.stadtstack_quota from anon, authenticated;

insert into public.stadtstack_quota (bucket, tokens, capacity, refill_per_min) values
  ('chat', 24, 24, 24),
  ('town_data', 6, 6, 6)
on conflict (bucket) do nothing;

-- Takes p_n tokens from p_bucket if available (refilled continuously). Row lock
-- serialises concurrent callers. Returns false when the bucket is unknown or short.
create or replace function public.stadtstack_take_tokens(p_bucket text, p_n int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.stadtstack_quota%rowtype;
  t numeric;
begin
  if p_n is null or p_n < 1 then
    return false;
  end if;

  select * into r from public.stadtstack_quota where bucket = p_bucket for update;
  if not found then
    return false;
  end if;

  t := least(r.capacity, r.tokens + extract(epoch from now() - r.updated_at) / 60.0 * r.refill_per_min);

  if t < p_n then
    update public.stadtstack_quota set tokens = t, updated_at = now() where bucket = p_bucket;
    return false;
  end if;

  update public.stadtstack_quota set tokens = t - p_n, updated_at = now() where bucket = p_bucket;
  return true;
end;
$$;

revoke all on function public.stadtstack_take_tokens(text, int) from public, anon, authenticated;
grant execute on function public.stadtstack_take_tokens(text, int) to service_role;
