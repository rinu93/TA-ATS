-- =============================================================================
-- Two more staff roles. Enum values must be committed before they are used,
-- so they get a migration of their own.
--   sourcer:   finds and adds candidates; reads hiring data
--   scheduler: books interviews (interview mode, times, rooms); reads hiring data
-- =============================================================================
alter type public.app_role add value if not exists 'sourcer';
alter type public.app_role add value if not exists 'scheduler';
