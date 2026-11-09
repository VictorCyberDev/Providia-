import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec('create role anon; create role authenticated; create role service_role');
  await db.exec(readFileSync('tests/sql/recovery-schema-fixture.sql', 'utf8'));
  await db.exec(readFileSync('tests/sql/recovery-metrics-schema-fixture.sql', 'utf8')
    .replace("default lower(substr(encode(gen_random_bytes(6), 'hex'::text), 1, 8))", ''));
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid);
    create table analytics_events(session_id text, at timestamptz, kind text, path text);
    alter table growth_run_artifacts add unique(run_id,lane,artifact_type,artifact_id);
    create schema extensions;
    create function extensions.digest(text,text) returns bytea language sql as
      $$ select sha256(convert_to($1,'UTF8')) $$;
    create schema net;
    create table net._http_response(id bigint, status_code integer, timed_out boolean, content text, created timestamptz);
    create sequence net.test_request_id;
    create function net.http_get(url text, headers jsonb, timeout_milliseconds integer)
      returns bigint language sql as $$ select nextval('net.test_request_id') $$;
    create function growth_tracker_publish_seo(p jsonb) returns jsonb language plpgsql as $$
    begin
      if p->>'primary_keyword' is null then raise exception 'growth:missing_seo_strategy'; end if;
      return jsonb_build_object('accepted',true);
    end $$;
  `);
  const migrations = 'supabase/migrations';
  await db.exec(readFileSync(migrations + '/20261105080134_growth_recovery_commissioning.sql', 'utf8'));
  const patch = readdirSync(migrations).find(name => name.endsWith('_growth_recovery_execution_handoff.sql'));
  await db.exec(readFileSync(migrations + '/' + patch, 'utf8'));
  const first = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const owner = 'test-handoff-owner';
  const { day } = await first("select (now() at time zone 'Africa/Lagos')::date::text as day");
  const claim = async (worker) => (await first('select growth_recovery_claim($1,$2) value', [day, worker])).value;
  const { run_id: run } = await claim(owner);
  const finish = (await first('select growth_recovery_finish_tick($1,$2) value', [run, owner])).value;
  assert.equal(finish.status, 'paused');
  assert.equal(finish.awaiting_stage, 'sense');
  assert.equal(finish.all_verified, false);
  assert.equal((await claim('test-handoff-next')).run_id, run);
  const runOwner = 'test-handoff-next';

  const invalid = await first("select growth_recovery_execute($1,$2,'seo:africa',$3) value",
    [run, runOwner, { region: 'africa' }]);
  assert.equal(invalid.value.validation_reason, 'growth:missing_seo_strategy');
  const repeated = await first("select growth_recovery_execute($1,$2,'seo:africa',$3) value",
    [run, runOwner, { region: 'africa' }]);
  assert.equal(repeated.value.reason, 'terminal_operation');
  const corrected = await first("select growth_recovery_execute($1,$2,'seo:africa',$3) value",
    [run, runOwner, { region: 'africa', primary_keyword: 'sample fixture' }]);
  assert.equal(corrected.value.executed, true);

  const { id: prospect } = await first(`insert into growth_prospects(
    prospect_type,name,organization,source_urls,evidence,why_fit,contact_route,contact_source,
    draft_subject,draft_body,stage,dedupe_key,last_researched_at,growth_run_id,sponsored_seat_angle)
    values('foundation','Fixture','Fixture Foundation',array['https://official.example'],repeat('evidence ',5),
    repeat('why fit ',5),'https://official.example','https://official.example','Fixture',repeat('draft ',25),
    'ready_for_review','test-key',now(),$1,'Sponsored seats') returning id`, [run]);
  await first("select growth_tracker_link_artifact($1,'commercial','prospect',$2)", [run, prospect]);
  await first("update growth_prospects set last_researched_at=now()+interval '1 day',growth_run_id=null where id=$1", [prospect]);
  await first("select growth_tracker_link_artifact($1,'commercial','prospect',$2)", [run, prospect]);
  const { value: ledger } = await first('select growth_recovery_ledger($1) value', [run]);
  assert.equal(ledger.objectives.find(lane => lane.lane === 'commercial').verified_count, 1);

  const { id: asset } = await first(`insert into growth_content_assets(slug,kind,title,region,primary_keyword,
    search_intent,meta_title,meta_description,published_at,growth_run_id) values
    ('fixture-guide','newsroom_item','Fixture Scholarship Guide','africa','guide','apply','Fixture Scholarship Guide',
     'Fixture description',now(),$1) returning id`, [run]);
  const { id: version } = await first(`insert into growth_content_versions(asset_id,version,status,title,body,blocks)
    values($1,1,'published','Fixture Scholarship Guide','Fixture content','[{}]') returning id`, [asset]);
  await first("insert into growth_content_sources(version_id,source_type,ref,url) values($1,'official_url','https://official.example','https://official.example')", [version]);
  await first("select growth_tracker_link_artifact($1,'seo','content_asset',$2,'africa','published')", [run, asset]);
  const probe = async () => (await first('select growth_recovery_check_seo($1,$2,$3) value', [run, runOwner, asset])).value;
  const request = await probe();
  assert.equal(request.state, 'queued');
  assert.equal((await probe()).state, 'queued');
  await first("insert into net._http_response values($1,200,false,$2,now())", [request.request_id,
    '<link rel="canonical" href="https://providia.app/newsroom/fixture-guide"><h1>Fixture Scholarship Guide</h1><a href="/signup">Sign up</a><a href="https://official.example">Official source</a>']);
  assert.equal((await probe()).state, 'verified');
  assert.equal((await probe()).replayed, true);
  console.log('PASS: lease release and resume, validation diagnostics, corrected-input retry, immutable prospect evidence, HTTP proof and replay');
} catch (error) {
  console.error(error.message, error.code, error.position, error.where, error.query?.slice(Number(error.position)-100,Number(error.position)+120));
  process.exitCode = 1;
} finally {
  await db.close();
}
