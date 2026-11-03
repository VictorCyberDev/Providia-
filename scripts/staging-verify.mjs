#!/usr/bin/env node
/**
 * Staging verification for the Context Engine migrations (0138, 0139). RUN ONLY AGAINST A STAGING PROJECT that already has
 * 0138 and 0139 applied. It refuses to run against the production project ref.
 *
 *   STAGING_SUPABASE_URL=https://<staging-ref>.supabase.co \
 *   STAGING_ANON_KEY=... STAGING_SERVICE_ROLE_KEY=... node scripts/staging-verify.mjs
 *
 * It creates two throw-away users (A and B), checks each behaviour below, prints PASS/FAIL per check, and deletes both users.
 *  1 sign-up metadata persists country/level on the server as an INFERRED education country
 *  2 profile_apply_context: user correction wins; IP never overwrites; citizenship not settable by IP
 *  3 RLS: B cannot read A's profile / user_state / product_events; direct column writes are refused
 *  4 cross-device: A writes user_state on "device 1"; a second session of A ("device 2") reads it; B cannot
 *  5 conflict: device 2 writes newer state; device 1 re-reads and sees the newer copy (server copy wins by timestamp)
 *  6 storage: A uploads to vault/<A>/; B cannot read, list, update or delete it; a signed URL works for A and expires
 *  7 product events: allow-listed name records, unknown refused, clients cannot read the table
 */
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.STAGING_SUPABASE_URL, ANON = process.env.STAGING_ANON_KEY, SERVICE = process.env.STAGING_SERVICE_ROLE_KEY;
if (!URL_ || !ANON || !SERVICE) { console.error("Set STAGING_SUPABASE_URL, STAGING_ANON_KEY, STAGING_SERVICE_ROLE_KEY"); process.exit(2); }
if (URL_.includes("lspjcibznfeqvwoqpquz")) { console.error("Refusing to run against the production project."); process.exit(2); }

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  -> ${detail}`}`); };
const stamp = Date.now();
const pw = `Pv!${stamp}aA1`;

