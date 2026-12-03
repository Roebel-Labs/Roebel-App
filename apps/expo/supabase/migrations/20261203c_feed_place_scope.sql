-- Ortis feed filtering (2026-12-03). Requires 20261203b_place_tenancy (posts.place_ags).
--
-- Before this, every post reached Röbel: get_feed_page and the "Für Alle" push trigger had
-- no notion of place, so a post written in Neubrandenburg from the Ortis app showed up in
-- (and pushed to) the Röbel production app.
--
-- Rules:
--   * get_feed_page(…, p_exclude_account_ids, p_place_ags) filters posts on place_ags.
--     p_place_ags defaults to Röbel, so the Röbel app (which never sends it) only sees Röbel.
--     The 4-arg overload (old clients, nothing hidden) is pinned to Röbel too.
--   * The new-post push only fires for Röbel posts: push tokens carry no place yet, and every
--     registered device today is a Röbel device.

-- 1. Feed RPC ---------------------------------------------------------------------------
-- Replaced by the 6-arg version; keeping the 5-arg one would make 5-arg calls ambiguous.
drop function if exists public.get_feed_page(text, integer, integer, text, uuid[]);

create or replace function public.get_feed_page(
  p_feed_type text,
  p_page integer,
  p_page_size integer,
  p_wallet text,
  p_exclude_account_ids uuid[],
  p_place_ags text[] default array['13071124']
)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_from integer := greatest(p_page, 0) * p_page_size;
  v_wallet text := nullif(lower(coalesce(p_wallet, '')), '');
  v_places text[] := coalesce(nullif(p_place_ags, '{}'), array['13071124']);
  v_page_ids uuid[] := '{}';
  v_pinned_ids uuid[] := '{}';
  v_rest_ids uuid[] := '{}';
  v_ids uuid[] := '{}';
  v_target_ids uuid[] := '{}';
  v_posts jsonb := '[]'::jsonb;
  v_liked jsonb := '[]'::jsonb;
  v_reposted jsonb := '[]'::jsonb;
  v_hide uuid[] := coalesce(p_exclude_account_ids, '{}');
  v_hide_wallets text[] := '{}';
begin
  if cardinality(v_hide) > 0 then
    select coalesce(array_agg(distinct lower(ao.wallet_address)), '{}') into v_hide_wallets
    from public.account_owners ao
    join public.accounts a on a.id = ao.account_id and a.account_type = 'personal'
    where ao.account_id = any (v_hide);
  end if;

  select coalesce(array_agg(id order by created_at desc), '{}') into v_page_ids
  from (
    select id, created_at from public.posts
    where feed_type = p_feed_type and status = 'published'
      and place_ags = any (v_places)
      and not coalesce(account_id = any (v_hide), false)
      and not (account_id is null and lower(wallet_address) = any (v_hide_wallets))
    order by created_at desc
    offset v_from limit p_page_size
  ) s;

  if p_page = 0 then
    select coalesce(array_agg(id order by pinned_until desc), '{}') into v_pinned_ids
    from (
      select id, pinned_until from public.posts
      where feed_type = p_feed_type and status = 'published'
        and place_ags = any (v_places)
        and not coalesce(account_id = any (v_hide), false)
        and not (account_id is null and lower(wallet_address) = any (v_hide_wallets))
        and pinned_until > now()
      order by pinned_until desc
    ) s;
  end if;

  select coalesce(array_agg(id order by ord), '{}') into v_rest_ids
  from unnest(v_page_ids) with ordinality as t(id, ord)
  where id <> all (v_pinned_ids);

  v_ids := v_pinned_ids || v_rest_ids;

  if coalesce(array_length(v_ids, 1), 0) > 0 then
    select coalesce(jsonb_agg(public.feed_post_json(p, true) order by t.ord), '[]'::jsonb)
    into v_posts
    from unnest(v_ids) with ordinality as t(id, ord)
    join public.posts p on p.id = t.id;

    select coalesce(array_agg(x), '{}') into v_target_ids
    from (
      select unnest(v_ids) as x
      union
      select quoted_post_id from public.posts
      where id = any (v_ids) and quoted_post_id is not null
    ) s(x);

    if v_wallet is not null then
      select coalesce(jsonb_agg(distinct pl.post_id), '[]'::jsonb) into v_liked
      from public.post_likes pl
      where lower(pl.wallet_address) = v_wallet
        and pl.post_id = any (v_target_ids);

      select coalesce(jsonb_agg(distinct pr.quoted_post_id), '[]'::jsonb) into v_reposted
      from public.posts pr
      where lower(pr.wallet_address) = v_wallet
        and pr.post_type = 'repost' and pr.status = 'published'
        and pr.quoted_post_id = any (v_target_ids);
    end if;
  end if;

  return jsonb_build_object(
    'posts', v_posts,
    'has_more', coalesce(array_length(v_page_ids, 1), 0) = p_page_size,
    'liked_post_ids', v_liked,
    'reposted_post_ids', v_reposted
  );
end;
$function$;

grant execute on function public.get_feed_page(text, integer, integer, text, uuid[], text[]) to anon, authenticated;

-- Old 4-arg overload (clients with nothing hidden): same function, Röbel only.
create or replace function public.get_feed_page(
  p_feed_type text,
  p_page integer default 0,
  p_page_size integer default 15,
  p_wallet text default null
)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $function$
  select public.get_feed_page(p_feed_type, p_page, p_page_size, p_wallet, '{}'::uuid[], array['13071124']);
$function$;

-- 2. "Für Alle" push: Röbel posts only --------------------------------------------------
-- Patches the live function body in place (adds an early return) so its display-name,
-- routing and vault logic stay exactly as deployed.
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.notify_new_main_post'::regproc);
  if position('place_ags' in v_def) = 0 then
    v_def := replace(
      v_def,
      E'BEGIN\n  -- Display name',
      E'BEGIN\n  -- Ortis: only Röbel posts push (push tokens carry no place yet).\n  IF NEW.place_ags IS DISTINCT FROM ''13071124'' THEN\n    RETURN NEW;\n  END IF;\n\n  -- Display name'
    );
    if position('place_ags' in v_def) = 0 then
      raise exception 'notify_new_main_post: anchor not found, place guard not added';
    end if;
    execute v_def;
  end if;
end $$;
