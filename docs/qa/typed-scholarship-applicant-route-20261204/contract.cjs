"use strict";
const assert = require("node:assert/strict");
// Contract spike only. The evidence fixtures are not credentials, approvals, or authentic byte captures.
function assess(input) {
  const reasons = new Set();
  const { today, opensOn, deadlineOn, level, eligibility, route } = input;
  const ymd = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
    Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
  function cleanUrl(s) {
    try {
      const u = new URL(s);
      if (u.protocol === "https:" && !u.username && !u.password && !u.port && !u.hash &&
          !u.hostname.endsWith(".") && /^[a-z0-9.-]+$/.test(u.hostname)) return u.href;
    } catch {}
    return null;
  }
  const exact = (s, list) => s !== null && (list ?? []).includes(s);
  const sources = (input.sources ?? []).map(cleanUrl);
  const fact = (url, key) => Boolean(url && (input.observations ?? []).some((o) => o.url === url &&
    o.checkedOn === today && o.status === 200 && /^[a-f0-9]{64}$/.test(o.sha256 ?? "") && o.facts?.includes(key)));
  if (!ymd(today) || !ymd(opensOn) || !ymd(deadlineOn) || opensOn > today || deadlineOn <= today)
    reasons.add("application-window");
  if (!["secondary", "undergraduate", "postgraduate"].includes(level?.mapped) || !level?.providerLabel ||
      level.mappingEvidence !== "explicit") reasons.add("education-level");
  if (!["explicit-list", "explicit-unrestricted"].includes(eligibility?.kind) || eligibility.evidenced !== true ||
      (eligibility.kind === "explicit-list" && (!eligibility.countries?.length || !eligibility.countries.every((c) => /^[A-Z]{2}$/.test(c)))))
    reasons.add("eligibility-scope");
  if (sources.length < 2 || sources.length > 4 || new Set(sources).size !== sources.length || !sources.every((u) => fact(u, "source-active")))
    reasons.add("source-observations");
  const instructions = (route?.instructions ?? []).map(cleanUrl);
  const noticesOk = instructions.length > 0 && new Set(instructions).size === instructions.length &&
    instructions.every((u) => exact(u, input.pinnedSponsorNotices) && sources.includes(u) && fact(u, "application-method"));
  let guidance = null;
  if (route?.kind === "official-email") {
    const mailbox = typeof route.mailbox === "string" && route.mailbox.match(/^[a-z0-9.!_%+-]+@([a-z0-9.-]+)$/i);
    const host = mailbox && mailbox[1].toLowerCase();
    if (!noticesOk || !host || host !== input.pinnedMailboxDomain ||
        route.proof !== "address-and-instructions-published" || route.sendAttempted !== false ||
        Object.hasOwn(route, "submissionUrl") || !instructions.every((u) => fact(u, "official-email-instructions")))
      reasons.add("official-email-route");
    else guidance = { label: "Read official application instructions", urls: instructions };
  } else if (route?.kind === "online-form") {
    const dest = cleanUrl(route.submissionUrl);
    if (!noticesOk || !exact(dest, input.pinnedSponsorLinkedForms) || !sources.includes(dest) ||
        route.proof !== "blank-current-intake-visible" || !fact(dest, "accepting-applications") ||
        !instructions.every((u) => fact(u, "sponsor-links-exact-form"))) reasons.add("online-form-route");
    else guidance = { label: "Apply on the official form", urls: [dest] };
  } else reasons.add("application-route");
  return { result: reasons.size ? "held" : "ready-for-authorized-review", reasons: Array.from(reasons),
    proposedPublicGuidance: reasons.size ? null : guidance, publishable: false };
}

