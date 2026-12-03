import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SIGNUP_TERMS_VERSION } from "../../src/lib/auth/signup-terms-version.ts";

const app = "http://127.0.0.1:3106";
const mail = "http://127.0.0.1:54324";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(url && /^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(url) && key, "refusing non-local Auth service");
assert.equal(process.env.SIGNUP_COMPLETION_GATE, "1", "authority must be on in this disposable job");
const auth = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const email = "acceptance-" + randomUUID() + "@example.invalid";
const password = randomUUID() + "Aa9!";
const register = await auth.auth.signUp({ email, password });
assert.ok(!register.error && register.data.user && !register.data.session, "an unconfirmed signup must not be a session");
const preLogin = await auth.auth.signInWithPassword({ email, password });
assert.ok(preLogin.error && !preLogin.data.session, "unconfirmed email must not sign in");

let receipt;
for (let i = 0; i < 40 && !receipt; i++) {
  const list = await fetch(mail + "/api/v1/messages");
  if (list.ok) {
    const inbox = await list.json();
    const match = (inbox.messages || inbox.Messages || []).find((m) => JSON.stringify(m.To || m.to).includes(email));
    if (match?.ID || match?.id) {
      const msg = await fetch(mail + "/api/v1/message/" + encodeURIComponent(match.ID || match.id));
      if (msg.ok) receipt = await msg.json();
    }
  }
  if (!receipt) await wait(750);
}
assert.ok(receipt, "confirmation email must be captured inside local Mailpit");
const content = [receipt.Text, receipt.HTML, receipt.text, receipt.html].filter(Boolean).join("\n").replace(/&amp;/g, "&");
const links = content.match(/https?:\/\/[^\s<>"']+/g) || [];
const confirmation = links.map((value) => { try { return new URL(value); } catch { return null; } }).find((u) =>
  u && /^http:\/\/(localhost|127\.0\.0\.1):54321$/.test(u.origin) && u.pathname === "/auth/v1/verify");
assert.ok(confirmation, "email must contain a loopback-only Auth verification link");
const clicked = await fetch(confirmation, { redirect: "manual" });
assert.ok(clicked.status >= 200 && clicked.status < 400, "local confirmation could not complete");
const signedIn = await auth.auth.signInWithPassword({ email, password });
assert.ok(!signedIn.error && signedIn.data.session?.access_token, "confirmed email must start a real local session");

const headers = { authorization: "Bearer " + signedIn.data.session.access_token, origin: app, "content-type": "application/json" };
const status = () => fetch(app + "/api/profile/signup-status", { headers });
const complete = (data) => fetch(app + "/api/profile/signup-completion", { method: "POST", headers, body: JSON.stringify(data) });
const errorReason = async (response) => {
  const body = await response.clone().json().catch(() => null);
  return typeof body?.reason === "string" ? body.reason : "no safe reason";
};
const crossOrigin = await fetch(app + "/api/profile/signup-completion", {
  method: "POST", headers: { ...headers, origin: "https://untrusted.example" }, body: "{}",
});
assert.equal(crossOrigin.status, 403);
assert.equal(await errorReason(crossOrigin), "cross-site");
const initial = await status();
assert.equal(initial.status, 200);
assert.equal((await initial.json()).requiresCompletion, true);
const good = { country: "NG", countrySource: "manual", terms: true, termsVersion: SIGNUP_TERMS_VERSION };
const suggested = await complete({ ...good, countrySource: "ip" });
assert.equal(suggested.status, 422, await errorReason(suggested));
const stale = await complete({ ...good, termsVersion: "v999.0" });
assert.equal(stale.status, 409, await errorReason(stale));
const saved = await complete(good);
assert.equal(saved.status, 200, await errorReason(saved));
assert.deepEqual(await saved.json(), { completed: true, country: "NG" });
const final = await status();
assert.equal(final.status, 200);
assert.equal((await final.json()).requiresCompletion, false);
console.log("PASS disposable local email receipt, confirmation, guarded signup and durable completion. Not hosted Google or SMTP.");
