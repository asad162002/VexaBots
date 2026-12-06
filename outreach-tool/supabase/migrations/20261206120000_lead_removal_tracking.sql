-- A cold caller can mark a lead of their own as not relevant. That moves the
-- row into the existing deleted-leads archive (deleted_at) and records who did
-- it and why, so an admin reviewing the archive can see which leads were wrong
-- for which caller instead of only seeing that the lead vanished.
--
-- These columns are set only by /api/leads/archive and cleared on restore.
-- They are deliberately not foreign keys: the attribution is a historical
-- note, so it must survive a profile being removed.

alter table public.leads
  add column if not exists deleted_by uuid,
  add column if not exists deleted_reason text;

alter table public.linkedin_leads
  add column if not exists deleted_by uuid,
  add column if not exists deleted_reason text;
