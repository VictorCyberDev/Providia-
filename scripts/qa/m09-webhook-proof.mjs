import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

const app = process.env.NEXT_PUBLIC_SITE_URL;
const db = process.env.NEXT_PUBLIC_SUPABASE_URL;
const adminKey = process.env.SUPABASE_SECRET_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (process.env.CI !== "true" || process.env.PROVIDIA_M09_WEBHOOK_PROOF !== "1" ||
    app !== "http://127.0.0.1:3137" || !/^http:\/\/(?:127\.0\.0\.1|localhost):54321$/.test(db ?? "") ||
    !adminKey || !anonKey) throw new Error("Only disposable loopback Supabase is allowed");
const status = JSON.parse(readFileSync(process.env.RUNNER_TEMP + "/providia-learn-local-status.json", "utf8"));
const pg = new URL(status.DB_URL);
if (status.API_URL !== db || pg.protocol !== "postgresql:" || !["127.0.0.1","localhost"].includes(pg.hostname) ||
    pg.port !== "54322" || pg.pathname !== "/postgres") throw new Error("Only disposable PostgreSQL is allowed");
const reference = "pv_m09_" + randomBytes(12).toString("hex");
const secret = "sk_test_local_m09_" + randomBytes(20).toString("hex");
const amount = 550000;
const email = "m09-fixture-" + randomUUID() + "@example.invalid";
const password = "Loopback!Only9-" + randomUUID();
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(db, adminKey, options);
const auth = createClient(db, anonKey, options);
const fakePath = "/transaction/verify/" + reference;
let fixtureMode = "unavailable";
let verifies = 0;
let forbidden = 0;
const provider = createServer((request, response) => {
  if (request.method !== "GET" || request.url !== fakePath || request.headers.authorization !== "Bearer " + secret) {
    forbidden++;
    response.writeHead(400).end("{}");
    return;
  }
  verifies++;
  response.setHeader("Content-Type", "application/json");
  if (fixtureMode === "unavailable") {
    response.writeHead(503).end(JSON.stringify({ status: false }));
    return;
  }
  response.end(JSON.stringify({ status: true, data: { status: "success", reference, amount, currency: "NGN", channel: "fixture" } }));
});
const derivedFrom = (dict) => Object.fromEntries(Object.entries(dict).filter(([name]) => !/PAYSTACK|BREVO|RESEND|OWNER_EMAIL|AMBASSADOR_COMMISSION_BPS/.test(name)));
const sql = (input) => {
  const result = spawnSync("psql", ["-Xbq", "--set=ON_ERROR_STOP=1"], {
    env: {
      ...process.env, PGHOST: pg.hostname, PGPORT: pg.port, PGDATABASE: "postgres",
      PGUSER: decodeURIComponent(pg.username), PGPASSWORD: decodeURIComponent(pg.password),
    },
    input, encoding: "utf8", timeout: 7000,
  });
  if (result.status !== 0) throw new Error("Disposable SQL setup or teardown failed: " + String(result.stderr).slice(0, 250));
};
const removeFailTrigger = "drop trigger if exists qa_m09_transient_apply on public.payments; drop function if exists public.qa_m09_transient_apply();";
let child;
let userId;
try {
  provider.listen(3138, "127.0.0.1");
  await once(provider, "listening");
  child = spawn(process.execPath, [
    "--require", resolve("scripts/qa/m09-loopback-fetch.cjs"),
    resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "-p", "3137",
  ], {
    env: {
      ...derivedFrom(process.env), PAYSTACK_SECRET_KEY: secret, PROVIDIA_M09_REFERENCE: reference,
    }, stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.resume();
  child.stderr.resume();
  let healthy = false;
  for (let i = 0; i < 60; i++) {
    if ((await fetch(app + "/privacy", { redirect: "error" }).catch(() => null))?.ok) {
      healthy = true;
      break;
    }
    if (child.exitCode !== null) break;
    await sleep(500);
  }
  assert.ok(healthy, "Built Next app must be healthy on loopback");

  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(user.data.user && !user.error, "Disposable account creation");
  userId = user.data.user.id;
  const browserEquivalentAuth = await auth.auth.signInWithPassword({ email, password });
  assert.ok(browserEquivalentAuth.data.user && !browserEquivalentAuth.error, "Disposable auth session is established");
  const inserted = await admin.from("payments").insert({ reference, user_id: userId, amount_kobo: amount, status: "pending", months: 1, currency: "NGN" });
  assert.equal(inserted.error?.code ?? "ok", "ok", "Seed one synthetic pending payment");

  const snapshot = async () => {
    const [payments, profile, currentPlan] = await Promise.all([
      admin.from("payments").select("reference,status,applied_at,starts_at,ends_at").eq("user_id", userId),
      admin.from("profiles").select("plan,plus_until,paid_until,trial_used_at").eq("id", userId).single(),
      auth.rpc("my_plan"),
    ]);
    assert.equal(payments.error?.code ?? "ok", "ok", "Read synthetic payment via Supabase");
    assert.equal(profile.error?.code ?? "ok", "ok", "Read synthetic entitlement profile via Supabase");
    assert.equal(currentPlan.error?.code ?? "ok", "ok", "Read plan as the authenticated owner");
    assert.equal(payments.data.length, 1, "Exactly one reference/payment row");
    return { payment: payments.data[0], profile: profile.data, plan: currentPlan.data };
  };
  const before = await snapshot();
  assert.equal(before.payment.status, "pending");
  assert.equal(before.payment.applied_at, null);
  assert.equal(before.profile.paid_until, null);
  assert.equal(before.plan.plus, false);

  // Intentionally inconsistent webhook fields are never the authority for granting Plus.
  const raw = JSON.stringify({ event: "charge.success", data: { reference, amount: 1, currency: "USD" } });
  const signature = createHmac("sha512", secret).update(raw).digest("hex");
  const post = (sig = signature) => fetch(app + "/api/pay/webhook", {
    method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": sig },
    body: raw, redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  assert.equal((await post("0".repeat(128))).status, 401, "Invalid HMAC rejected");
  assert.equal(verifies, 0, "Invalid HMAC cannot contact even fixture verifier");
  const unavailable = await post();
  assert.equal(unavailable.status, 503, "Provider verification unavailability is retryable");
  assert.equal(unavailable.headers.get("cache-control"), "no-store");
  assert.equal(verifies, 1);
  assert.deepEqual(await snapshot(), before, "Temporary provider failure cannot alter payment or entitlement");
  console.log("PASS realistic signed HTTP delivery with temporary independent verification outage: retryable 503, no change");

  fixtureMode = "success";
  sql("create function public.qa_m09_transient_apply() returns trigger language plpgsql as $$ begin if NEW.reference = '" + reference +
      "' then raise exception 'disposable transient write failure'; end if; return NEW; end; $$; " +
      "create trigger qa_m09_transient_apply before update on public.payments for each row execute function public.qa_m09_transient_apply();");
  assert.equal((await post()).status, 503, "Verified real PostgreSQL write failure is retryable");
  assert.equal(verifies, 2);
  assert.deepEqual(await snapshot(), before, "Failed database transaction cannot partially grant an entitlement");
  sql(removeFailTrigger);
  console.log("PASS real isolated PostgreSQL trigger-induced payment apply failure: retryable 503, full rollback");

  const successes = await Promise.all([post(), post(), post()]);
  assert.ok(successes.every((response) => response.status === 200), "Simultaneous valid deliveries receive handled acknowledgement");
  const accepted = await snapshot();
  assert.equal(accepted.payment.status, "success");
  assert.ok(accepted.payment.applied_at && accepted.payment.starts_at && accepted.payment.ends_at);
  assert.equal(Date.parse(accepted.payment.ends_at) - Date.parse(accepted.payment.starts_at), 30 * 86_400_000);
  assert.equal(accepted.profile.paid_until, accepted.payment.ends_at);
  assert.equal(accepted.profile.plan, "free", "The paid window does not overwrite baseline plan or trial");
  assert.equal(accepted.profile.plus_until, null);
  assert.equal(accepted.profile.trial_used_at, null);
  assert.equal(accepted.plan.plus, true);
  assert.equal(accepted.plan.source, "paystack");
  const replayStart = verifies;
  assert.equal((await post()).status, 200, "Subsequent replay safely acknowledged");
  assert.equal(verifies, replayStart, "An already-applied payment doesn't reconsult the provider");
  assert.deepEqual(await snapshot(), accepted, "Duplicate delivery never adds an additional paid window");
  assert.equal(forbidden, 0, "Only the local provider verification endpoint was called");
  console.log("PASS three simultaneous valid retries and one later replay: exactly one real 30-day window in private entitlement state");
} finally {
  try { sql(removeFailTrigger); } catch { /* stack teardown also discards all state */ }
  if (userId) await admin.auth.admin.deleteUser(userId);
  child?.kill();
  provider.closeAllConnections();
  provider.close();
}
