-- =============================================================================
-- Row Level Security, public careers views, and stage history automation.
--
-- Access model (single company):
--   anon (public careers site) : read careers content + published jobs via
--                                 the careers_jobs view; submit applications
--                                 only through public.submit_application().
--   admin                       : everything, including site content & ATS config.
--   recruiter                   : manage jobs, candidates, applications.
--   hiring_manager / interviewer: read-only ATS access (narrowed further when
--                                 the Engagement module adds assignments).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'company_profile', 'culture_values', 'perks', 'departments',
    'locations', 'testimonials', 'pipelines', 'pipeline_stages',
    'custom_field_definitions', 'application_forms', 'application_form_questions',
    'rejection_reasons', 'jobs', 'job_locations', 'candidates', 'applications',
    'application_stage_events'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Careers content: public read, admin write
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'company_profile', 'culture_values', 'perks', 'departments', 'locations', 'testimonials'
  ]
  loop
    execute format(
      'create policy "public can read %1$s" on public.%1$I
         for select to anon, authenticated using (true)', t);
    execute format(
      'create policy "admins manage %1$s" on public.%1$I
         for all to authenticated
         using (public.has_role(''admin''))
         with check (public.has_role(''admin''))', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- ATS configuration: staff read, admin write
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'pipelines', 'pipeline_stages', 'custom_field_definitions',
    'application_forms', 'application_form_questions', 'rejection_reasons'
  ]
  loop
    execute format(
      'create policy "staff read %1$s" on public.%1$I
         for select to authenticated using (public.is_staff())', t);
    execute format(
      'create policy "admins manage %1$s" on public.%1$I
         for all to authenticated
         using (public.has_role(''admin''))
         with check (public.has_role(''admin''))', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profiles
-- -----------------------------------------------------------------------------
create policy "staff read profiles" on public.profiles
  for select to authenticated using (public.is_staff() or id = auth.uid());

create policy "users update own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.auth_role());  -- cannot self-promote

create policy "admins manage profiles" on public.profiles
  for all to authenticated
  using (public.has_role('admin'))
  with check (public.has_role('admin'));

-- -----------------------------------------------------------------------------
-- Jobs: staff read all, admin/recruiter write. Anonymous users never read the
-- jobs table directly (it holds internal columns) - they use careers_jobs.
-- -----------------------------------------------------------------------------
create policy "staff read jobs" on public.jobs
  for select to authenticated using (public.is_staff());

create policy "recruiters manage jobs" on public.jobs
  for all to authenticated
  using (public.has_role('admin', 'recruiter'))
  with check (public.has_role('admin', 'recruiter'));

create policy "staff read job_locations" on public.job_locations
  for select to authenticated using (public.is_staff());

create policy "recruiters manage job_locations" on public.job_locations
  for all to authenticated
  using (public.has_role('admin', 'recruiter'))
  with check (public.has_role('admin', 'recruiter'));

-- -----------------------------------------------------------------------------
-- Candidates & applications
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['candidates', 'applications', 'application_stage_events']
  loop
    execute format(
      'create policy "staff read %1$s" on public.%1$I
         for select to authenticated using (public.is_staff())', t);
    execute format(
      'create policy "recruiters manage %1$s" on public.%1$I
         for all to authenticated
         using (public.has_role(''admin'', ''recruiter''))
         with check (public.has_role(''admin'', ''recruiter''))', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Public careers view
--
-- Runs with the owner's rights (not security_invoker) on purpose: it is the
-- curated public projection of jobs. It only exposes open, published, unexpired
-- jobs, only public columns, salary only when show_salary is set, and the
-- application questions candidates need to see.
-- -----------------------------------------------------------------------------
create or replace view public.careers_jobs
with (security_barrier = true)
as
select
  j.id,
  j.slug,
  j.title,
  j.summary,
  j.description_md,
  j.employment_type,
  j.workplace_type,
  j.experience_level,
  j.published_at,
  j.closes_at,
  case when j.show_salary then j.salary_min end      as salary_min,
  case when j.show_salary then j.salary_max end      as salary_max,
  case when j.show_salary then j.salary_currency end as salary_currency,
  case when j.show_salary then j.salary_period end   as salary_period,
  case when d.id is null then null else
    jsonb_build_object('id', d.id, 'slug', d.slug, 'name', d.name)
  end as department,
  coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', l.id, 'slug', l.slug, 'name', l.name, 'city', l.city,
               'region', l.region, 'country', l.country, 'is_remote', l.is_remote)
             order by l.position, l.name)
    from public.job_locations jl
    join public.locations l on l.id = jl.location_id
    where jl.job_id = j.id
  ), '[]'::jsonb) as locations,
  coalesce(f.standard_fields, '{}'::jsonb) as standard_fields,
  coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'key', q.key, 'label', q.label, 'field_type', q.field_type,
               'options', q.options, 'is_required', q.is_required,
               'help_text', q.help_text)
             order by q.position, q.key)
    from public.application_form_questions q
    where q.form_id = f.id
  ), '[]'::jsonb) as questions
from public.jobs j
left join public.departments d on d.id = j.department_id
left join public.application_forms f
  on f.id = coalesce(j.application_form_id,
                     (select af.id from public.application_forms af where af.is_default))
where j.status = 'open'
  and j.published_at is not null
  and j.published_at <= now()
  and (j.closes_at is null or j.closes_at > now());

revoke all on public.careers_jobs from public, anon, authenticated;
grant select on public.careers_jobs to anon, authenticated;

comment on view public.careers_jobs is
  'Public projection of open jobs for the careers site. Intentionally owner-privileged; exposes public columns only.';

-- -----------------------------------------------------------------------------
-- Stage history: every stage change is recorded automatically.
-- -----------------------------------------------------------------------------
create or replace function public.record_stage_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.current_stage_id is distinct from old.current_stage_id then
    insert into public.application_stage_events (application_id, from_stage_id, to_stage_id, moved_by)
    values (
      new.id,
      case when tg_op = 'UPDATE' then old.current_stage_id end,
      new.current_stage_id,
      (select p.id from public.profiles p where p.id = auth.uid())
    );
  end if;
  return new;
end;
$$;

create trigger record_stage_change
  after insert or update of current_stage_id on public.applications
  for each row execute function public.record_stage_change();
