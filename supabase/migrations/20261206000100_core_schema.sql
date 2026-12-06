-- =============================================================================
-- TA Suite: core schema
--
-- Single-company Talent Acquisition suite.
--   * Careers content  : company_profile, culture_values, perks, testimonials,
--                        departments, locations
--   * Jobs             : jobs, job_locations
--   * ATS config       : pipelines, pipeline_stages, custom_field_definitions,
--                        application_forms, application_form_questions,
--                        rejection_reasons
--   * People & records : profiles (staff), candidates, applications,
--                        application_stage_events
--
-- The Python package in /data mirrors these tables as Pydantic models and is
-- the source of truth for content validation and seeding.
-- =============================================================================

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'recruiter', 'hiring_manager', 'interviewer');

create type public.employment_type as enum ('full_time', 'part_time', 'contract', 'internship', 'temporary');
create type public.workplace_type as enum ('onsite', 'hybrid', 'remote');
create type public.experience_level as enum ('entry', 'mid', 'senior', 'lead', 'executive');
create type public.job_status as enum ('draft', 'open', 'on_hold', 'closed', 'archived');
create type public.salary_period as enum ('year', 'month', 'hour');

-- Stage *categories* are fixed so automation can reason about them; stage
-- *names*, order, colours and SLAs are fully configurable per pipeline.
create type public.stage_category as enum ('applied', 'screening', 'interview', 'assessment', 'offer', 'hired', 'rejected');
create type public.application_status as enum ('active', 'rejected', 'withdrawn', 'hired');

create type public.field_entity as enum ('candidate', 'application', 'job');
create type public.field_type as enum (
  'text', 'long_text', 'number', 'date', 'boolean',
  'single_select', 'multi_select', 'url', 'email', 'phone', 'file'
);

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Staff profiles (one row per internal user, keyed to Supabase auth)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       extensions.citext not null unique,
  full_name   text not null,
  job_title   text,
  avatar_url  text,
  role        public.app_role not null default 'interviewer',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Role helpers used by RLS policies. SECURITY DEFINER so they can read
-- profiles without recursing through profiles' own policies.
create or replace function public.auth_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.auth_role() is not null
$$;

create or replace function public.has_role(variadic roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.auth_role() = any (roles), false)
$$;

-- -----------------------------------------------------------------------------
-- Careers content
-- -----------------------------------------------------------------------------

-- Singleton row (id is always true).
create table public.company_profile (
  id              boolean primary key default true check (id),
  name            text not null,
  legal_name      text,
  tagline         text,
  about_md        text not null default '',
  mission         text,
  website_url     text,
  logo_url        text,
  hero_image_url  text,
  -- {"primary": "#0f766e", "accent": "#f59e0b", "font": "sans"}
  brand           jsonb not null default '{}'::jsonb,
  -- [{"label": "Employees", "value": "450+"}]
  stats           jsonb not null default '[]'::jsonb,
  -- [{"network": "linkedin", "url": "..."}]
  social_links    jsonb not null default '[]'::jsonb,
  -- Template switches: section visibility/order, headings, SEO, etc.
  site_config     jsonb not null default '{}'::jsonb,
  updated_at      timestamptz not null default now()
);

