-- =============================================================================
-- Requisitions: Expected TAT, kick-off / hiring sign-off, interview mode,
-- offer steps and each user's theme.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Theme preference. Users already update their own profile row through RLS
-- ("users update own profile"), which forbids changing their own role.
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column theme text not null default 'night-campfire'
    check (theme in ('night-campfire', 'night-forest', 'night-ride', 'night-flight',
                     'night-island', 'light-mountains', 'light-ocean'));

-- -----------------------------------------------------------------------------
-- Interview mode. Stages carry the usual mode; an application carries the mode
-- of its current or next interview (face to face or virtual).
-- -----------------------------------------------------------------------------
alter table public.pipeline_stages
  add column interview_mode text check (interview_mode in ('f2f', 'virtual', 'either'));

-- Offer steps: discussion -> details -> approvals -> extended (draft & extend).
alter table public.applications
  add column interview_mode text check (interview_mode in ('f2f', 'virtual')),
  add column offer_step text check (offer_step in ('discussion', 'details', 'approvals', 'extended'));

-- On a stage change: the interview mode follows the new stage's usual mode when
-- it has a fixed one; the offer step starts at "discussion" in an offer stage
-- and is cleared anywhere else.
create or replace function public.reset_stage_details()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_stage record;
begin
  if new.current_stage_id is null
     or (tg_op = 'UPDATE' and new.current_stage_id is not distinct from old.current_stage_id) then
    return new;
  end if;
  select s.category, s.interview_mode into v_stage
  from public.pipeline_stages s where s.id = new.current_stage_id;

  new.interview_mode := case when v_stage.interview_mode in ('f2f', 'virtual')
                             then v_stage.interview_mode end;
  if v_stage.category = 'offer' then
    new.offer_step := coalesce(new.offer_step, 'discussion');
  else
    new.offer_step := null;
  end if;
  return new;
end;
$$;

create trigger reset_stage_details
  before insert or update of current_stage_id on public.applications
  for each row execute function public.reset_stage_details();

