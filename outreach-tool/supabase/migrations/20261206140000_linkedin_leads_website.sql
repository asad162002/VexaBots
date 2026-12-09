-- Enriched contacts carried a LinkedIn profile but no company website, so the
-- LinkedIn Leads page and My Queue had nothing to open for the business itself.
-- Populated from the company's own site (verified live) or its email domain.

alter table public.linkedin_leads
  add column if not exists website text;
