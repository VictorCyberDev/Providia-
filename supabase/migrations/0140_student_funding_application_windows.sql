-- Preserve multiple official application windows without collapsing
-- nationality-specific, school-specific, or multi-round deadlines into one date.

alter table private.scholarship_import_staging
  add column if not exists application_windows jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'private.scholarship_import_staging'::regclass
      and conname = 'scholarship_import_staging_application_windows_array_check'
  ) then
    alter table private.scholarship_import_staging
      add constraint scholarship_import_staging_application_windows_array_check
      check (jsonb_typeof(application_windows) = 'array');
  end if;
end $$;

comment on column private.scholarship_import_staging.application_windows is
  'Structured application windows, preserving distinct applicant groups, rounds, deadlines, and timezone labels.';
