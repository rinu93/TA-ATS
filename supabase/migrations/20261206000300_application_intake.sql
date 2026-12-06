-- =============================================================================
-- Application intake
--
-- public.submit_application() is the ONLY way anonymous visitors can write to
-- the database. It validates the payload against the job's configured
-- application form (standard field toggles + custom questions), upserts the
-- candidate by email without overwriting existing data, creates the
-- application in the pipeline's first stage, and maps answers into custom
-- fields where configured.
--
-- Validation errors are raised with SQLSTATE 22023 and a JSON array of
-- {"field": ..., "message": ...} objects in DETAIL so the UI can show them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Jobs default to the default pipeline.
-- -----------------------------------------------------------------------------
create or replace function public.set_job_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.pipeline_id is null then
    select p.id into new.pipeline_id from public.pipelines p where p.is_default;
  end if;
  if new.status = 'open' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger set_job_defaults
  before insert or update of pipeline_id, status on public.jobs
  for each row execute function public.set_job_defaults();

-- -----------------------------------------------------------------------------
-- Standard field defaults. Keep in sync with:
--   data/src/ta_data/models/ats.py      (STANDARD_FIELD_DEFAULTS)
--   apps/web/src/lib/careers/types.ts   (STANDARD_FIELD_DEFAULTS)
-- -----------------------------------------------------------------------------
create or replace function public.standard_field_mode(p_config jsonb, p_field text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_config ->> p_field,
    ('{"phone": "optional", "location": "optional", "linkedin_url": "optional",
       "portfolio_url": "optional", "resume": "required", "cover_letter": "optional"}'::jsonb) ->> p_field,
    'hidden')
$$;

