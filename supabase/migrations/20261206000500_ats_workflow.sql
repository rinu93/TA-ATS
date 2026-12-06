-- =============================================================================
-- ATS workflow: notes on applications, stage moves with rejection reasons,
-- and keeping application.status in step with the stage category.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Notes. Any staff member can read and add notes; only the author (or an
-- admin) can delete one. Notes are never edited, so the history stays honest.
-- -----------------------------------------------------------------------------
create table public.application_notes (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications (id) on delete cascade,
  author_id       uuid references public.profiles (id) on delete set null default auth.uid(),
  body            text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at      timestamptz not null default clock_timestamp()
);

create index application_notes_application_idx
  on public.application_notes (application_id, created_at);

alter table public.application_notes enable row level security;

create policy "staff read application_notes" on public.application_notes
  for select to authenticated using (public.is_staff());

create policy "staff add own application_notes" on public.application_notes
  for insert to authenticated
  with check (public.is_staff() and author_id = auth.uid());

create policy "authors or admins delete application_notes" on public.application_notes
  for delete to authenticated
  using (author_id = auth.uid() or public.has_role('admin'));

-- -----------------------------------------------------------------------------
-- Stage events also record status changes (reject, reopen, hire), so one table
-- holds the whole history of an application.
-- -----------------------------------------------------------------------------
alter table public.application_stage_events
  add column status public.application_status,
  add column rejection_reason_id uuid references public.rejection_reasons (id) on delete set null;

create or replace function public.record_stage_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.current_stage_id is distinct from old.current_stage_id
     or new.status is distinct from old.status then
    insert into public.application_stage_events
      (application_id, from_stage_id, to_stage_id, moved_by, status, rejection_reason_id)
    values (
      new.id,
      case when tg_op = 'UPDATE' then old.current_stage_id end,
      new.current_stage_id,
      (select p.id from public.profiles p where p.id = auth.uid()),
      new.status,
      new.rejection_reason_id
    );
  end if;
  return new;
end;
$$;

drop trigger record_stage_change on public.applications;
create trigger record_stage_change
  after insert or update of current_stage_id, status on public.applications
  for each row execute function public.record_stage_change();

-- -----------------------------------------------------------------------------
-- Status follows the stage where the stage says so: a "hired" stage means
-- hired and a "rejected" stage means rejected. Moving out of such a stage
-- makes the application active again. Rejecting at any other stage is a
-- status change (reject_application), so reports can show where candidates
-- dropped out.
-- -----------------------------------------------------------------------------
create or replace function public.sync_application_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_category public.stage_category;
begin
  if new.current_stage_id is null
     or (tg_op = 'UPDATE' and new.current_stage_id is not distinct from old.current_stage_id) then
    return new;
  end if;

  select s.category into v_category
  from public.pipeline_stages s where s.id = new.current_stage_id;

  if v_category = 'hired' then
    new.status := 'hired';
  elsif v_category = 'rejected' then
    new.status := 'rejected';
  elsif new.status in ('hired', 'rejected') then
    new.status := 'active';
  end if;
  if new.status <> 'rejected' then
    new.rejection_reason_id := null;
  end if;
  return new;
end;
$$;

create trigger sync_application_status
  before insert or update of current_stage_id on public.applications
  for each row execute function public.sync_application_status();

-- -----------------------------------------------------------------------------
-- Workflow functions used by the ATS UI. They run with the caller's rights,
-- so RLS still decides who may change what; they add the business rules.
-- -----------------------------------------------------------------------------
create or replace function public.require_ats_editor()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.has_role('admin', 'recruiter') then
    raise exception using errcode = '42501',
      message = 'Only admins and recruiters can change applications';
  end if;
end;
$$;

-- Attach a note to the newest history event of an application.
create or replace function public.annotate_last_event(p_application_id uuid, p_note text)
returns void
language sql
set search_path = ''
as $$
  update public.application_stage_events e
     set note = nullif(btrim(p_note), '')
   where nullif(btrim(coalesce(p_note, '')), '') is not null
     and e.id = (
       select e2.id from public.application_stage_events e2
        where e2.application_id = p_application_id
        order by e2.created_at desc, e2.id desc
        limit 1
     );