async function makeUser(tag, meta) {
  const email = `pv-verify-${tag}-${stamp}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: meta });
  if (error) throw error;
  return { id: data.user.id, email };
}
async function session(email) {
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: pw });
  if (error) throw error;
  return c;
}

const users = [];
try {
  const A = await makeUser("a", { full_name: "A", country: "gb", country_source: "manual", level: "postgraduate" });
  const B = await makeUser("b", { full_name: "B" });
  users.push(A, B);
  const a1 = await session(A.email), a2 = await session(A.email), b = await session(B.email);

  // 1
  const { data: pa } = await admin.from("profiles").select("country, level, education_country, location_provenance").eq("id", A.id).single();
  check("1 sign-up country persisted on the server", pa?.country === "GB" && pa?.education_country === "GB", JSON.stringify(pa));
  check("1 sign-up level persisted", pa?.level === "postgraduate");
  check("1 sign-up never CONFIRMS the education country", pa?.location_provenance?.educationCountry?.confidence === "inferred", JSON.stringify(pa?.location_provenance));

  // 2
  await a1.rpc("profile_apply_context", { p: { educationCountry: { value: "DE", source: "ip", confidence: "confirmed" } } });
  let { data: r } = await a1.from("profiles").select("education_country").eq("id", A.id).single();
  check("2 IP never overwrites the sign-up suggestion", r?.education_country === "GB", r?.education_country);
  await a1.rpc("profile_apply_context", { p: { educationCountry: { value: "NG", source: "user", confidence: "confirmed" } } });
  ({ data: r } = await a1.from("profiles").select("education_country, country").eq("id", A.id).single());
  check("2 user correction wins and keeps legacy country in step", r?.education_country === "NG" && r?.country === "NG", JSON.stringify(r));
  await a1.rpc("profile_apply_context", { p: { educationCountry: { value: "FR", source: "ip", confidence: "inferred" }, citizenshipCountries: { value: ["FR"], source: "ip", confidence: "inferred" } } });
  ({ data: r } = await a1.from("profiles").select("education_country, citizenship_countries").eq("id", A.id).single());
  check("2 IP cannot replace a confirmed fact or set citizenship", r?.education_country === "NG" && !r?.citizenship_countries, JSON.stringify(r));

  // 3
  const { data: seen } = await b.from("profiles").select("id").eq("id", A.id);
  check("3 B cannot read A's profile", (seen ?? []).length === 0);
  const upd = await a1.from("profiles").update({ education_country: "US" }).eq("id", A.id);
  check("3 direct write to education_country is refused", Boolean(upd.error), "no error returned");

  // 4 + 5
  const t1 = new Date().toISOString();
  await a1.from("user_state").upsert({ user_id: A.id, state: { profile: { country: "NG", level: "postgraduate" }, saved: ["x"] }, updated_at: t1 });
  const { data: dev2 } = await a2.from("user_state").select("state, updated_at").eq("user_id", A.id).maybeSingle();
  check("4 second device receives the same state", dev2?.state?.saved?.[0] === "x" && dev2?.state?.profile?.country === "NG");
  const { data: bState } = await b.from("user_state").select("state").eq("user_id", A.id);
  check("4 B cannot read A's state", (bState ?? []).length === 0);
  const t2 = new Date(Date.now() + 1000).toISOString();
  await a2.from("user_state").upsert({ user_id: A.id, state: { profile: { country: "NG", level: "postgraduate" }, saved: ["x", "y"] }, updated_at: t2 });
  const { data: back } = await a1.from("user_state").select("state, updated_at").eq("user_id", A.id).maybeSingle();
  check("5 device 1 sees device 2's newer copy", back?.state?.saved?.length === 2 && Date.parse(back.updated_at) >= Date.parse(t2));

  // 6
  const path = `${A.id}/verify.pdf`;
  const up = await a1.storage.from("vault").upload(path, new Blob(["%PDF-1.4 test"], { type: "application/pdf" }), { upsert: true });
  check("6 A can upload to their own folder", !up.error, up.error?.message);
  const rd = await b.storage.from("vault").download(path);
  check("6 B cannot download A's document", Boolean(rd.error));
  const ls = await b.storage.from("vault").list(A.id);
  check("6 B cannot list A's folder", (ls.data ?? []).length === 0);
  const rm = await b.storage.from("vault").remove([path]);
  check("6 B cannot delete A's document", (rm.data ?? []).length === 0);
  const wr = await b.storage.from("vault").upload(`${A.id}/b-was-here.pdf`, new Blob(["x"], { type: "application/pdf" }));
  check("6 B cannot write into A's folder", Boolean(wr.error));
  const signed = await a1.storage.from("vault").createSignedUrl(path, 3);
  const ok1 = signed.data?.signedUrl ? (await fetch(signed.data.signedUrl)).status : 0;
  check("6 signed URL works for A", ok1 === 200, String(ok1));
  await new Promise((r2) => setTimeout(r2, 4500));
  const ok2 = signed.data?.signedUrl ? (await fetch(signed.data.signedUrl)).status : 0;
  check("6 signed URL has expired", ok2 >= 400, String(ok2));
  const pub = await fetch(`${URL_}/storage/v1/object/public/vault/${path}`);
  check("6 the bucket is not public", pub.status >= 400, String(pub.status));
  await a1.storage.from("vault").remove([path]);

  // 7
  const good = await a1.rpc("record_product_event", { p_name: "scholarship_saved", p_props: { surface: "detail" }, p_return: "email" });
  const bad = await a1.rpc("record_product_event", { p_name: "sell_my_data", p_props: {}, p_return: null });
  check("7 allow-listed event records", good.data === true, JSON.stringify(good));
  check("7 unknown event refused", bad.data === false, JSON.stringify(bad));
  const readBack = await a1.from("product_events").select("id");
  check("7 clients cannot read product_events", Boolean(readBack.error) || (readBack.data ?? []).length === 0);
  const summ = await a1.rpc("product_activation_summary", { p_days: 30 });
  check("7 activation summary is not callable by clients", Boolean(summ.error));
} catch (e) {
  console.error("ERROR", e);
  results.push(false);
} finally {
  for (const u of users) await admin.auth.admin.deleteUser(u.id).catch(() => {});
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