function test() {
  const A = "https://university.example/notices/a", B = "https://university.example/notices/b";
  const D = "https://forms.example/apply/b";
  const today = "2026-12-04";
  const obs = (url, ...facts) => ({ url, checkedOn: today, status: 200, sha256: "a".repeat(64), facts: ["source-active", ...facts] });
  const mail = { today, opensOn: "2026-11-25", deadlineOn: "2026-12-20",
    level: { providerLabel: "MPhil", mapped: "postgraduate", mappingEvidence: "explicit" },
    eligibility: { kind: "explicit-list", countries: ["GH"], evidenced: true },
    pinnedSponsorNotices: [A, B], pinnedMailboxDomain: "university.example",
    sources: [A, B], observations: [A, B].map((u) => obs(u, "application-method", "official-email-instructions")),
    route: { kind: "official-email", instructions: [A, B], mailbox: "scholarships@university.example",
      proof: "address-and-instructions-published", sendAttempted: false } };
  const form = { ...mail, sources: [A,D], pinnedSponsorLinkedForms: [D],
    observations: [obs(A, "application-method", "sponsor-links-exact-form"), obs(D, "accepting-applications")],
    route: { kind: "online-form", instructions: [A], submissionUrl: D, proof: "blank-current-intake-visible" } };
  let count = 0;
  const omit = (r, reason) => {
    const x = assess(r);
    assert.equal(x.result, "held");
    assert.ok(x.reasons.includes(reason), reason);
    assert.equal(x.proposedPublicGuidance, null);
    assert.equal(x.publishable, false);
    count++;
  };
  const official = assess(mail);
  assert.deepEqual(official.proposedPublicGuidance, { label: "Read official application instructions", urls: [A, B] });
  assert.equal(official.publishable, false); assert.ok(!JSON.stringify(official).includes("@")); count++;
  assert.deepEqual(assess(form).proposedPublicGuidance?.urls, [D]); count++;
  omit({ ...mail, route: { ...mail.route, mailbox: "test@university.example.other.example" } }, "official-email-route");
  omit({ ...mail, route: { ...mail.route, instructions: ["https://other.example/"] } }, "official-email-route");
  omit({ ...mail, route: { ...mail.route, submissionUrl: A } }, "official-email-route");
  omit({ ...mail, route: { ...mail.route, sendAttempted: true } }, "official-email-route");
  omit({ ...mail, route: { ...mail.route, proof: "unconfirmed" } }, "official-email-route");
  omit({ ...form, route: { ...form.route, proof: "shell-only" } }, "online-form-route");
  omit({ ...form, route: { ...form.route, submissionUrl: D + "?next=foo" } }, "online-form-route");
  omit({ ...form, observations: [form.observations[0], {...form.observations[1], status: 401}] }, "online-form-route");
  omit({ ...mail, observations: mail.observations.map((o) => ({ ...o, checkedOn: "2026-12-03" })) }, "source-observations");
  omit({ ...mail, sources: [A, A] }, "source-observations");
  omit({ ...form, level: { providerLabel: "Higher Diploma", mapped: null, mappingEvidence: "unmapped" } }, "education-level");
  omit({ ...form, level: { providerLabel: "Higher Diploma", mapped: "postgraduate", mappingEvidence: "guessed-from-entry" } }, "education-level");
  omit({ ...mail, opensOn: null }, "application-window");
  omit({ ...mail, eligibility: { kind: "not-published" } }, "eligibility-scope");
  omit({ ...mail, opensOn: "2026-11-31" }, "application-window");
  omit({ ...mail, deadlineOn: today }, "application-window");
  omit({ ...mail, opensOn: null, eligibility: { kind: "not-published" }, observations: [] }, "application-window");
  const held = assess({ ...form, opensOn: null, eligibility: { kind: "not-published" },
    level: { providerLabel: "Higher Diploma", mapped: null, mappingEvidence: "unmapped" },
    route: { ...form.route, proof: "shell-only" }, observations: [] });
  for (const reason of ["application-window", "eligibility-scope", "education-level", "online-form-route", "source-observations"])
    assert.ok(held.reasons.includes(reason), reason);
  assert.equal(held.publishable, false); assert.equal(held.proposedPublicGuidance, null); count++;
  return count;
}
module.exports = { assess, test };
if (require.main === module) console.log(test() + " synthetic contract checks passed.");
