-- Structured research metadata for Providia's 500 student-funding portfolio.
-- This migration extends the private staging workflow only; it does not publish
-- any opportunity or relax the production publication guard.

alter table private.scholarship_import_staging
  add column if not exists opportunity_type text,
  add column if not exists funding_type text,
  add column if not exists application_open_date date,
  add column if not exists application_deadline_time text,
  add column if not exists deadline_timezone text,
  add column if not exists application_url text,
  add column if not exists funding_summary text,
  add column if not exists host_country text,
  add column if not exists study_levels text[] not null default '{}',
  add column if not exists eligible_countries text[] not null default '{}',
  add column if not exists cycle_label text,
  add column if not exists date_status text not null default 'unpublished',
  add column if not exists secondary_source_url text,
  add column if not exists secondary_evidence_note text,
  add column if not exists source_checked_at timestamptz,
  add column if not exists canonical_programme_key text,
  add column if not exists canonical_cycle_key text,
  add column if not exists publication_block_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.scholarship_import_staging'::regclass
      and conname = 'scholarship_import_staging_opportunity_type_check'
  ) then
    alter table private.scholarship_import_staging
      add constraint scholarship_import_staging_opportunity_type_check
      check (
        opportunity_type is null or opportunity_type in (
          'scholarship',
          'fellowship',
          'research_funding',
          'bursary',
          'training_grant',
          'funded_degree',
          'financial_aid',
          'school_award'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.scholarship_import_staging'::regclass
      and conname = 'scholarship_import_staging_date_status_check'
  ) then
    alter table private.scholarship_import_staging
      add constraint scholarship_import_staging_date_status_check
      check (date_status in ('confirmed', 'provisional', 'conflicting', 'unpublished'));
  end if;
end $$;

create index if not exists scholarship_import_staging_open_date_idx
  on private.scholarship_import_staging (application_open_date)
  where application_open_date is not null;

create index if not exists scholarship_import_staging_canonical_cycle_idx
  on private.scholarship_import_staging (canonical_cycle_key)
  where canonical_cycle_key is not null;

comment on column private.scholarship_import_staging.opportunity_type is
  'Funding category used for public labels; excludes non-student business/startup grants.';
comment on column private.scholarship_import_staging.application_open_date is
  'Officially published date the application window opens; null when the provider does not publish it.';
comment on column private.scholarship_import_staging.reported_deadline is
  'Official application closing date, retained from the original staging schema.';
comment on column private.scholarship_import_staging.application_deadline_time is
  'Published local deadline time; null when the provider gives date only.';
comment on column private.scholarship_import_staging.deadline_timezone is
  'Explicit timezone label for the application deadline; never infer from destination.';
comment on column private.scholarship_import_staging.date_status is
  'Date evidence quality: confirmed, provisional, conflicting, or unpublished.';
comment on column private.scholarship_import_staging.canonical_cycle_key is
  'Canonical provider/programme/intake key used to prevent duplicate counts across research batches.';
