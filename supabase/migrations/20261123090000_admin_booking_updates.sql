alter table public.bookings
  add column if not exists intended_use text not null default 'Ikke angivet',
  add column if not exists people_count integer not null default 1,
  add column if not exists member_name text;

update public.bookings b
set member_name = p.full_name
from public.profiles p
where b.member_id = p.id and b.member_name is null;

update public.bookings
set member_name = 'Slettet medlem'
where member_name is null;

alter table public.bookings
  alter column member_id drop not null;

alter table public.bookings
  drop constraint if exists bookings_member_id_fkey;

alter table public.bookings
  add constraint bookings_member_id_fkey
  foreign key (member_id) references public.profiles(id) on delete set null;

alter table public.bookings
  drop constraint if exists bookings_people_count_check;

update public.bookings
set intended_use = 'Ikke angivet'
where char_length(intended_use) = 0;

alter table public.bookings
  add constraint bookings_people_count_check check (people_count > 0),
  add constraint bookings_intended_use_length_check check (char_length(intended_use) between 1 and 500);

alter table public.bookings
  alter column member_name set not null;

create table if not exists public.disabled_slots (
  venue_id bigint not null references public.venues(id) on delete cascade,
  start_time timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  primary key (venue_id, start_time),
  check (mod(extract(epoch from start_time)::numeric, 3600) = 0)
);

alter table public.disabled_slots enable row level security;

drop policy if exists "disabled_slots_admin_only" on public.disabled_slots;
create policy "disabled_slots_admin_only" on public.disabled_slots
for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles_admin_update" on public.profiles;
revoke all on function public.set_member_status(uuid, text) from public, anon, authenticated;

create or replace function public.available_slots(p_venue_id bigint, p_date date)
returns table(start_time timestamptz, available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  hours record;
  cursor_time timestamptz;
  close_time timestamptz;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'APPROVED'
  ) then
    raise exception 'Kontoen er ikke godkendt';
  end if;
  if not exists (
    select 1 from public.venues v
    where v.id = p_venue_id and (v.active or public.is_admin())
  ) then
    raise exception 'Lokationen er ikke tilgængelig';
  end if;

  select * into hours from public.opening_hours
  where venue_id = p_venue_id and weekday = extract(isodow from p_date)::smallint;
  if not found then return; end if;

  cursor_time := (p_date + hours.opens_at)::timestamp at time zone 'Europe/Copenhagen';
  close_time := (p_date + hours.closes_at)::timestamp at time zone 'Europe/Copenhagen';
  while cursor_time + interval '1 hour' <= close_time loop
    start_time := cursor_time;
    available := not exists (
      select 1 from public.booking_slots bs
      join public.bookings b on b.id = bs.booking_id
      where bs.venue_id = p_venue_id
        and bs.start_time = cursor_time
        and b.status in ('PENDING', 'APPROVED')
    ) and not exists (
      select 1 from public.disabled_slots ds
      where ds.venue_id = p_venue_id and ds.start_time = cursor_time
    );
    if cursor_time > now() then return next; end if;
    cursor_time := cursor_time + interval '1 hour';
  end loop;
end;
$$;