create table public.culture_values (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text not null,
  icon         text,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.perks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text not null,
  category     text,
  icon         text,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.departments (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null,
  description  text,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.locations (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name             text not null,
  city             text,
  region           text,
  country          text not null,
  country_code     char(2),
  address          text,
  timezone         text,
  is_remote        boolean not null default false,
  is_headquarters  boolean not null default false,
  description      text,
  image_url        text,
  latitude         numeric(9, 6),
  longitude        numeric(9, 6),
  position         integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index locations_single_hq on public.locations ((true)) where is_headquarters;

create table public.testimonials (
  id           uuid primary key default gen_random_uuid(),
  person_name  text not null,
  person_role  text not null,
  quote        text not null,
  photo_url    text,
  location_id  uuid references public.locations (id) on delete set null,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- ATS configuration
-- -----------------------------------------------------------------------------
create table public.pipelines (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null,
  description  text,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index pipelines_single_default on public.pipelines ((true)) where is_default;

create table public.pipeline_stages (
  id           uuid primary key default gen_random_uuid(),
  pipeline_id  uuid not null references public.pipelines (id) on delete cascade,
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null,
  category     public.stage_category not null,
  position     integer not null,
  color        text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  -- Expected days in stage before it is flagged as overdue.
  sla_days     integer check (sla_days is null or sla_days > 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (pipeline_id, slug),
  -- Deferrable so stages can be re-ordered inside one transaction.
  constraint pipeline_stages_position_unique unique (pipeline_id, position) deferrable initially deferred
);

create table public.custom_field_definitions (
  id           uuid primary key default gen_random_uuid(),
  entity       public.field_entity not null,
  key          text not null check (key ~ '^[a-z][a-z0-9_]{0,62}$'),
  label        text not null,
  field_type   public.field_type not null,
  -- For select fields: [{"value": "eu", "label": "Europe"}]
  options      jsonb not null default '[]'::jsonb,
  is_required  boolean not null default false,
  is_active    boolean not null default true,
  help_text    text,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (entity, key),
  check (
    (field_type in ('single_select', 'multi_select') and jsonb_array_length(options) > 0)
    or (field_type not in ('single_select', 'multi_select') and jsonb_array_length(options) = 0)
  )
);

create table public.application_forms (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null,
  description  text,
  is_default   boolean not null default false,
  -- Standard candidate fields toggles: {"phone": "required", "linkedin_url": "optional", "cover_letter": "hidden"}
  standard_fields jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index application_forms_single_default on public.application_forms ((true)) where is_default;

create table public.application_form_questions (
  id                  uuid primary key default gen_random_uuid(),
  form_id             uuid not null references public.application_forms (id) on delete cascade,
  key                 text not null check (key ~ '^[a-z][a-z0-9_]{0,62}$'),
  label               text not null,
  field_type          public.field_type not null,
  options             jsonb not null default '[]'::jsonb,
  is_required         boolean not null default false,
  help_text           text,
  position            integer not null default 0,
  -- When set, the answer is also written to candidate/application custom_fields.
  maps_to_field_id    uuid references public.custom_field_definitions (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (form_id, key),
  check (
    (field_type in ('single_select', 'multi_select') and jsonb_array_length(options) > 0)
    or (field_type not in ('single_select', 'multi_select') and jsonb_array_length(options) = 0)
  )
);

create table public.rejection_reasons (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label        text not null,
  -- Who initiated: the company or the candidate.
  rejected_by  text not null check (rejected_by in ('company', 'candidate')),
  is_active    boolean not null default true,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Jobs
-- -----------------------------------------------------------------------------
create table public.jobs (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  requisition_code     text unique,
  title                text not null,
  department_id        uuid references public.departments (id) on delete set null,
  employment_type      public.employment_type not null default 'full_time',
  workplace_type       public.workplace_type not null default 'onsite',
  experience_level     public.experience_level,
  summary              text,
  description_md       text not null default '',
  salary_min           numeric(12, 2) check (salary_min is null or salary_min >= 0),
  salary_max           numeric(12, 2),
  salary_currency      char(3),
  salary_period        public.salary_period,
  show_salary          boolean not null default false,
  status               public.job_status not null default 'draft',
  headcount            integer not null default 1 check (headcount > 0),
  published_at         timestamptz,
  closes_at            timestamptz,
  pipeline_id          uuid references public.pipelines (id) on delete restrict,
  application_form_id  uuid references public.application_forms (id) on delete restrict,
  hiring_manager_id    uuid references public.profiles (id) on delete set null,
  recruiter_id         uuid references public.profiles (id) on delete set null,
  custom_fields        jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (salary_max is null or salary_min is null or salary_max >= salary_min),
  check (not show_salary or (salary_min is not null and salary_currency is not null and salary_period is not null))
);

create index jobs_status_idx on public.jobs (status, published_at desc);
create index jobs_department_idx on public.jobs (department_id);
create index jobs_title_trgm_idx on public.jobs using gin (title extensions.gin_trgm_ops);

create table public.job_locations (
  job_id       uuid not null references public.jobs (id) on delete cascade,
  location_id  uuid not null references public.locations (id) on delete cascade,
  primary key (job_id, location_id)
);

create index job_locations_location_idx on public.job_locations (location_id);

-- -----------------------------------------------------------------------------
-- Candidates & applications
-- -----------------------------------------------------------------------------
create table public.candidates (
  id                uuid primary key default gen_random_uuid(),
  first_name        text not null,
  last_name         text not null,
  email             extensions.citext not null unique,
  phone             text,
  location_text     text,
  linkedin_url      text,
  portfolio_url     text,
  resume_path       text,
  source            text,
  tags              text[] not null default '{}',
  custom_fields     jsonb not null default '{}'::jsonb,
  consent_given_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index candidates_name_trgm_idx on public.candidates
  using gin ((first_name || ' ' || last_name) extensions.gin_trgm_ops);

create table public.applications (
  id                   uuid primary key default gen_random_uuid(),
  candidate_id         uuid not null references public.candidates (id) on delete cascade,
  job_id               uuid not null references public.jobs (id) on delete cascade,
  current_stage_id     uuid references public.pipeline_stages (id) on delete restrict,
  status               public.application_status not null default 'active',
  rejection_reason_id  uuid references public.rejection_reasons (id) on delete set null,
  source               text,
  cover_letter         text,
  answers              jsonb not null default '{}'::jsonb,
  custom_fields        jsonb not null default '{}'::jsonb,
  applied_at           timestamptz not null default now(),
  stage_entered_at     timestamptz not null default now(),
  last_activity_at     timestamptz not null default now(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (candidate_id, job_id)
);

create index applications_job_stage_idx on public.applications (job_id, current_stage_id) where status = 'active';
create index applications_candidate_idx on public.applications (candidate_id);

create table public.application_stage_events (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications (id) on delete cascade,
  from_stage_id   uuid references public.pipeline_stages (id) on delete set null,
  to_stage_id     uuid references public.pipeline_stages (id) on delete set null,
  moved_by        uuid references public.profiles (id) on delete set null,
  note            text,
  -- clock_timestamp so several moves in one transaction keep their order.
  created_at      timestamptz not null default clock_timestamp()
);

create index application_stage_events_app_idx on public.application_stage_events (application_id, created_at);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'company_profile', 'culture_values', 'perks', 'departments',
    'locations', 'testimonials', 'pipelines', 'pipeline_stages',
    'custom_field_definitions', 'application_forms', 'application_form_questions',
    'rejection_reasons', 'jobs', 'candidates', 'applications'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- A job's stages must come from the job's own pipeline.
create or replace function public.check_application_stage()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if new.current_stage_id is null then
    return new;
  end if;
  select exists (
    select 1
    from public.jobs j
    join public.pipeline_stages s on s.pipeline_id = j.pipeline_id
    where j.id = new.job_id and s.id = new.current_stage_id
  ) into v_ok;
  if not v_ok then
    raise exception 'Stage % does not belong to the pipeline of job %', new.current_stage_id, new.job_id
      using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.current_stage_id is distinct from old.current_stage_id then
    new.stage_entered_at := now();
    new.last_activity_at := now();
  end if;
  return new;
end;
$$;

create trigger check_application_stage
  before insert or update of current_stage_id, job_id on public.applications
  for each row execute function public.check_application_stage();
