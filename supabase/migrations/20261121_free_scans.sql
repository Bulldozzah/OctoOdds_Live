-- Free-tier scan allowance: 3 live scans (one league each) until the account
-- pays, at most one per 24 hours. A payment (a newer
-- profiles.subscription_started_at) wipes the count, so an account whose month
-- has lapsed gets 3 fresh free scans. Run in the Supabase SQL editor (shared
-- OctoOdds project); safe to run again.
-- The odds proxy calls consume_free_scan() with the caller's own token, and the
-- table has no write policies, so the count can't be edited from the browser.
-- There is deliberately no refund function: anything the proxy could call with
-- the user's token, the user could call too.

create table if not exists public.free_scan_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  scans_used integer not null default 0,
  last_scan_at timestamptz
);

alter table public.free_scan_usage enable row level security;

drop policy if exists "read own free scans" on public.free_scan_usage;
create policy "read own free scans" on public.free_scan_usage
  for select using (auth.uid() = user_id);

create or replace function public.consume_free_scan(
  max_scans integer default 3,
  cooldown_hours integer default 24
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.free_scan_usage;
  paid_at timestamptz;
  next_at timestamptz;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  insert into public.free_scan_usage (user_id) values (uid) on conflict do nothing;
  select * into r from public.free_scan_usage where user_id = uid for update;

  -- Paid since the last free scan: start the allowance again.
  select subscription_started_at into paid_at from public.profiles where id = uid;
  if r.last_scan_at is not null and paid_at is not null and paid_at > r.last_scan_at then
    update public.free_scan_usage set scans_used = 0, last_scan_at = null where user_id = uid;
    r.scans_used := 0;
    r.last_scan_at := null;
  end if;

  if r.scans_used >= max_scans then
    return jsonb_build_object('allowed', false, 'reason', 'lifetime', 'used', r.scans_used);
  end if;

  if r.last_scan_at is not null then
    next_at := r.last_scan_at + make_interval(hours => cooldown_hours);
    if next_at > now() then
      return jsonb_build_object(
        'allowed', false, 'reason', 'cooldown', 'used', r.scans_used, 'next_at', next_at
      );
    end if;
  end if;

  update public.free_scan_usage
     set scans_used = scans_used + 1, last_scan_at = now()
   where user_id = uid;

  return jsonb_build_object('allowed', true, 'used', r.scans_used + 1);
end;
$$;

revoke all on function public.consume_free_scan(integer, integer) from public, anon;
grant execute on function public.consume_free_scan(integer, integer) to authenticated;