-- -----------------------------------------------------------------------------
-- Validate one answer against a question definition. Returns an error message
-- or null when valid.
-- -----------------------------------------------------------------------------
create or replace function public.validate_answer(
  p_field_type public.field_type,
  p_options    jsonb,
  p_required   boolean,
  p_value      jsonb
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kind   text := jsonb_typeof(p_value);
  v_text   text;
  v_item   jsonb;
  v_values jsonb := coalesce(
    (select jsonb_agg(o -> 'value') from jsonb_array_elements(p_options) o), '[]'::jsonb);
begin
  -- Missing / blank
  if p_value is null or v_kind = 'null'
     or (v_kind = 'string' and btrim(p_value #>> '{}') = '')
     or (v_kind = 'array' and jsonb_array_length(p_value) = 0) then
    return case when p_required then 'This field is required.' end;
  end if;

  case p_field_type
    when 'number' then
      if v_kind <> 'number' then return 'Must be a number.'; end if;
    when 'boolean' then
      if v_kind <> 'boolean' then return 'Must be yes or no.'; end if;
    when 'multi_select' then
      if v_kind <> 'array' then return 'Must be a list of options.'; end if;
      for v_item in select * from jsonb_array_elements(p_value) loop
        if not v_values @> jsonb_build_array(v_item) then
          return 'Contains an option that is not allowed.';
        end if;
      end loop;
    else
      if v_kind <> 'string' then return 'Must be text.'; end if;
      v_text := p_value #>> '{}';
      case p_field_type
        when 'single_select' then
          if not v_values @> jsonb_build_array(p_value) then return 'Not an allowed option.'; end if;
        when 'date' then
          if v_text !~ '^\d{4}-\d{2}-\d{2}$' then return 'Must be a date (YYYY-MM-DD).'; end if;
          begin
            perform v_text::date;
          exception when others then
            return 'Must be a valid date.';
          end;
        when 'email' then
          if v_text !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'Must be a valid email address.'; end if;
        when 'url' then
          if v_text !~* '^https?://[^\s]+$' then return 'Must be a link starting with http:// or https://.'; end if;
        when 'phone' then
          if v_text !~ '^\+?[0-9 ()\-.]{6,25}$' then return 'Must be a valid phone number.'; end if;
        when 'long_text' then
          if length(v_text) > 10000 then return 'Must be 10,000 characters or fewer.'; end if;
        else
          if length(v_text) > 500 then return 'Must be 500 characters or fewer.'; end if;
      end case;
  end case;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- submit_application
-- -----------------------------------------------------------------------------
create or replace function public.submit_application(
  p_job_slug     text,
  p_candidate    jsonb,
  p_answers      jsonb   default '{}'::jsonb,
  p_cover_letter text    default null,
  p_resume_path  text    default null,
  p_source       text    default 'careers_site',
  p_consent      boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job            record;
  v_form           record;
  v_q              record;
  v_errors         jsonb := '[]'::jsonb;
  v_msg            text;
  v_first          text := btrim(coalesce(p_candidate ->> 'first_name', ''));
  v_last           text := btrim(coalesce(p_candidate ->> 'last_name', ''));
  v_email          text := lower(btrim(coalesce(p_candidate ->> 'email', '')));
  v_phone          text := nullif(btrim(coalesce(p_candidate ->> 'phone', '')), '');
  v_location       text := nullif(btrim(coalesce(p_candidate ->> 'location', '')), '');
  v_linkedin       text := nullif(btrim(coalesce(p_candidate ->> 'linkedin_url', '')), '');
  v_portfolio      text := nullif(btrim(coalesce(p_candidate ->> 'portfolio_url', '')), '');
  v_cover          text := nullif(btrim(coalesce(p_cover_letter, '')), '');
  v_resume         text := nullif(btrim(coalesce(p_resume_path, '')), '');
  v_answers        jsonb := coalesce(p_answers, '{}'::jsonb);
  v_clean_answers  jsonb := '{}'::jsonb;
  v_cand_custom    jsonb := '{}'::jsonb;
  v_app_custom     jsonb := '{}'::jsonb;
  v_key            text;
  v_mode           text;
  v_field          record;
  v_candidate_id   uuid;
  v_stage_id       uuid;
  v_application_id uuid;
  v_resume_exists  boolean;
begin
  -- ---- Job --------------------------------------------------------------
  select j.id, j.pipeline_id, j.application_form_id
    into v_job
    from public.jobs j
    join public.careers_jobs cj on cj.id = j.id   -- open + published + not expired
   where j.slug = p_job_slug;

  if not found then
    raise exception using errcode = 'P0002',
      message = 'This job is not open for applications.';
  end if;

  select f.id, f.standard_fields
    into v_form
    from public.application_forms f
   where f.id = coalesce(v_job.application_form_id,
                         (select af.id from public.application_forms af where af.is_default));

  -- ---- Standard fields --------------------------------------------------
  if jsonb_typeof(v_answers) <> 'object' then
    v_errors := v_errors || jsonb_build_object('field', 'answers', 'message', 'Malformed answers.');
    v_answers := '{}'::jsonb;
  end if;

  if not coalesce(p_consent, false) then
    v_errors := v_errors || jsonb_build_object('field', 'consent',
      'message', 'Please accept the privacy notice to apply.');
  end if;
  if v_first = '' or length(v_first) > 100 then
    v_errors := v_errors || jsonb_build_object('field', 'first_name', 'message', 'First name is required.');
  end if;
  if v_last = '' or length(v_last) > 100 then
    v_errors := v_errors || jsonb_build_object('field', 'last_name', 'message', 'Last name is required.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    v_errors := v_errors || jsonb_build_object('field', 'email', 'message', 'A valid email address is required.');
  end if;

  -- Toggleable standard fields: (name, value, validator type)
  for v_field in
    select * from (values
      ('phone',         to_jsonb(v_phone),     'phone'::public.field_type),
      ('location',      to_jsonb(v_location),  'text'::public.field_type),
      ('linkedin_url',  to_jsonb(v_linkedin),  'url'::public.field_type),
      ('portfolio_url', to_jsonb(v_portfolio), 'url'::public.field_type),
      ('cover_letter',  to_jsonb(v_cover),     'long_text'::public.field_type),
      ('resume',        to_jsonb(v_resume),    'text'::public.field_type)
    ) as s(name, value, ftype)
  loop
    v_mode := public.standard_field_mode(v_form.standard_fields, v_field.name);
    if v_mode = 'hidden' then
      continue;
    end if;
    v_msg := public.validate_answer(v_field.ftype, '[]'::jsonb, v_mode = 'required', v_field.value);
    if v_msg is not null then
      v_errors := v_errors || jsonb_build_object('field', v_field.name, 'message', v_msg);
    end if;
  end loop;

  -- Hidden standard fields are dropped, never stored.
  if public.standard_field_mode(v_form.standard_fields, 'phone') = 'hidden' then v_phone := null; end if;
  if public.standard_field_mode(v_form.standard_fields, 'location') = 'hidden' then v_location := null; end if;
  if public.standard_field_mode(v_form.standard_fields, 'linkedin_url') = 'hidden' then v_linkedin := null; end if;
  if public.standard_field_mode(v_form.standard_fields, 'portfolio_url') = 'hidden' then v_portfolio := null; end if;
  if public.standard_field_mode(v_form.standard_fields, 'cover_letter') = 'hidden' then v_cover := null; end if;
  if public.standard_field_mode(v_form.standard_fields, 'resume') = 'hidden' then v_resume := null; end if;

  -- Resume must be an upload made through the careers site.
  if v_resume is not null then
    if v_resume !~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
      v_errors := v_errors || jsonb_build_object('field', 'resume', 'message', 'Invalid resume upload.');
    elsif to_regclass('storage.objects') is not null then
      execute 'select exists (select 1 from storage.objects where bucket_id = $1 and name = $2)'
        into v_resume_exists using 'resumes', v_resume;
      if not v_resume_exists then
        v_errors := v_errors || jsonb_build_object('field', 'resume', 'message', 'Resume upload was not found.');
      end if;
    end if;
  end if;

  -- ---- Custom questions -------------------------------------------------
  for v_key in select jsonb_object_keys(v_answers) loop
    if not exists (
      select 1 from public.application_form_questions q
       where q.form_id = v_form.id and q.key = v_key
    ) then
      v_errors := v_errors || jsonb_build_object('field', v_key, 'message', 'Unknown question.');
    end if;
  end loop;

  for v_q in
    select q.key, q.field_type, q.options, q.is_required, d.entity, d.key as target_key
      from public.application_form_questions q
      left join public.custom_field_definitions d
        on d.id = q.maps_to_field_id and d.is_active
     where q.form_id = v_form.id
     order by q.position
  loop
    v_msg := public.validate_answer(v_q.field_type, v_q.options, v_q.is_required, v_answers -> v_q.key);
    if v_msg is not null then
      v_errors := v_errors || jsonb_build_object('field', v_q.key, 'message', v_msg);
    elsif v_answers ? v_q.key and jsonb_typeof(v_answers -> v_q.key) <> 'null' then
      v_clean_answers := v_clean_answers || jsonb_build_object(v_q.key, v_answers -> v_q.key);
      if v_q.entity = 'candidate' then
        v_cand_custom := v_cand_custom || jsonb_build_object(v_q.target_key, v_answers -> v_q.key);
      elsif v_q.entity = 'application' then
        v_app_custom := v_app_custom || jsonb_build_object(v_q.target_key, v_answers -> v_q.key);
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 then
    raise exception
      using errcode = '22023', detail = v_errors::text,
            message = 'The application has validation errors.';
  end if;

  -- ---- Candidate (upsert by email, never overwrite existing values) ------
  insert into public.candidates as c (
    first_name, last_name, email, phone, location_text, linkedin_url,
    portfolio_url, resume_path, source, custom_fields, consent_given_at)
  values (
    v_first, v_last, v_email, v_phone, v_location, v_linkedin,
    v_portfolio, v_resume, nullif(btrim(coalesce(p_source, '')), ''), v_cand_custom, now())
  on conflict (email) do update set
    phone            = coalesce(c.phone, excluded.phone),
    location_text    = coalesce(c.location_text, excluded.location_text),
    linkedin_url     = coalesce(c.linkedin_url, excluded.linkedin_url),
    portfolio_url    = coalesce(c.portfolio_url, excluded.portfolio_url),
    resume_path      = coalesce(c.resume_path, excluded.resume_path),
    custom_fields    = excluded.custom_fields || c.custom_fields,
    consent_given_at = excluded.consent_given_at
  returning c.id into v_candidate_id;

  -- ---- Application --------------------------------------------------------
  select s.id into v_stage_id
    from public.pipeline_stages s
   where s.pipeline_id = v_job.pipeline_id
   order by s.position
   limit 1;

  begin
    insert into public.applications (
      candidate_id, job_id, current_stage_id, source, cover_letter, answers, custom_fields)
    values (
      v_candidate_id, v_job.id, v_stage_id,
      nullif(btrim(coalesce(p_source, '')), ''), v_cover, v_clean_answers, v_app_custom)
    returning id into v_application_id;
  exception when unique_violation then
    raise exception using errcode = '23505',
      message = 'You have already applied for this job.';
  end;

  return v_application_id;
end;
$$;

revoke all on function public.submit_application(text, jsonb, jsonb, text, text, text, boolean) from public;
grant execute on function public.submit_application(text, jsonb, jsonb, text, text, text, boolean) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Resume storage (Supabase Storage). Skipped when the storage schema is absent
-- (e.g. plain Postgres in CI).
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping resume bucket setup';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'resumes', 'resumes', false, 10485760,
    array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ])
  on conflict (id) do nothing;

  -- Visitors may upload (never read/list) into applications/<uuid>/<file>.
  execute $p$
    create policy "careers site uploads resumes" on storage.objects
      for insert to anon, authenticated
      with check (
        bucket_id = 'resumes'
        and name ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'
      )
  $p$;

  execute $p$
    create policy "staff read resumes" on storage.objects
      for select to authenticated
      using (bucket_id = 'resumes' and public.is_staff())
  $p$;
end;
$$;
