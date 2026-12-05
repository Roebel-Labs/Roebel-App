-- Real flyers for events, submitted from the event page ("Eigenes Plakat einreichen").
-- Anyone signed in may submit; nothing goes live until an admin approves it in
-- /admin/dashboard/events/poster (approval sets events.image_url and keeps the previous
-- image, e.g. an AI flyer, in original_image_url). Crawled events have no owner yet, so
-- review is the only gate against wrong or spam images.
create table if not exists public.event_poster_submissions (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.events(id) on delete cascade,
  image_url     text not null,
  submitted_by  text,           -- wallet address of the submitter (unverified, for contact only)
  note          text,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz
);

create index if not exists event_poster_submissions_status_idx
  on public.event_poster_submissions (status, created_at desc);

alter table public.event_poster_submissions enable row level security;

-- The app may only file new pending submissions for images in our own storage; reading,
-- approving and rejecting happen with the service role (admin dashboard).
drop policy if exists event_poster_submissions_insert on public.event_poster_submissions;
create policy event_poster_submissions_insert on public.event_poster_submissions
  for insert to anon, authenticated
  with check (
    status = 'pending'
    and reviewed_at is null
    and image_url like 'https://wwbeqhkslxdxhktqzqti.supabase.co/storage/v1/object/public/images/poster-submissions/%'
    and char_length(coalesce(note, '')) <= 500
  );
grant insert on public.event_poster_submissions to anon, authenticated;
