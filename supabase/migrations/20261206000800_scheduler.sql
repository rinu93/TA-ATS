-- =============================================================================
-- Scheduler: interview rooms, scheduling rules, time away, interviews and
-- their panels, slot suggestions, conflicts, the scheduling queue and
-- candidate self-scheduling.
--
-- Rules live here, not only in the UI:
--   * a room can never be double-booked (exclusion constraint);
--   * a required interviewer must be free (with the buffer), not away, and
--     under their daily limit when an interview is booked;
--   * interviews happen on working days, inside working hours, with notice;
--   * candidates book only from the slots they were offered, through a token.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

-- -----------------------------------------------------------------------------
-- Scheduling rules (one row). Admins edit them in Settings.
-- -----------------------------------------------------------------------------
create table public.scheduling_settings (
  id                           boolean primary key default true check (id),
  timezone                     text not null default 'Asia/Kolkata',
  work_days                    integer[] not null default '{1,2,3,4,5}'
                                 check (work_days <@ '{1,2,3,4,5,6,7}' and cardinality(work_days) >= 1),
  day_start                    time not null default '10:00',
  day_end                      time not null default '18:00',
  slot_step_minutes            integer not null default 30 check (slot_step_minutes between 15 and 120),
  buffer_minutes               integer not null default 15 check (buffer_minutes between 0 and 120),
  max_per_interviewer_per_day  integer not null default 3 check (max_per_interviewer_per_day between 1 and 12),
  min_notice_hours             integer not null default 4 check (min_notice_hours between 0 and 168),
  self_schedule_hold_hours     integer not null default 48 check (self_schedule_hold_hours between 1 and 336),
  updated_at                   timestamptz not null default now(),
  check (day_end > day_start)
);

insert into public.scheduling_settings (id) values (true) on conflict do nothing;

create trigger set_updated_at before update on public.scheduling_settings
  for each row execute function public.set_updated_at();

alter table public.scheduling_settings enable row level security;

create policy "staff read scheduling_settings" on public.scheduling_settings
  for select to authenticated using (public.is_staff());

create policy "admins manage scheduling_settings" on public.scheduling_settings
  for all to authenticated
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

