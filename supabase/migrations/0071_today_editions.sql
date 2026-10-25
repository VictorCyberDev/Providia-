-- M21 Providia Today: one row per compiled edition (date x format), pointing at the content asset/version that holds it.
-- The edition's text lives in growth_content_versions (blocks, claims, fact refs). This table is the archive index:
-- "which asset is the edition for 2026-10-25" and "did that day have any news". Nothing personal is ever stored here:
-- personalised editions are compiled per request from the signed-in user's own state and are never persisted.
-- Rollback: drop function today_record_edition; drop table today_editions.

create table public.today_editions (
  id uuid primary key default gen_random_uuid(),
  edition_date date not null,
  format text not null default 'providia_today' check (format in ('providia_today')),
  asset_id uuid not null references public.growth_content_assets (id),
  version_id uuid not null references public.growth_content_versions (id),
  no_news boolean not null,
  item_count int not null check (item_count >= 0),
  section_counts jsonb not null default '{}'::jsonb check (jsonb_typeof(section_counts) = 'object'),
  compiled_at timestamptz not null default now(),
  unique (edition_date, format),
  check (not no_news or item_count = 0)
);
create index today_editions_asset on public.today_editions (asset_id);
create index today_editions_version on public.today_editions (version_id);

alter table public.today_editions enable row level security;
revoke all on table public.today_editions from public, anon, authenticated;
grant select, insert, update on table public.today_editions to service_role;

-- Idempotent: the same (date, format) updates the pointer to the latest version, never adds a second edition.
create or replace function public.today_record_edition(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if p->>'edition_date' is null or p->>'asset_id' is null or p->>'version_id' is null or p->>'no_news' is null then raise exception 'today:missing_field' using errcode = 'P0001'; end if;
  if not exists (select 1 from growth_content_versions where id = (p->>'version_id')::uuid and asset_id = (p->>'asset_id')::uuid and status in ('approved', 'published')) then
    raise exception 'today:version_not_approved' using errcode = 'P0001';
  end if;
  insert into today_editions (edition_date, format, asset_id, version_id, no_news, item_count, section_counts)
  values ((p->>'edition_date')::date, coalesce(p->>'format', 'providia_today'), (p->>'asset_id')::uuid, (p->>'version_id')::uuid, (p->>'no_news')::boolean,
          coalesce((p->>'item_count')::int, 0), coalesce(p->'section_counts', '{}'::jsonb))
  on conflict (edition_date, format) do update set asset_id = excluded.asset_id, version_id = excluded.version_id, no_news = excluded.no_news,
    item_count = excluded.item_count, section_counts = excluded.section_counts, compiled_at = now()
  returning id into v_id;
  return jsonb_build_object('editionId', v_id);
end $$;
revoke all on function public.today_record_edition(jsonb) from public, anon, authenticated;
grant execute on function public.today_record_edition(jsonb) to service_role;
