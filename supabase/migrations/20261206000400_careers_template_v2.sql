-- =============================================================================
-- Careers template v2: theming + two new optional home-page sections.
--
--   hiring_process : the candidate journey, e.g.
--                    [{"title": "Apply", "description": "...", "duration": "5 min"}]
--   highlights     : a generic showcase (destinations, products, programmes...)
--                    {"eyebrow": "...", "heading": "...", "intro": "...",
--                     "items": [{"title": "...", "subtitle": "...", "tag": "...", "image_url": null}]}
--
-- Theme (light/dark mode, surface/text colours, hero style) lives in the
-- existing company_profile.brand jsonb; no column change needed.
-- =============================================================================

alter table public.company_profile
  add column hiring_process jsonb not null default '[]'::jsonb,
  add column highlights     jsonb not null default '{}'::jsonb;

alter table public.company_profile
  add constraint company_profile_hiring_process_is_array check (jsonb_typeof(hiring_process) = 'array'),
  add constraint company_profile_highlights_is_object check (jsonb_typeof(highlights) = 'object');