create or replace function public.create_booking(
  p_venue_id bigint,
  p_team_name text,
  p_starts timestamptz[],
  p_start timestamptz,
  p_end timestamptz,
  p_intended_use text,
  p_people_count integer
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  booking_id bigint;
  slot_start timestamptz;
  booking_profile record;
  venue_capacity integer;
  first_slot timestamptz;
  last_slot timestamptz;
  slot_count bigint;
  unique_slot_count bigint;
begin
  select * into booking_profile from public.profiles where id = auth.uid();
  if booking_profile.account_status is distinct from 'APPROVED' then
    raise exception 'Kontoen er ikke godkendt';
  end if;
  if coalesce(array_length(p_starts, 1), 0) = 0 or array_ndims(p_starts) <> 1 then
    raise exception 'Vælg mindst en time';
  end if;
  if trim(coalesce(p_team_name, '')) = '' then
    raise exception 'Holdnavn er påkrævet';
  end if;
  if trim(coalesce(p_intended_use, '')) = '' or char_length(p_intended_use) > 500 then
    raise exception 'Beskriv formålet med højst 500 tegn';
  end if;
  if p_people_count is null or p_people_count < 1 then
    raise exception 'Antal personer skal være mindst 1';
  end if;

  select v.capacity into venue_capacity
  from public.venues v
  where v.id = p_venue_id and v.active
  for update;
  if not found then
    raise exception 'Lokationen er ikke tilgængelig';
  end if;
  if p_people_count > venue_capacity then
    raise exception 'Antal personer overstiger lokationens kapacitet';
  end if;

  select min(requested.slot_start), max(requested.slot_start),
    count(*), count(distinct requested.slot_start)
  into first_slot, last_slot, slot_count, unique_slot_count
  from unnest(p_starts) as requested(slot_start);
  if slot_count <> unique_slot_count then
    raise exception 'Vælg hvert tidsrum kun én gang';
  end if;
  if exists (
    select 1 from unnest(p_starts) requested(slot_start)
    where (requested.slot_start at time zone 'Europe/Copenhagen')::date
      <> (first_slot at time zone 'Europe/Copenhagen')::date
  ) then
    raise exception 'Alle tidsrum skal være på samme dato';
  end if;
  if p_start is distinct from first_slot
    or p_end is distinct from last_slot + interval '1 hour' then
    raise exception 'Bookingens start og sluttid passer ikke til de valgte tider';
  end if;

  foreach slot_start in array p_starts loop
    if not exists (
      select 1
      from public.available_slots(
        p_venue_id,
        (slot_start at time zone 'Europe/Copenhagen')::date
      ) candidate
      where candidate.start_time = slot_start and candidate.available
    ) then
      raise exception 'Et eller flere tidsrum er ugyldige, optaget eller blokeret';
    end if;
  end loop;

  insert into public.bookings(
    member_id, member_name, venue_id, team_name, start_time, end_time, intended_use, people_count
  ) values (
    auth.uid(), booking_profile.full_name, p_venue_id, trim(p_team_name),
    first_slot, last_slot + interval '1 hour', trim(p_intended_use), p_people_count
  ) returning id into booking_id;

  foreach slot_start in array p_starts loop
    insert into public.booking_slots(booking_id, venue_id, start_time, end_time)
    values (booking_id, p_venue_id, slot_start, slot_start + interval '1 hour');
  end loop;
  return booking_id;
end;
$$;

drop function if exists public.create_booking(bigint, text, timestamptz[], timestamptz, timestamptz);
revoke all on function public.create_booking(bigint, text, timestamptz[], timestamptz, timestamptz, text, integer) from public, anon;
grant execute on function public.create_booking(bigint, text, timestamptz[], timestamptz, timestamptz, text, integer) to authenticated;

create or replace function public.admin_calendar_slots(p_venue_id bigint, p_date date)
returns table(
  start_time timestamptz,
  disabled boolean,
  block_reason text,
  booking_id bigint,
  booking_status text,
  team_name text,
  member_name text,
  intended_use text,
  people_count integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  hours record;
  cursor_time timestamptz;
  close_time timestamptz;
begin
  if not public.is_admin() then raise exception 'Kun administrator'; end if;
  select * into hours from public.opening_hours
  where venue_id = p_venue_id and weekday = extract(isodow from p_date)::smallint;
  if not found then return; end if;

  cursor_time := (p_date + hours.opens_at)::timestamp at time zone 'Europe/Copenhagen';
  close_time := (p_date + hours.closes_at)::timestamp at time zone 'Europe/Copenhagen';
  while cursor_time + interval '1 hour' <= close_time loop
    start_time := cursor_time;
    select ds.reason into block_reason
    from public.disabled_slots ds
    where ds.venue_id = p_venue_id and ds.start_time = cursor_time;
    disabled := found;

    select b.id, b.status, b.team_name, coalesce(p.full_name, b.member_name),
      b.intended_use, b.people_count
    into booking_id, booking_status, team_name, member_name, intended_use, people_count
    from public.booking_slots bs
    join public.bookings b on b.id = bs.booking_id and b.status in ('PENDING', 'APPROVED')
    left join public.profiles p on p.id = b.member_id
    where bs.venue_id = p_venue_id and bs.start_time = cursor_time
    limit 1;
    return next;
    cursor_time := cursor_time + interval '1 hour';
  end loop;
end;
$$;

revoke all on function public.admin_calendar_slots(bigint, date) from public, anon;
grant execute on function public.admin_calendar_slots(bigint, date) to authenticated;

create or replace function public.set_slot_disabled(
  p_venue_id bigint,
  p_start_time timestamptz,
  p_disabled boolean,
  p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  local_start timestamp;
  is_open_slot boolean;
begin
  if not public.is_admin() then raise exception 'Kun administrator'; end if;
  if date_trunc('hour', p_start_time) <> p_start_time then
    raise exception 'Vælg en hel time';
  end if;
  if p_disabled and p_start_time <= now() then
    raise exception 'Et tidsrum kan kun lukkes før det begynder';
  end if;

  perform 1 from public.venues where id = p_venue_id for update;
  if not found then raise exception 'Lokationen findes ikke'; end if;

  local_start := p_start_time at time zone 'Europe/Copenhagen';
  select exists (
    select 1 from public.opening_hours oh
    where oh.venue_id = p_venue_id
      and oh.weekday = extract(isodow from local_start)::smallint
      and local_start::time >= oh.opens_at
      and (local_start::time + interval '1 hour') <= oh.closes_at
  ) into is_open_slot;
  if not is_open_slot then raise exception 'Tiden ligger uden for åbningstiden'; end if;

  if p_disabled then
    insert into public.disabled_slots(venue_id, start_time, reason)
    values (p_venue_id, p_start_time, nullif(trim(p_reason), ''))
    on conflict (venue_id, start_time)
    do update set reason = excluded.reason;
  else
    delete from public.disabled_slots
    where venue_id = p_venue_id and start_time = p_start_time;
  end if;
end;
$$;

revoke all on function public.set_slot_disabled(bigint, timestamptz, boolean, text) from public, anon;
grant execute on function public.set_slot_disabled(bigint, timestamptz, boolean, text) to authenticated;
