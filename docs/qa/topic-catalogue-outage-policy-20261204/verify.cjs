'use strict';
// Local counterfactual exercise; no network, Next, hosted provider, or production writes.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');
const pin = '8a374b983975dd331ba7c1a9937f32cf5efc3bcc';
const files = {"src/data/runtime.ts":"4db5224f8141c7b90dec0aaa4df119c747ee1c6bd2b6009f4aef659a1a99979e","src/app/(web)/scholarships/for/[topic]/page.tsx":"62e12b141f78af9ffacf48e44e30c5a4907df9b6d1d33f0db47a81ea9917de40","src/lib/search/open-inventory.ts":"f2ca9d38da524324f5a6e6e37cbef3d80134a8c79845f9af424b51eafd4556d1","src/components/web/topics.ts":"1173608da4fd7cefdb87b7e271e33d716081fcb5f26e7a8e2e846a7ba84f6664"};
const sourceArg = process.env.PROVIDIA_SEO_EMBEDDED;
const embedded = sourceArg ? JSON.parse(sourceArg) : null;
function source(path) {
  const s = embedded ? embedded[path] : execFileSync('git', ['show', `${pin}:${path}`], { encoding: 'utf8' });
  assert.equal(createHash('sha256').update(s).digest('hex'), files[path], `exact source bytes for ${path}`);
  return s;
}
const runtime = source('src/data/runtime.ts');
const topic = source('src/app/(web)/scholarships/for/[topic]/page.tsx');
const rules = source('src/lib/search/open-inventory.ts');
const topics = source('src/components/web/topics.ts');
function sliceBetween(s, start, end) {
  const a = s.indexOf(start), b = s.indexOf(end, a + start.length);
  assert(a !== -1 && b > a, `capture ${start}`);
  return s.slice(a, b);
}
const stripModule = (s) => s.replace(/^import .*?;\n/gm, '').replace(/^export /gm, '');
const asOf = '2026-12-04';
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [asOf + 'T00:00:00Z'])); }
}
const row = (id, deadline = '2027-01-15', opens = '2026-12-01', type = 'scholarship') => ({
  id, slug: id, deadline, opens, type, trust: 'verified', levels: ['undergraduate'],
  officialUrl: `https://example.invalid/${id}`
});
let feed = [];
let fetches = 0, rejectLogs = 0;
const context = {
  Date: FixedDate, AbortSignal, URL, console: { error() { rejectLogs++; } },
  process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-not-a-secret' } },
  // These boundary stubs keep this an inventory decision replay, not collector/schema validation.
  normalize: x => x, offKey: x => x, OPPORTUNITIES: [row('editorial')],
  kindOfOpportunity: o => o.type,
  taxonomyForKind: k => k === 'scholarship' ? 'scholarships' : 'other',
  // Only one metadata invocation is exercised per case. This is NOT React memoization verification.
  cache: f => f,
  fetch: async (_url, options) => {
    ++fetches; assert.equal(options.cache, 'no-store');
    if (feed instanceof Error) throw feed;
    return { ok: !feed.http, status: feed.http || 200, json: async () => feed };
  }
};
const program = [
  stripModule(rules),
  stripModule(topics),
  stripModule(runtime.slice(runtime.indexOf('async function collected()'))),
  'const getTopicCatalogue = cache(getRuntimeOpportunities);',
  stripModule(sliceBetween(topic, 'function listingsForTopic(', '/** Topic hub')),
  'Object.assign(globalThis, { generateMetadata, isOpenCatalogueCycle, listingsForTopic })'
].join('\n');
vm.runInNewContext(stripTypeScriptTypes(program), context);
const evaluate = async (slug, nextFeed) => {
  feed = nextFeed;
  return context.generateMetadata({ params: Promise.resolve({ topic: slug }) });
};