-- Set the interview mode (admins, recruiters, schedulers) and/or the offer step
-- (admins, recruiters). Runs with the caller's rights plus these checks.
create or replace function public.set_application_details(
  p_application_id uuid,
  p_interview_mode text default null,
  p_offer_step text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.stage_category;
  v_status public.application_status;
begin
  if not public.has_role('admin', 'recruiter', 'scheduler') then
    raise exception using errcode = '42501',
      message = 'Only admins, recruiters and schedulers can change interview details';
  end if;

  select s.category, a.status into v_category, v_status
  from public.applications a
  join public.pipeline_stages s on s.id = a.current_stage_id
  where a.id = p_application_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found';
  end if;
  if v_status <> 'active' then
    raise exception using errcode = '22023', message = 'Only active applications can be changed';
  end if;

  if p_interview_mode is not null then
    if p_interview_mode not in ('f2f', 'virtual') then
      raise exception using errcode = '22023', message = 'Interview mode must be f2f or virtual';
    end if;
    update public.applications set interview_mode = p_interview_mode where id = p_application_id;
  end if;

  if p_offer_step is not null then
    if not public.has_role('admin', 'recruiter') then
      raise exception using errcode = '42501',
        message = 'Only admins and recruiters can change the offer step';
    end if;
    if v_category <> 'offer' then
      raise exception using errcode = '22023',
        message = 'The offer step can only be set while the candidate is at an offer stage';
    end if;
    update public.applications set offer_step = p_offer_step where id = p_application_id;
  end if;
end;
$$;

revoke all on function public.set_application_details(uuid, text, text) from public, anon;
grant execute on function public.set_application_details(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Requisition dates. Expected TAT is agreed at kick-off; the target close date
-- is the open date plus the Expected TAT.
-- -----------------------------------------------------------------------------
alter table public.jobs
  add column opened_at date not null default current_date,
  add column expected_tat_days integer check (expected_tat_days between 1 and 365),
  add column target_close_date date
    generated always as (opened_at + expected_tat_days) stored,
  add column closed_at timestamptz;

-- Record when a job closes (and forget it if it reopens).
create or replace function public.track_job_closed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('closed', 'archived') then
    if tg_op = 'INSERT' or old.status not in ('closed', 'archived') then
      new.closed_at := coalesce(new.closed_at, now());
    end if;
  else
    new.closed_at := null;
  end if;
  return new;
end;
$$;

create trigger track_job_closed
  before insert or update of status on public.jobs
  for each row execute function public.track_job_closed();

-- -----------------------------------------------------------------------------
-- Kick-off meeting: one per requisition. Intake (must-haves, nice-to-haves),
-- sourcing plan, the meeting and its notes.
-- -----------------------------------------------------------------------------
create table public.requisition_kickoffs (
  job_id            uuid primary key references public.jobs (id) on delete cascade,
  meeting_at        timestamptz,
  meeting_location  text check (char_length(meeting_location) <= 200),
  attendees         text check (char_length(attendees) <= 1000),
  must_haves        text[] not null default '{}',
  nice_to_haves     text[] not null default '{}',
  sourcing_plan     text check (char_length(sourcing_plan) <= 5000),
  notes             text check (char_length(notes) <= 10000),
  held_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger set_updated_at before update on public.requisition_kickoffs
  for each row execute function public.set_updated_at();

alter table public.requisition_kickoffs enable row level security;

create policy "staff read requisition_kickoffs" on public.requisition_kickoffs
  for select to authenticated using (public.is_staff());

create policy "recruiters manage requisition_kickoffs" on public.requisition_kickoffs
  for all to authenticated
  using (public.has_role('admin', 'recruiter'))
  with check (public.has_role('admin', 'recruiter'));

-- -----------------------------------------------------------------------------
-- Hiring sign-off: who must approve the requisition before it goes live
-- (for example the hiring manager, HRBP and Finance).
-- -----------------------------------------------------------------------------
create table public.requisition_signoffs (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references public.jobs (id) on delete cascade,
  label        text not null check (char_length(btrim(label)) between 1 and 80),
  approver_id  uuid references public.profiles (id) on delete set null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  comment      text check (char_length(comment) <= 2000),
  decided_at   timestamptz,
  decided_by   uuid references public.profiles (id) on delete set null,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index requisition_signoffs_job_idx on public.requisition_signoffs (job_id, position);
create index requisition_signoffs_approver_idx on public.requisition_signoffs (approver_id)
  where status = 'pending';

create trigger set_updated_at before update on public.requisition_signoffs
  for each row execute function public.set_updated_at();

alter table public.requisition_signoffs enable row level security;

create policy "staff read requisition_signoffs" on public.requisition_signoffs
  for select to authenticated using (public.is_staff());

create policy "recruiters manage requisition_signoffs" on public.requisition_signoffs
  for all to authenticated
  using (public.has_role('admin', 'recruiter'))
  with check (public.has_role('admin', 'recruiter'));

-- The named approver records their own decision; admins and recruiters can
-- record one on someone's behalf (for example after the kick-off meeting).
create or replace function public.decide_signoff(
  p_signoff_id uuid,
  p_approve boolean,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approver uuid;
begin
  select approver_id into v_approver from public.requisition_signoffs where id = p_signoff_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Sign-off not found';
  end if;
  if not (public.has_role('admin', 'recruiter')
          or (v_approver is not null and v_approver = auth.uid() and public.is_staff())) then
    raise exception using errcode = '42501',
      message = 'Only the approver, a recruiter or an admin can record this sign-off';
  end if;
  update public.requisition_signoffs
     set status = case when p_approve then 'approved' else 'declined' end,
         comment = nullif(btrim(coalesce(p_comment, '')), ''),
         decided_at = now(),
         decided_by = auth.uid()
   where id = p_signoff_id;
end;
$$;

revoke all on function public.decide_signoff(uuid, boolean, text) from public, anon;
grant execute on function public.decide_signoff(uuid, boolean, text) to authenticated;

-- A requisition with sign-offs can't be opened until every one is approved.
create or replace function public.require_signoff_to_open()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'open'
     and (tg_op = 'INSERT' or old.status is distinct from 'open')
     and exists (select 1 from public.requisition_signoffs s
                 where s.job_id = new.id and s.status <> 'approved') then
    raise exception using errcode = '23514',
      message = 'This requisition needs every hiring sign-off approved before it can open';
  end if;
  return new;
end;
$$;

create trigger require_signoff_to_open
  before insert or update of status on public.jobs
  for each row execute function public.require_signoff_to_open();

-- -----------------------------------------------------------------------------
-- Requisitions against their Expected TAT. security_invoker: callers see only
-- what RLS lets them see in the underlying tables.
--
-- tat_status:
--   no_target         no Expected TAT recorded
--   awaiting_signoff  sign-offs pending
--   on_track          under 80% of the Expected TAT used
--   at_risk           80% or more used, target not yet passed
--   delayed           past the target close date and still open
--   met / missed      closed on or before / after the target
-- -----------------------------------------------------------------------------
create or replace view public.requisition_tat
with (security_invoker = true)
as
with s as (
  select job_id,
         count(*)                                    as signoffs_total,
         count(*) filter (where status = 'approved') as signoffs_approved,
         count(*) filter (where status = 'declined') as signoffs_declined
  from public.requisition_signoffs
  group by job_id
),
a as (
  select ap.job_id,
         count(*) filter (where ap.status = 'active')                              as active,
         count(*) filter (where ap.status = 'hired')                               as hired,
         count(*) filter (where ap.status = 'active' and st.category = 'applied')   as at_applied,
         count(*) filter (where ap.status = 'active' and st.category = 'screening') as at_screening,
         count(*) filter (where ap.status = 'active' and st.category in ('interview', 'assessment')) as at_interview,
         count(*) filter (where ap.status = 'active' and st.category = 'offer')     as at_offer
  from public.applications ap
  left join public.pipeline_stages st on st.id = ap.current_stage_id
  group by ap.job_id
)
select
  j.id                 as job_id,
  j.requisition_code,
  j.title,
  j.status,
  j.department_id,
  j.hiring_manager_id,
  j.recruiter_id,
  j.opened_at,
  j.expected_tat_days,
  j.target_close_date,
  j.closed_at,
  (coalesce(j.closed_at::date, current_date) - j.opened_at)     as days_elapsed,
  case when j.target_close_date is null then null
       else coalesce(j.closed_at::date, current_date) - j.target_close_date end as days_past_target,
  coalesce(s.signoffs_total, 0)     as signoffs_total,
  coalesce(s.signoffs_approved, 0)  as signoffs_approved,
  coalesce(s.signoffs_declined, 0)  as signoffs_declined,
  (k.held_at is not null)           as kickoff_held,
  k.meeting_at                      as kickoff_at,
  coalesce(a.active, 0)       as active,
  coalesce(a.hired, 0)        as hired,
  coalesce(a.at_applied, 0)   as at_applied,
  coalesce(a.at_screening, 0) as at_screening,
  coalesce(a.at_interview, 0) as at_interview,
  coalesce(a.at_offer, 0)     as at_offer,
  case
    when j.expected_tat_days is null then 'no_target'
    when j.status in ('closed', 'archived') then
      case when j.closed_at::date <= j.target_close_date then 'met' else 'missed' end
    when coalesce(s.signoffs_total, 0) > coalesce(s.signoffs_approved, 0) then 'awaiting_signoff'
    when current_date > j.target_close_date then 'delayed'
    when (current_date - j.opened_at) >= 0.8 * j.expected_tat_days then 'at_risk'
    else 'on_track'
  end as tat_status
from public.jobs j
left join s on s.job_id = j.id
left join a on a.job_id = j.id
left join public.requisition_kickoffs k on k.job_id = j.id;

revoke all on public.requisition_tat from public, anon;
grant select on public.requisition_tat to authenticated;

comment on view public.requisition_tat is
  'Each requisition against its Expected TAT, with sign-off progress and pipeline counts.';
