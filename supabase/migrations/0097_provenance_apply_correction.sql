-- 0097_provenance_apply_correction (M12 UI and trust layer): the last step of the provider correction workflow.
-- Additive: one security-definer function, service role only.
--
-- Workflow so far (0040, 0043): a claim is submitted -> an editor reviews it -> accepting it opens a fact-level review flag.
-- Nothing yet turned an accepted claim into evidence. This function does, through the EXISTING M3 evidence gate
-- (private.m3_record_fact_evidence), and nowhere else:
--   * only an ACCEPTED correction that names a listing can be applied;
--   * the evidence must come from an OFFICIAL source (tier 1 or 2) that belongs to that same listing; a snapshot, if given,
--     must belong to that source;
--   * the evidence is recorded as 'supported' / 'reviewed'. It is never 'verified': strict verification stays an editorial
--     decision through the M3 strict gate, and the listing's own facts are not edited here;
--   * the correction's open review flag is cleared with the editor as actor;
--   * idempotent: applying twice returns the first evidence id and writes nothing more;
--   * audited in public.source_audit_log (action 'applied') with the evidence id.
--
-- Rollback: drop function public.provenance_apply_correction(bigint, bigint, bigint, text, text);

create or replace function public.provenance_apply_correction(p_correction_id bigint, p_source_id bigint, p_snapshot_id bigint, p_actor_ref text, p_note text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r public.source_corrections%rowtype;
  s public.opportunity_sources%rowtype;
  v_prev bigint;
  v_evidence bigint;
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_note), '') is null then
    raise exception 'applying a correction needs an editorial actor and a note';
  end if;
  select * into r from public.source_corrections where id = p_correction_id for update;
  if not found then raise exception 'Unknown correction %', p_correction_id; end if;

  select (a.detail->>'evidence_id')::bigint into v_prev
    from public.source_audit_log a
   where a.subject_type = 'correction' and a.subject_id = p_correction_id::text and a.action = 'applied'
   order by a.id limit 1;
  if v_prev is not null then return v_prev; end if;

  if r.state <> 'accepted' then raise exception 'only an accepted correction can be applied'; end if;
  if r.cycle_id is null then raise exception 'a correction that names no listing has no evidence to record'; end if;

  select * into s from public.opportunity_sources where id = p_source_id;
  if not found then raise exception 'Unknown source %', p_source_id; end if;
  if s.cycle_id is distinct from r.cycle_id then raise exception 'the source does not belong to the correction''s listing'; end if;
  if not s.is_official or s.tier > 2 then raise exception 'evidence must come from an official source (tier 1 or 2)'; end if;
  if p_snapshot_id is not null then
    perform 1 from public.opportunity_source_snapshots where id = p_snapshot_id and source_id = p_source_id;
    if not found then raise exception 'the snapshot does not belong to the source'; end if;
  end if;

  v_evidence := private.m3_record_fact_evidence(r.cycle_id, r.fact_key, r.claimed_value, p_source_id, p_snapshot_id, 'supported', 'reviewed', p_actor_ref, p_note, null);

  update public.source_fact_flags
     set flag_state = 'cleared', cleared_at = pg_catalog.now(), cleared_by = p_actor_ref,
         clear_note = left('evidence recorded from correction #' || r.id::text || ': ' || p_note, 1000)
   where cycle_id = r.cycle_id and fact_key = r.fact_key and flag_state = 'open'
     and reason = 'accepted provider correction #' || r.id::text || ' awaits evidence review';

  perform private.source_audit('correction', p_correction_id::text, 'applied', p_actor_ref,
    pg_catalog.jsonb_build_object('evidence_id', v_evidence, 'source_id', p_source_id, 'snapshot_id', p_snapshot_id));
  return v_evidence;
end;
$$;

revoke all on function public.provenance_apply_correction(bigint, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.provenance_apply_correction(bigint, bigint, bigint, text, text) to service_role;