-- -----------------------------------------------------------------------------
-- Interview rooms, per office.
-- -----------------------------------------------------------------------------
create table public.interview_rooms (
  id           uuid primary key default gen_random_uuid(),
  location_id  uuid not null references public.locations (id) on delete cascade,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  floor        text check (char_length(floor) <= 40),
  seats        integer not null default 4 check (seats between 1 and 100),
  has_screen   boolean not null default false,
  is_active    boolean not null default true,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index interview_rooms_location_idx on public.interview_rooms (location_id, position);

create trigger set_updated_at before update on public.interview_rooms
  for each row execute function public.set_updated_at();

alter table public.interview_rooms enable row level security;

create policy "staff read interview_rooms" on public.interview_rooms
  for select to authenticated using (public.is_staff());

create policy "admins manage interview_rooms" on public.interview_rooms
  for all to authenticated
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

-- -----------------------------------------------------------------------------
-- Time away: leave, travel, blocked focus time. Each person manages their own;
-- schedulers, recruiters and admins can add it for anyone.
-- -----------------------------------------------------------------------------
create table public.staff_time_away (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  reason      text check (char_length(reason) <= 200),
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index staff_time_away_profile_idx on public.staff_time_away (profile_id, starts_at);

alter table public.staff_time_away enable row level security;

create policy "staff read staff_time_away" on public.staff_time_away
  for select to authenticated using (public.is_staff());

create policy "staff manage own time away" on public.staff_time_away
  for all to authenticated
  using (public.is_staff()
         and (profile_id = auth.uid() or public.has_role('admin', 'recruiter', 'scheduler')))
  with check (public.is_staff()
              and (profile_id = auth.uid() or public.has_role('admin', 'recruiter', 'scheduler')));

-- -----------------------------------------------------------------------------
-- Interviews.
--
-- status:
--   awaiting_candidate  slots offered; the candidate picks one through a link
--   scheduled           booked
--   completed / no_show after the interview
--   cancelled
-- -----------------------------------------------------------------------------
create table public.interviews (
  id                        uuid primary key default gen_random_uuid(),
  application_id            uuid not null references public.applications (id) on delete cascade,
  stage_id                  uuid references public.pipeline_stages (id) on delete set null,
  status                    text not null default 'scheduled'
                              check (status in ('awaiting_candidate', 'scheduled', 'completed',
                                                'cancelled', 'no_show')),
  mode                      text not null check (mode in ('f2f', 'virtual')),
  duration_minutes          integer not null check (duration_minutes between 15 and 480),
  starts_at                 timestamptz,
  ends_at                   timestamptz,
  location_id               uuid references public.locations (id) on delete set null,
  room_id                   uuid references public.interview_rooms (id) on delete set null,
  meeting_url               text check (meeting_url ~ '^https://' and char_length(meeting_url) <= 500),
  offered_slots             timestamptz[] not null default '{}',
  self_schedule_token       uuid unique,
  self_schedule_expires_at  timestamptz,
  candidate_note            text check (char_length(candidate_note) <= 1000),
  booked_by_candidate       boolean not null default false,
  notes                     text check (char_length(notes) <= 5000),
  cancel_reason             text check (char_length(cancel_reason) <= 500),
  created_by                uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint interviews_booked_has_time
    check (status = 'awaiting_candidate' or starts_at is not null),
  constraint interviews_virtual_has_no_room
    check (mode = 'f2f' or room_id is null),
  constraint interviews_no_room_double_booking
    exclude using gist (room_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status = 'scheduled' and room_id is not null)
);

create index interviews_application_idx on public.interviews (application_id, created_at);
create index interviews_starts_idx on public.interviews (starts_at) where status = 'scheduled';

-- ends_at always follows starts_at + duration.
create or replace function public.set_interview_end()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ends_at := case when new.starts_at is null then null
                      else new.starts_at + make_interval(mins => new.duration_minutes) end;
  return new;
end;
$$;

create trigger set_interview_end
  before insert or update of starts_at, duration_minutes on public.interviews
  for each row execute function public.set_interview_end();

create trigger set_updated_at before update on public.interviews
  for each row execute function public.set_updated_at();

create table public.interview_panelists (
  interview_id  uuid not null references public.interviews (id) on delete cascade,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  is_required   boolean not null default true,
  focus         text check (char_length(focus) <= 120),
  primary key (interview_id, profile_id)
);

create index interview_panelists_profile_idx on public.interview_panelists (profile_id);

-- Staff read everything; changes go through the functions below only.
alter table public.interviews enable row level security;
alter table public.interview_panelists enable row level security;

create policy "staff read interviews" on public.interviews
  for select to authenticated using (public.is_staff());

create policy "staff read interview_panelists" on public.interview_panelists
  for select to authenticated using (public.is_staff());

-- -----------------------------------------------------------------------------
-- Helpers. Internal: not callable through the API.
-- -----------------------------------------------------------------------------
create or replace function public.require_scheduler()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.has_role('admin', 'recruiter', 'scheduler') then
    raise exception using errcode = '42501',
      message = 'Only admins, recruiters and schedulers can schedule interviews';
  end if;
end;
$$;

-- Is every person in p_panel free from p_start to p_end? Free means: no other
-- booked interview within the buffer, no time away, and under the daily limit.
create or replace function public.panel_is_free(
  p_panel    uuid[],
  p_start    timestamptz,
  p_end      timestamptz,
  p_exclude  uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select * from public.scheduling_settings where id)
  select not exists (
    select 1
    from s, unnest(coalesce(p_panel, '{}')) as pid
    where exists (
            select 1
            from public.interview_panelists ip
            join public.interviews i on i.id = ip.interview_id
            where ip.profile_id = pid
              and i.status = 'scheduled'
              and i.id is distinct from p_exclude
              and i.starts_at < p_end + make_interval(mins => s.buffer_minutes)
              and i.ends_at > p_start - make_interval(mins => s.buffer_minutes))
       or exists (
            select 1 from public.staff_time_away t
            where t.profile_id = pid and t.starts_at < p_end and t.ends_at > p_start)
       or (select count(*)
             from public.interview_panelists ip
             join public.interviews i on i.id = ip.interview_id
            where ip.profile_id = pid
              and i.status = 'scheduled'
              and i.id is distinct from p_exclude
              and (i.starts_at at time zone s.timezone)::date
                  = (p_start at time zone s.timezone)::date) >= s.max_per_interviewer_per_day
  )
$$;

-- The smallest free active room at a location (with a screen if asked).
create or replace function public.free_room(
  p_location_id  uuid,
  p_start        timestamptz,
  p_end          timestamptz,
  p_need_screen  boolean default false,
  p_exclude      uuid default null
)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.interview_rooms r
  where r.location_id = p_location_id
    and r.is_active
    and (r.has_screen or not coalesce(p_need_screen, false))
    and not exists (
      select 1 from public.interviews i
      where i.room_id = r.id
        and i.status = 'scheduled'
        and i.id is distinct from p_exclude
        and i.starts_at < p_end and i.ends_at > p_start)
  order by r.seats, r.position, r.name
  limit 1
$$;

-- Is p_start a working-hours start time with enough notice?
create or replace function public.is_bookable_time(p_start timestamptz, p_duration_minutes integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_start >= now() + make_interval(hours => s.min_notice_hours)
     and extract(isodow from (p_start at time zone s.timezone))::int = any (s.work_days)
     and (p_start at time zone s.timezone)::time >= s.day_start
     and ((p_start at time zone s.timezone) + make_interval(mins => p_duration_minutes))::time
         <= s.day_end
     and ((p_start at time zone s.timezone) + make_interval(mins => p_duration_minutes))::date
         = (p_start at time zone s.timezone)::date
  from public.scheduling_settings s
  where s.id
$$;

revoke all on function public.panel_is_free(uuid[], timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.free_room(uuid, timestamptz, timestamptz, boolean, uuid) from public, anon, authenticated;
revoke all on function public.is_bookable_time(timestamptz, integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Slot suggestions: every start time in the next p_days working days when the
-- required panel is free (and, face to face, a room at the location is free).
-- panel_load = the panel's booked interviews that ISO week (lower is kinder).
-- -----------------------------------------------------------------------------
create or replace function public.suggest_interview_slots(
  p_panel             uuid[],
  p_duration_minutes  integer,
  p_location_id       uuid default null,
  p_need_screen       boolean default false,
  p_from              date default null,
  p_days              integer default 7,
  p_exclude_interview uuid default null,
  p_limit             integer default 60
)
returns table (
  starts_at   timestamptz,
  ends_at     timestamptz,
  room_id     uuid,
  room_name   text,
  panel_load  integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.scheduling_settings;
  v_from date;
begin
  perform public.require_scheduler();
  if p_duration_minutes is null or p_duration_minutes not between 15 and 480 then
    raise exception using errcode = '22023', message = 'Duration must be 15 to 480 minutes';
  end if;
  select * into s from public.scheduling_settings where id;
  v_from := greatest(coalesce(p_from, (now() at time zone s.timezone)::date),
                     (now() at time zone s.timezone)::date);

  return query
  with candidates as (
    select ((d::date + s.day_start + make_interval(mins => m)) at time zone s.timezone) as st
    from generate_series(v_from::timestamp, (v_from + (least(greatest(p_days, 1), 31) - 1))::timestamp, interval '1 day') as d,
         generate_series(0,
                         (extract(epoch from (s.day_end - s.day_start)) / 60)::int - p_duration_minutes,
                         s.slot_step_minutes) as m
    where extract(isodow from d)::int = any (s.work_days)
  ),
  free as (
    select c.st,
           c.st + make_interval(mins => p_duration_minutes) as en
    from candidates c
    where c.st >= now() + make_interval(hours => s.min_notice_hours)
      and public.panel_is_free(p_panel, c.st, c.st + make_interval(mins => p_duration_minutes),
                               p_exclude_interview)
  ),
  roomed as (
    select f.st, f.en,
           case when p_location_id is null then null
                else public.free_room(p_location_id, f.st, f.en, p_need_screen, p_exclude_interview)
           end as rid
    from free f
  )
  select r.st, r.en, r.rid, ir.name,
         (select count(*)::int
            from public.interview_panelists ip
            join public.interviews i on i.id = ip.interview_id
           where ip.profile_id = any (coalesce(p_panel, '{}'))
             and i.status = 'scheduled'
             and date_trunc('week', i.starts_at at time zone s.timezone)
                 = date_trunc('week', r.st at time zone s.timezone))
  from roomed r
  left join public.interview_rooms ir on ir.id = r.rid
  where p_location_id is null or r.rid is not null
  order by r.st
  limit least(greatest(coalesce(p_limit, 60), 1), 200);
end;
$$;

revoke all on function public.suggest_interview_slots(uuid[], integer, uuid, boolean, date, integer, uuid, integer) from public, anon;
grant execute on function public.suggest_interview_slots(uuid[], integer, uuid, boolean, date, integer, uuid, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Book an interview, or offer the candidate slots to choose from.
--
-- p_panel: [{"profile_id": uuid, "is_required": bool, "focus": text}, ...]
-- Either p_starts_at (book now) or p_offered_slots (self-schedule) is given.
-- Returns the interview id.
-- -----------------------------------------------------------------------------
create or replace function public.schedule_interview(
  p_application_id    uuid,
  p_mode              text,
  p_duration_minutes  integer,
  p_panel             jsonb,
  p_starts_at         timestamptz default null,
  p_offered_slots     timestamptz[] default null,
  p_location_id       uuid default null,
  p_room_id           uuid default null,
  p_meeting_url       text default null,
  p_notes             text default null,
  p_need_screen       boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s           public.scheduling_settings;
  v_app       record;
  v_required  uuid[];
  v_all       uuid[];
  v_location  uuid;
  v_room      uuid;
  v_id        uuid;
  v_slot      timestamptz;
begin
  perform public.require_scheduler();
  select * into s from public.scheduling_settings where id;

  select a.id, a.status, a.current_stage_id, st.category
    into v_app
  from public.applications a
  join public.pipeline_stages st on st.id = a.current_stage_id
  where a.id = p_application_id
  for update of a;
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found';
  end if;
  if v_app.status <> 'active' then
    raise exception using errcode = '22023', message = 'Only active applications can be scheduled';
  end if;
  if v_app.category not in ('screening', 'interview', 'assessment', 'offer') then
    raise exception using errcode = '22023',
      message = 'Move the candidate to a screening, interview or offer stage first';
  end if;

  if p_mode not in ('f2f', 'virtual') then
    raise exception using errcode = '22023', message = 'Interview mode must be f2f or virtual';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 15 and 480 then
    raise exception using errcode = '22023', message = 'Duration must be 15 to 480 minutes';
  end if;
  if (p_starts_at is null) = (coalesce(cardinality(p_offered_slots), 0) = 0) then
    raise exception using errcode = '22023',
      message = 'Give either a start time or the slots to offer the candidate';
  end if;

  -- Panel: at least one person, all active staff, no duplicates.
  if p_panel is null or jsonb_typeof(p_panel) <> 'array' or jsonb_array_length(p_panel) = 0 then
    raise exception using errcode = '22023', message = 'Add at least one interviewer';
  end if;
  select array_agg((e->>'profile_id')::uuid),
         array_agg((e->>'profile_id')::uuid) filter (where coalesce((e->>'is_required')::boolean, true))
    into v_all, v_required
  from jsonb_array_elements(p_panel) e;
  if cardinality(v_all) <> (select count(distinct x) from unnest(v_all) x) then
    raise exception using errcode = '22023', message = 'An interviewer is listed twice';
  end if;
  if exists (select 1 from unnest(v_all) x
             where not exists (select 1 from public.profiles p where p.id = x and p.is_active)) then
    raise exception using errcode = '22023', message = 'Every interviewer must be an active staff member';
  end if;
  if coalesce(cardinality(v_required), 0) = 0 then
    raise exception using errcode = '22023', message = 'At least one interviewer must be required';
  end if;

  if exists (select 1 from public.interviews i
             where i.application_id = p_application_id
               and i.stage_id = v_app.current_stage_id
               and (i.status = 'awaiting_candidate'
                    or (i.status = 'scheduled' and i.ends_at > now()))) then
    raise exception using errcode = '23505',
      message = 'This candidate already has an interview at this stage. Reschedule it instead';
  end if;

  if p_mode = 'f2f' then
    v_location := coalesce(p_location_id,
                           (select r.location_id from public.interview_rooms r where r.id = p_room_id),
                           (select l.id from public.locations l where l.is_headquarters));
    if v_location is null then
      raise exception using errcode = '22023', message = 'Choose where the interview happens';
    end if;
  end if;

  if p_starts_at is not null then
    if not public.is_bookable_time(p_starts_at, p_duration_minutes) then
      raise exception using errcode = '23514',
        message = 'That time is outside working hours or too soon';
    end if;
    if not public.panel_is_free(v_required, p_starts_at,
                                p_starts_at + make_interval(mins => p_duration_minutes)) then
      raise exception using errcode = '23514',
        message = 'A required interviewer is busy, away or at their daily limit then';
    end if;
    if p_mode = 'f2f' then
      v_room := coalesce(p_room_id,
                         public.free_room(v_location, p_starts_at,
                                          p_starts_at + make_interval(mins => p_duration_minutes),
                                          p_need_screen));
      if v_room is null then
        raise exception using errcode = '23514', message = 'No room is free at that office then';
      end if;
    end if;
  else
    if cardinality(p_offered_slots) > 12 then
      raise exception using errcode = '22023', message = 'Offer at most 12 slots';
    end if;
    foreach v_slot in array p_offered_slots loop
      if not public.is_bookable_time(v_slot, p_duration_minutes) then
        raise exception using errcode = '23514',
          message = 'Every offered slot must be in working hours, with notice';
      end if;
    end loop;
  end if;

  begin
    insert into public.interviews
      (application_id, stage_id, status, mode, duration_minutes, starts_at,
       location_id, room_id, meeting_url, offered_slots,
       self_schedule_token, self_schedule_expires_at, notes)
    values (
      p_application_id, v_app.current_stage_id,
      case when p_starts_at is null then 'awaiting_candidate' else 'scheduled' end,
      p_mode, p_duration_minutes, p_starts_at,
      v_location, v_room, nullif(btrim(coalesce(p_meeting_url, '')), ''),
      coalesce((select array_agg(x order by x) from (select distinct x from unnest(p_offered_slots) x) u), '{}'),
      case when p_starts_at is null then gen_random_uuid() end,
      case when p_starts_at is null then
        least(now() + make_interval(hours => s.self_schedule_hold_hours),
              (select max(x) from unnest(p_offered_slots) x))
      end,
      nullif(btrim(coalesce(p_notes, '')), ''))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception using errcode = '23514', message = 'That room is already booked then';
  end;

  insert into public.interview_panelists (interview_id, profile_id, is_required, focus)
  select v_id, (e->>'profile_id')::uuid, coalesce((e->>'is_required')::boolean, true),
         nullif(btrim(coalesce(e->>'focus', '')), '')
  from jsonb_array_elements(p_panel) e;

  update public.applications set interview_mode = p_mode where id = p_application_id;
  return v_id;
end;
$$;

revoke all on function public.schedule_interview(uuid, text, integer, jsonb, timestamptz, timestamptz[], uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.schedule_interview(uuid, text, integer, jsonb, timestamptz, timestamptz[], uuid, uuid, text, text, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Move a booked (or awaiting) interview to a new time. Picks a free room at the
-- same office when it is face to face and no room is given.
-- -----------------------------------------------------------------------------
create or replace function public.reschedule_interview(
  p_interview_id  uuid,
  p_starts_at     timestamptz,
  p_room_id       uuid default null,
  p_meeting_url   text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i        public.interviews;
  v_required uuid[];
  v_end      timestamptz;
  v_room     uuid;
begin
  perform public.require_scheduler();
  select * into v_i from public.interviews where id = p_interview_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Interview not found';
  end if;
  if v_i.status not in ('scheduled', 'awaiting_candidate') then
    raise exception using errcode = '22023', message = 'Only upcoming interviews can be rescheduled';
  end if;
  if not public.is_bookable_time(p_starts_at, v_i.duration_minutes) then
    raise exception using errcode = '23514', message = 'That time is outside working hours or too soon';
  end if;

  v_end := p_starts_at + make_interval(mins => v_i.duration_minutes);
  select array_agg(profile_id) into v_required
  from public.interview_panelists where interview_id = p_interview_id and is_required;
  if not public.panel_is_free(v_required, p_starts_at, v_end, p_interview_id) then
    raise exception using errcode = '23514',
      message = 'A required interviewer is busy, away or at their daily limit then';
  end if;

  if v_i.mode = 'f2f' then
    v_room := coalesce(p_room_id, public.free_room(v_i.location_id, p_starts_at, v_end, false, p_interview_id));
    if v_room is null then
      raise exception using errcode = '23514', message = 'No room is free at that office then';
    end if;
  end if;

  begin
    update public.interviews
       set starts_at = p_starts_at,
           room_id = v_room,
           meeting_url = coalesce(nullif(btrim(coalesce(p_meeting_url, '')), ''), meeting_url),
           status = 'scheduled',
           self_schedule_expires_at = null,
           candidate_note = null
     where id = p_interview_id;
  exception when exclusion_violation then
    raise exception using errcode = '23514', message = 'That room is already booked then';
  end;
end;
$$;

revoke all on function public.reschedule_interview(uuid, timestamptz, uuid, text) from public, anon;
grant execute on function public.reschedule_interview(uuid, timestamptz, uuid, text) to authenticated;

-- Offer the candidate a fresh set of slots (a new link; the old one stops working).
create or replace function public.offer_interview_slots(p_interview_id uuid, p_slots timestamptz[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s       public.scheduling_settings;
  v_i     public.interviews;
  v_slot  timestamptz;
  v_token uuid := gen_random_uuid();
begin
  perform public.require_scheduler();
  select * into s from public.scheduling_settings where id;
  select * into v_i from public.interviews where id = p_interview_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Interview not found';
  end if;
  if v_i.status not in ('scheduled', 'awaiting_candidate') then
    raise exception using errcode = '22023', message = 'Only upcoming interviews can be rescheduled';
  end if;
  if coalesce(cardinality(p_slots), 0) not between 1 and 12 then
    raise exception using errcode = '22023', message = 'Offer between 1 and 12 slots';
  end if;
  foreach v_slot in array p_slots loop
    if not public.is_bookable_time(v_slot, v_i.duration_minutes) then
      raise exception using errcode = '23514',
        message = 'Every offered slot must be in working hours, with notice';
    end if;
  end loop;

  update public.interviews
     set status = 'awaiting_candidate',
         starts_at = null,
         room_id = null,
         offered_slots = (select array_agg(x order by x) from (select distinct x from unnest(p_slots) x) u),
         self_schedule_token = v_token,
         self_schedule_expires_at = least(now() + make_interval(hours => s.self_schedule_hold_hours),
                                          (select max(x) from unnest(p_slots) x)),
         candidate_note = null,
         booked_by_candidate = false
   where id = p_interview_id;
  return v_token;
end;
$$;

revoke all on function public.offer_interview_slots(uuid, timestamptz[]) from public, anon;
grant execute on function public.offer_interview_slots(uuid, timestamptz[]) to authenticated;

-- Record the outcome, or cancel.
create or replace function public.set_interview_status(
  p_interview_id uuid,
  p_status       text,
  p_reason       text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i public.interviews;
begin
  select * into v_i from public.interviews where id = p_interview_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Interview not found';
  end if;
  -- Schedulers record any outcome; a panelist can mark their own interview done.
  if not (public.has_role('admin', 'recruiter', 'scheduler')
          or (p_status = 'completed' and public.is_staff()
              and exists (select 1 from public.interview_panelists ip
                          where ip.interview_id = p_interview_id and ip.profile_id = auth.uid()))) then
    raise exception using errcode = '42501',
      message = 'Only admins, recruiters and schedulers can change this interview';
  end if;
  if p_status not in ('completed', 'no_show', 'cancelled') then
    raise exception using errcode = '22023', message = 'Status must be completed, no_show or cancelled';
  end if;
  if p_status = 'cancelled' and v_i.status not in ('scheduled', 'awaiting_candidate') then
    raise exception using errcode = '22023', message = 'Only upcoming interviews can be cancelled';
  end if;
  if p_status in ('completed', 'no_show') then
    if v_i.status not in ('scheduled', 'completed', 'no_show') then
      raise exception using errcode = '22023', message = 'Only booked interviews have an outcome';
    end if;
    if v_i.starts_at > now() then
      raise exception using errcode = '22023', message = 'This interview has not started yet';
    end if;
  end if;

  update public.interviews
     set status = p_status,
         cancel_reason = case when p_status = 'cancelled'
                              then nullif(btrim(coalesce(p_reason, '')), '') end,
         self_schedule_token = case when p_status = 'cancelled' then null else self_schedule_token end
   where id = p_interview_id;
end;
$$;

revoke all on function public.set_interview_status(uuid, text, text) from public, anon;
grant execute on function public.set_interview_status(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Candidate self-scheduling, through the token in their link. These are the
-- only scheduler functions anonymous visitors can call, and they reveal only
-- what the candidate needs: the role, the stage, who they meet and the slots.
-- -----------------------------------------------------------------------------
create or replace function public.get_self_schedule(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s       public.scheduling_settings;
  v_i     public.interviews;
  v_out   jsonb;
  v_req   uuid[];
begin
  if p_token is null then
    return null;
  end if;
  select * into s from public.scheduling_settings where id;
  select * into v_i from public.interviews where self_schedule_token = p_token;
  if not found then
    return null;
  end if;
  select array_agg(profile_id) into v_req
  from public.interview_panelists where interview_id = v_i.id and is_required;

  select jsonb_build_object(
    'status', v_i.status,
    'expired', v_i.status = 'awaiting_candidate'
               and v_i.self_schedule_expires_at is not null and v_i.self_schedule_expires_at < now(),
    'expires_at', v_i.self_schedule_expires_at,
    'can_change', v_i.status = 'scheduled' and v_i.starts_at > now() + interval '24 hours'
                  and cardinality(v_i.offered_slots) > 0,
    'candidate_first_name', c.first_name,
    'job_title', j.title,
    'stage_name', st.name,
    'stages', (select jsonb_agg(ps.name order by ps.position)
                 from public.pipeline_stages ps
                where ps.pipeline_id = st.pipeline_id and ps.category not in ('hired', 'rejected')),
    'stage_position', (select count(*) from public.pipeline_stages ps
                        where ps.pipeline_id = st.pipeline_id and ps.position < st.position
                          and ps.category not in ('hired', 'rejected')),
    'mode', v_i.mode,
    'duration_minutes', v_i.duration_minutes,
    'starts_at', v_i.starts_at,
    'ends_at', v_i.ends_at,
    'timezone', s.timezone,
    'meeting_url', case when v_i.status = 'scheduled' then v_i.meeting_url end,
    'candidate_note', v_i.candidate_note,
    'location', case when l.id is null then null else
                  jsonb_build_object('name', l.name, 'city', l.city, 'address', l.address) end,
    'room', case when r.id is null or v_i.status <> 'scheduled' then null else
              jsonb_build_object('name', r.name, 'floor', r.floor) end,
    'panel', (select jsonb_agg(jsonb_build_object('name', p.full_name, 'title', p.job_title,
                                                  'focus', ip.focus)
                               order by ip.is_required desc, p.full_name)
                from public.interview_panelists ip
                join public.profiles p on p.id = ip.profile_id
               where ip.interview_id = v_i.id),
    'slots', (select coalesce(jsonb_agg(x order by x), '[]'::jsonb)
                from unnest(v_i.offered_slots) x
               where x >= now() + make_interval(hours => s.min_notice_hours)
                 and x is distinct from v_i.starts_at
                 and public.panel_is_free(v_req, x, x + make_interval(mins => v_i.duration_minutes), v_i.id)
                 and (v_i.mode = 'virtual'
                      or public.free_room(v_i.location_id, x,
                                          x + make_interval(mins => v_i.duration_minutes),
                                          false, v_i.id) is not null))
  ) into v_out
  from public.applications a
  join public.candidates c on c.id = a.candidate_id
  join public.jobs j on j.id = a.job_id
  left join public.pipeline_stages st on st.id = v_i.stage_id
  left join public.locations l on l.id = v_i.location_id
  left join public.interview_rooms r on r.id = v_i.room_id
  where a.id = v_i.application_id;

  return v_out;
end;
$$;

-- The candidate picks one of their offered slots. They can also change a booked
-- slot up to 24 hours before it starts.
create or replace function public.book_self_schedule(p_token uuid, p_starts_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_i        public.interviews;
  v_required uuid[];
  v_end      timestamptz;
  v_room     uuid;
begin
  select * into v_i from public.interviews where self_schedule_token = p_token for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This scheduling link is not valid';
  end if;
  if v_i.status = 'awaiting_candidate' then
    if v_i.self_schedule_expires_at < now() then
      raise exception using errcode = '22023',
        message = 'This link has expired. Ask us for new times';
    end if;
  elsif v_i.status = 'scheduled' then
    if v_i.starts_at <= now() + interval '24 hours' then
      raise exception using errcode = '22023',
        message = 'Your interview is less than 24 hours away. Contact us to change it';
    end if;
  else
    raise exception using errcode = '22023', message = 'This interview can no longer be booked';
  end if;
  if not (p_starts_at = any (v_i.offered_slots)) then
    raise exception using errcode = '22023', message = 'Choose one of the times offered';
  end if;
  if not public.is_bookable_time(p_starts_at, v_i.duration_minutes) then
    raise exception using errcode = '23514', message = 'That time is no longer available';
  end if;

  v_end := p_starts_at + make_interval(mins => v_i.duration_minutes);
  select array_agg(profile_id) into v_required
  from public.interview_panelists where interview_id = v_i.id and is_required;
  if not public.panel_is_free(v_required, p_starts_at, v_end, v_i.id) then
    raise exception using errcode = '23514', message = 'That time was just taken. Pick another';
  end if;
  if v_i.mode = 'f2f' then
    v_room := public.free_room(v_i.location_id, p_starts_at, v_end, false, v_i.id);
    if v_room is null then
      raise exception using errcode = '23514', message = 'That time was just taken. Pick another';
    end if;
  end if;

  begin
    update public.interviews
       set status = 'scheduled',
           starts_at = p_starts_at,
           room_id = v_room,
           booked_by_candidate = true,
           candidate_note = null
     where id = v_i.id;
  exception when exclusion_violation then
    raise exception using errcode = '23514', message = 'That time was just taken. Pick another';
  end;

  return public.get_self_schedule(p_token);
end;
$$;

-- None of the times work: the candidate tells us when they can.
create or replace function public.request_other_times(p_token uuid, p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(p_message, '')), '') is null then
    raise exception using errcode = '22023', message = 'Tell us which days and times suit you';
  end if;
  update public.interviews
     set candidate_note = left(btrim(p_message), 1000)
   where self_schedule_token = p_token
     and status = 'awaiting_candidate';
  if not found then
    raise exception using errcode = 'P0002', message = 'This scheduling link is not valid';
  end if;
end;
$$;

revoke all on function public.get_self_schedule(uuid) from public;
revoke all on function public.book_self_schedule(uuid, timestamptz) from public;
revoke all on function public.request_other_times(uuid, text) from public;
grant execute on function public.get_self_schedule(uuid) to anon, authenticated;
grant execute on function public.book_self_schedule(uuid, timestamptz) to anon, authenticated;
grant execute on function public.request_other_times(uuid, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Conflicts among upcoming booked interviews: two interviews sharing someone
-- at overlapping times (each pair once), or an interview during time away.
-- Rooms can't clash: the exclusion constraint forbids it.
-- -----------------------------------------------------------------------------
create or replace view public.interview_conflicts
with (security_invoker = true)
as
select i.id         as interview_id,
       o.id         as other_interview_id,
       ip.profile_id,
       'panel_clash'::text as kind,
       greatest(i.starts_at, o.starts_at) as starts_at,
       null::text   as reason
from public.interviews i
join public.interview_panelists ip on ip.interview_id = i.id
join public.interview_panelists op on op.profile_id = ip.profile_id and op.interview_id <> i.id
join public.interviews o on o.id = op.interview_id
where i.status = 'scheduled' and o.status = 'scheduled'
  and i.id < o.id
  and i.starts_at < o.ends_at and o.starts_at < i.ends_at
  and i.ends_at > now()
union all
select i.id, null, ip.profile_id, 'time_away', i.starts_at, t.reason
from public.interviews i
join public.interview_panelists ip on ip.interview_id = i.id
join public.staff_time_away t on t.profile_id = ip.profile_id
where i.status = 'scheduled'
  and i.starts_at < t.ends_at and t.starts_at < i.ends_at
  and i.ends_at > now();

revoke all on public.interview_conflicts from public, anon;
grant select on public.interview_conflicts to authenticated;

-- -----------------------------------------------------------------------------
-- The scheduling queue: active candidates at a screening, interview or
-- assessment stage with nothing booked for that stage yet.
--   to_schedule      nothing booked or offered
--   with_candidate   slots offered, waiting for the candidate
--   candidate_asked  the candidate asked for other times
--   link_expired     the offered slots expired unused
-- -----------------------------------------------------------------------------
create or replace view public.scheduling_queue
with (security_invoker = true)
as
select a.id                    as application_id,
       a.candidate_id,
       c.first_name,
       c.last_name,
       a.job_id,
       j.title                 as job_title,
       j.requisition_code,
       j.recruiter_id,
       j.hiring_manager_id,
       st.id                   as stage_id,
       st.name                 as stage_name,
       st.category             as stage_category,
       coalesce(a.interview_mode, nullif(st.interview_mode, 'either')) as interview_mode,
       a.stage_entered_at,
       case when st.sla_days is null then null
            else a.stage_entered_at + make_interval(days => st.sla_days) end as sla_due_at,
       pend.id                 as interview_id,
       pend.self_schedule_expires_at,
       pend.candidate_note,
       pend.created_at         as requested_at,
       case
         when pend.id is null then 'to_schedule'
         when pend.candidate_note is not null then 'candidate_asked'
         when pend.self_schedule_expires_at < now() then 'link_expired'
         else 'with_candidate'
       end                     as queue_state
from public.applications a
join public.candidates c on c.id = a.candidate_id
join public.jobs j on j.id = a.job_id
join public.pipeline_stages st on st.id = a.current_stage_id
left join lateral (
  select i.id, i.self_schedule_expires_at, i.candidate_note, i.created_at
  from public.interviews i
  where i.application_id = a.id and i.stage_id = a.current_stage_id
    and i.status = 'awaiting_candidate'
  order by i.created_at desc
  limit 1
) pend on true
where a.status = 'active'
  and st.category in ('screening', 'interview', 'assessment')
  and not exists (
    select 1 from public.interviews i
    where i.application_id = a.id and i.stage_id = a.current_stage_id
      and i.status in ('scheduled', 'completed'));

revoke all on public.scheduling_queue from public, anon;
grant select on public.scheduling_queue to authenticated;

comment on view public.scheduling_queue is
  'Candidates who need an interview booked at their current stage.';
comment on view public.interview_conflicts is
  'Upcoming booked interviews that clash for an interviewer.';
