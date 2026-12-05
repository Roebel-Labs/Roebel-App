-- Ortis organiser profiles: auto-created from crawled events, run by an AI agent until the real organiser claims them.
-- Spec: docs/superpowers/specs/2026-12-05-organiser-profiles-claim-design.md

-- 1. accounts: claim state + agent + facts found on the organiser's own site
alter table public.accounts add column if not exists claim_status text not null default 'claimed';
do $$ begin
  alter table public.accounts add constraint accounts_claim_status_check check (claim_status in ('claimed', 'unclaimed'));
exception when duplicate_object then null; end $$;
alter table public.accounts add column if not exists agent_character text;
alter table public.accounts add column if not exists website_url text;
alter table public.accounts add column if not exists source_url text;
alter table public.accounts add column if not exists enriched_at timestamptz;
create index if not exists accounts_unclaimed_idx on public.accounts (place_ags) where claim_status = 'unclaimed';

-- 2. The contact email the organiser publishes on its own website (claim links go only there). Service role only.
create table if not exists public.account_claim_contacts (
  account_id  uuid primary key references public.accounts(id) on delete cascade,
  email       text not null,
  source_url  text,
  found_at    timestamptz not null default now()
);
alter table public.account_claim_contacts enable row level security;

-- 3. Claim requests (token stored hashed). Service role only.
create table if not exists public.account_claims (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  claimant_wallet  text not null,
  email            text not null,
  token_hash       text not null unique,
  status           text not null default 'pending' check (status in ('pending', 'confirmed', 'expired')),
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  confirmed_at     timestamptz
);
create index if not exists account_claims_account_idx on public.account_claims (account_id, status);
alter table public.account_claims enable row level security;

-- 4. Questions the agent could not answer, kept for the organiser ("N Fragen warten"). Service role only.
create table if not exists public.account_agent_questions (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  asker_account_id  uuid references public.accounts(id) on delete set null,
  question          text not null,
  answered          boolean not null default false,
  created_at        timestamptz not null default now()
);
create index if not exists account_agent_questions_account_idx on public.account_agent_questions (account_id, created_at desc);
alter table public.account_agent_questions enable row level security;

-- Count of waiting questions per profile, readable by the app (no question text, no asker).
create or replace function public.account_waiting_questions(p_account_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from account_agent_questions where account_id = p_account_id and not answered;
$$;
grant execute on function public.account_waiting_questions(uuid) to anon, authenticated;

-- 5. Account search (DMs, global search, Röbel app): unclaimed profiles never show up.
create or replace function public.search_accounts(p_query text, p_scope text, p_exclude uuid, p_limit integer default 30)
returns table(id uuid, account_type text, sub_type text, name text, slug text, avatar_url text, is_verified boolean, username text, match_rank real)
language sql stable as $function$
  with q as (select lower(trim(p_query)) as term)
  select
    a.id,
    a.account_type::text,
    a.sub_type::text,
    a.name,
    a.slug,
    coalesce(a.avatar_url, u.profile_picture_url) as avatar_url,
    a.is_verified,
    u.username,
    case
      when lower(a.slug)       = (select term from q) then 1.0::real
      when lower(u.username)   = (select term from q) then 1.0::real
      when lower(a.name)     ilike (select term from q) || '%' then 0.8::real
      when lower(a.slug)     ilike (select term from q) || '%' then 0.7::real
      when lower(u.username) ilike (select term from q) || '%' then 0.7::real
      else 0.4::real
    end as match_rank
  from accounts a
  left join account_owners ao
    on ao.account_id = a.id and a.account_type = 'personal'
  left join users u
    on u.wallet_address = ao.wallet_address
  where (p_exclude is null or a.id <> p_exclude)
    and (p_scope = 'all' or a.account_type::text = p_scope)
    and (
      lower(a.name)        like '%' || (select term from q) || '%'
      or lower(a.slug)     like '%' || (select term from q) || '%'
      or lower(u.username) like '%' || (select term from q) || '%'
    )
    and length((select term from q)) >= 2
    and (a.is_extern = false or a.extern_status = 'approved')
    and a.claim_status = 'claimed'
  order by match_rank desc, a.is_verified desc, a.name asc
  limit p_limit;
$function$;
