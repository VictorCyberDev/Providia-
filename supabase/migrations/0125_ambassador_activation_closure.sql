-- Ambassador activation closure: guarantee that an approved ambassador can activate into a usable referral funnel.
-- Keeps human review intact: applications remain `applied` until an admin changes status.

-- Providia needs at least one live campaign before an active ambassador can receive a referral link.
-- Seed a neutral evergreen campaign only when no live campaign exists.
insert into public.ambassador_campaigns (slug, name, description, status, starts_on, ends_on, created_by)
select
  'ambassador-evergreen',
  'Providia Ambassador Network',
  'Default evergreen campaign for approved Providia ambassadors.',
  'live',
  current_date,
  null,
  'system:0125'
where not exists (
  select 1
  from public.ambassador_campaigns
  where status = 'live'
    and (starts_on is null or starts_on <= current_date)
    and (ends_on is null or ends_on >= current_date)
)
on conflict (slug) do nothing;

create or replace function public.ambassador_transition(
  p_id uuid,
  p_to text,
  p_actor text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.ambassadors%rowtype;
  v_from text;
  v_campaign text;
  v_link jsonb := null;
begin
  if nullif(btrim(p_actor), '') is null then
    raise exception 'partners:actor_required' using errcode = 'P0001';
  end if;

  select * into a
  from public.ambassadors
  where id = p_id
  for update;

  if not found then
    raise exception 'partners:not_found' using errcode = 'P0001';
  end if;

  v_from := a.status;

  -- Preserve the existing status model while preventing accidental arbitrary states.
  if p_to not in ('applied', 'approved', 'active', 'paused', 'rejected') then
    raise exception 'partners:invalid_status' using errcode = 'P0001';
  end if;

  -- Activation must be able to produce a usable referral identity in the same transaction.
  if p_to = 'active' then
    select slug into v_campaign
    from public.ambassador_campaigns
    where status = 'live'
      and (starts_on is null or starts_on <= current_date)
      and (ends_on is null or ends_on >= current_date)
    order by
      case when slug = 'ambassador-evergreen' then 0 else 1 end,
      starts_on desc nulls last,
      created_at asc
    limit 1;

    if v_campaign is null then
      raise exception 'partners:campaign_not_live' using errcode = 'P0001';
    end if;
  end if;

  update public.ambassadors
  set
    status = p_to,
    decided_by = case when p_to in ('approved', 'rejected') then p_actor else decided_by end,
    decided_at = case when p_to in ('approved', 'rejected') then now() else decided_at end,
    activated_at = case when p_to = 'active' then coalesce(activated_at, now()) else activated_at end,
    paused_at = case when p_to = 'paused' then now() when p_to = 'active' then null else paused_at end,
    note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), note),
    updated_at = now()
  where id = p_id;

  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note)
  values (p_id, v_from, p_to, p_actor, left(p_note, 500));

  if p_to = 'active' then
    v_link := public.ambassador_link_create(a.user_id, v_campaign, 'campus');
  end if;

  return jsonb_build_object(
    'ambassadorId', p_id,
    'from', v_from,
    'status', p_to,
    'campaign', v_campaign,
    'referral', v_link
  );
end $$;

revoke all on function public.ambassador_transition(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.ambassador_transition(uuid,text,text,text) to service_role;