$$;

create or replace function public.move_application(
  p_application_id      uuid,
  p_stage_id            uuid,
  p_rejection_reason_id uuid default null,
  p_note                text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_current  uuid;
  v_status   public.application_status;
  v_category public.stage_category;
begin
  perform public.require_ats_editor();

  select a.current_stage_id, a.status into v_current, v_status
  from public.applications a where a.id = p_application_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found';
  end if;
  if v_status in ('rejected', 'withdrawn') then
    raise exception using errcode = '22023',
      message = 'Reopen the application before moving it';
  end if;

  select s.category into v_category from public.pipeline_stages s where s.id = p_stage_id;
  if v_category is null then
    raise exception using errcode = 'P0002', message = 'Stage not found';
  end if;
  if v_category = 'rejected' and p_rejection_reason_id is null then
    raise exception using errcode = '22023', message = 'Choose a rejection reason';
  end if;
  if v_category <> 'rejected' and p_rejection_reason_id is not null then
    raise exception using errcode = '22023',
      message = 'A rejection reason only applies to a rejected stage';
  end if;

  if v_current is not distinct from p_stage_id then
    return;
  end if;

  update public.applications
     set current_stage_id = p_stage_id,
         rejection_reason_id = p_rejection_reason_id
   where id = p_application_id;

  perform public.annotate_last_event(p_application_id, p_note);
end;
$$;

create or replace function public.reject_application(
  p_application_id      uuid,
  p_rejection_reason_id uuid,
  p_note                text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.application_status;
begin
  perform public.require_ats_editor();

  select a.status into v_status
  from public.applications a where a.id = p_application_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found';
  end if;
  if v_status <> 'active' then
    raise exception using errcode = '22023', message = 'Only active applications can be rejected';
  end if;
  if not exists (
    select 1 from public.rejection_reasons r where r.id = p_rejection_reason_id and r.is_active
  ) then
    raise exception using errcode = '22023', message = 'Choose a rejection reason';
  end if;

  update public.applications
     set status = 'rejected',
         rejection_reason_id = p_rejection_reason_id,
         last_activity_at = now()
   where id = p_application_id;

  perform public.annotate_last_event(p_application_id, p_note);
end;
$$;

create or replace function public.reopen_application(
  p_application_id uuid,
  p_note           text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status   public.application_status;
  v_category public.stage_category;
begin
  perform public.require_ats_editor();

  select a.status, s.category into v_status, v_category
  from public.applications a
  left join public.pipeline_stages s on s.id = a.current_stage_id
  where a.id = p_application_id
  for update of a;
  if not found then
    raise exception using errcode = 'P0002', message = 'Application not found';
  end if;
  if v_status not in ('rejected', 'withdrawn') then
    raise exception using errcode = '22023', message = 'This application is already open';
  end if;
  if v_category in ('rejected', 'hired') then
    raise exception using errcode = '22023',
      message = 'Move the application to an open stage instead';
  end if;

  update public.applications
     set status = 'active',
         rejection_reason_id = null,
         last_activity_at = now()
   where id = p_application_id;

  perform public.annotate_last_event(p_application_id, p_note);
end;
$$;

-- Swap two stages of the same pipeline (reordering in settings). One
-- statement, so the deferred unique position constraint holds at commit.
create or replace function public.swap_stage_positions(p_a uuid, p_b uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.has_role('admin') then
    raise exception using errcode = '42501', message = 'Only admins can change pipelines';
  end if;
  update public.pipeline_stages s
     set position = case when s.id = p_a then b.position else a.position end
    from public.pipeline_stages a, public.pipeline_stages b
   where a.id = p_a and b.id = p_b and a.pipeline_id = b.pipeline_id
     and s.id in (p_a, p_b);
  get diagnostics v_count = row_count;
  if v_count <> 2 then
    raise exception using errcode = '22023', message = 'Stages must belong to the same pipeline';
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.swap_stage_positions(uuid, uuid)',
    'public.require_ats_editor()',
    'public.annotate_last_event(uuid, text)',
    'public.move_application(uuid, uuid, uuid, text)',
    'public.reject_application(uuid, uuid, text)',
    'public.reopen_application(uuid, text)'
  ]
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
