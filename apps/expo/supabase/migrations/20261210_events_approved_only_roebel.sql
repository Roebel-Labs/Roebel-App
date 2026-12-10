-- The Röbel App (store build) lists every event with status 'approved' and has no place filter.
-- Events from other towns (Ortis town agents, Ortis users) must therefore never become 'approved':
-- they stay 'seeded' / 'pending', which only the Ortis client reads.
-- Guarantees "no event outside Röbel" for every installed app version, regardless of client code.
alter table public.events
  add constraint events_approved_only_roebel
  check (status is distinct from 'approved' or place_ags = '13071124');