// Deliberately isolated output policy. A route/proxy owner—not generateMetadata—must set HTTP status.
function decide({ kind, health, currentThresholdMet, independentlyVerifiedEditorial }) {
  if (!['healthy', 'unavailable', 'unconfigured'].includes(health)) throw new TypeError('Unknown health');
  if (kind === 'invalid-static') return { status: 404, robots: 'noindex, follow', cacheControl: 'no-store' };
  if (kind === 'editorial-calendar') return { status: 200, robots: null, cacheControl: 'no-store' };
  if (kind !== 'inventory-hub') throw new TypeError('Unknown route');
  if (health === 'healthy') {
    return { status: 200, robots: currentThresholdMet ? null : 'noindex, follow', cacheControl: 'no-store' };
  }
  if (independentlyVerifiedEditorial === true) {
    return { status: 200, robots: null, cacheControl: 'no-store' };
  }
  return { status: 503, robots: null, retryAfter: 300, cacheControl: 'no-store' };
}
async function main() {
  const healthy = await evaluate('undergraduate', [
    { record: row('runtime-1') }, { record: row('runtime-2') }, { record: row('expired', '2026-12-01') },
    { record: row('not-open', '2027-01-20', '2027-01-01') }, { record: row('wrong-type', '2027-01-15', '2026-12-01', 'competition') }
  ]);
  assert.equal(healthy.robots, undefined);
  assert.equal(healthy.alternates.canonical, '/scholarships/for/undergraduate');
  const empty = await evaluate('undergraduate', []);
  const out = await evaluate('undergraduate', { http: 503 });
  const timeout = await evaluate('undergraduate', new Error('synthetic missing headers'));
  assert.equal(empty.robots.index, false);
  assert.equal(out.robots.index, false);
  assert.equal(timeout.robots.index, false);
  assert.equal(out.alternates.canonical, healthy.alternates.canonical);
  assert.equal(timeout.alternates.canonical, healthy.alternates.canonical);
  assert.equal(rejectLogs, 2);
  assert.equal(fetches, 4);
  assert.equal((await evaluate('closing-soon', { http: 503 })).robots, undefined);
  assert.equal(fetches, 4, 'closing-soon metadata independent of transport');
  assert.equal(context.isOpenCatalogueCycle(row('prior', '2026-12-03'), asOf), false);
  assert.equal(context.isOpenCatalogueCycle(row('today', '2026-12-04'), asOf), true);
  assert.equal(context.isOpenCatalogueCycle(row('future', '2027-01-15', '2026-12-05'), asOf), false);
  const before = fetches;
  assert.equal((await evaluate('not-a-providia-topic', [])).robots.index, false);
  assert.equal(fetches, before, 'invalid route metadata does not fetch');

  const cases = [
    [{ kind: 'inventory-hub', health: 'healthy', currentThresholdMet: true }, 200, null],
    [{ kind: 'inventory-hub', health: 'healthy', currentThresholdMet: false }, 200, 'noindex, follow'],
    [{ kind: 'inventory-hub', health: 'unavailable', currentThresholdMet: false }, 503, null],
    [{ kind: 'inventory-hub', health: 'unavailable', currentThresholdMet: true }, 503, null],
    [{ kind: 'inventory-hub', health: 'unconfigured', currentThresholdMet: false }, 503, null],
    [{ kind: 'inventory-hub', health: 'unavailable', independentlyVerifiedEditorial: false }, 503, null],
    [{ kind: 'inventory-hub', health: 'unavailable', independentlyVerifiedEditorial: true }, 200, null],
    [{ kind: 'editorial-calendar', health: 'unavailable' }, 200, null],
    [{ kind: 'invalid-static', health: 'unavailable' }, 404, 'noindex, follow']
  ];
  for (const [input, status, robots] of cases) {
    const plan = decide(input);
    assert.equal(plan.status, status);
    assert.equal(plan.robots, robots);
    assert.equal(plan.cacheControl, 'no-store');
    assert.equal(plan.retryAfter, status === 503 ? 300 : undefined);
    assert.equal('inventory' in plan, false, 'policy never supplies stored listings');
  }
  assert.throws(() => decide({ kind: 'inventory-hub', health: 'unknown' }), TypeError);
  assert.throws(() => decide({ kind: 'personalized', health: 'unavailable' }), TypeError);
  console.log('Pinned metadata: qualifying 200 policy -> healthy empty noindex -> HTTP 503/timeout input also noindex (same canonical). Calendar metadata does not fetch.');
  console.log('11 policy cases passed (9 plans, 2 invalid inputs). No browser, unmodified Next HTTP response, transport timing, hosted provider or production conclusions.');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
