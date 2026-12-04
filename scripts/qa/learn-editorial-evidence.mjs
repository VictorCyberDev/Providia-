import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const coursePath = /^content\/courses\/([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const keyId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const oid = /^[0-9a-f]{40}$/;
const entries = (v) => Array.isArray(v) ? v : [];
const normalized = (v) => typeof v === "string" ? v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase() : "";
const has = (v) => typeof v === "string" && v.trim().length > 0;
const major = (v) => typeof v === "string" && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)
  && Number.isSafeInteger(Number(v.split(".")[0])) ? Number(v.split(".")[0]) : null;
export const fingerprint = (raw) => createHash("sha256").update(raw).digest("hex");

export function classifyEdition(previous, current) {
  const after = major(current?.version);
  if (after === null) return "invalid-version";
  if (previous === undefined) return "new";
  const before = major(previous?.version);
  if (before === null || after < before) return "invalid-version";
  return after === before ? "existing" : "major";
}

function publicCitation(v) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      /^[a-z][a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) && !/\.(?:test|local|invalid)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

function date(v, today) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > today) return false;
  const parsed = new Date(v + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
}

export function auditEvidence(course, raw, manifest, today = new Date().toISOString().slice(0, 10)) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return ["missing-evidence"];
  const issues = [];
  if (manifest.schemaVersion !== 1 || manifest.slug !== course.slug || manifest.version !== course.version || manifest.contentSha256 !== fingerprint(raw)) issues.push("exact-edition-mismatch");
  const review = manifest.review;
  const author = normalized(review?.author);
  const reviewer = normalized(review?.reviewer);
  if (!author || !reviewer || author === reviewer || /^(?:tbd|unknown|anonymous|ai|placeholder)$/i.test(reviewer) ||
      !date(review?.reviewedOn, today) || review?.decision !== "approve" || !has(review?.notes)) issues.push("independent-review-required");

  const evidence = new Map();
  for (const row of entries(manifest.lessons)) {
    if (!keyId.test(row?.moduleId ?? "") || !keyId.test(row?.lessonId ?? "")) { issues.push("invalid-evidence-lesson-id"); continue; }
    const key = row.moduleId + "/" + row.lessonId;
    if (evidence.has(key)) issues.push("duplicate-evidence:" + key);
    else evidence.set(key, row);
  }
  const outcomes = new Set();
  const deliverables = new Set();
  let count = 0;
  for (const m of entries(course.modules)) for (const l of entries(m.lessons)) {
    count++;
    const key = m.id + "/" + l.id;
    const e = evidence.get(key);
    evidence.delete(key);
    if (!e) { issues.push("missing-lesson:" + key); continue; }
    const outcome = normalized(e.outcome);
    if (!outcome || !entries(l.objectives).some((v) => normalized(v) === outcome) || outcomes.has(outcome)) issues.push("distinct-authored-outcome:" + key);
    else outcomes.add(outcome);
    const output = normalized(e.practice?.deliverable);
    const criterion = normalized(e.practice?.successCheck);
    if (!output || !criterion || output === criterion || deliverables.has(output) ||
        !normalized(l.exercise?.prompt).includes(output) || !normalized(l.exercise?.selfCheck).includes(criterion)) issues.push("distinct-authored-practice:" + key);
    else deliverables.add(output);
    const claimSource = [l.explanation, l.example?.body, l.misconception?.correction, l.recap].map(normalized);
    const claims = entries(e.claims);
    if (!claims.length || claims.some((claim) => {
      const quote = normalized(claim?.excerpt);
      return !quote || !claimSource.some((part) => part.includes(quote)) || !has(claim?.locator) || !publicCitation(claim?.url);
    })) issues.push("linked-claim-source:" + key);
  }
  if (!count) issues.push("no-authored-lessons");
  for (const key of evidence.keys()) issues.push("unexpected-lesson:" + key);
  return issues;
}

const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 24 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
const parse = (text) => JSON.parse(text);
export function auditSince(base) {
  if (!oid.test(base ?? "")) throw new Error("Provide a full, trusted baseline commit SHA.");
  git(["cat-file", "-e", base + "^{commit}"]);
  git(["merge-base", "--is-ancestor", base, "HEAD"]);
  const old = new Set(git(["ls-tree", "-r", "--name-only", "-z", base, "--", "content/courses"]).split("\0"));
  const names = git(["diff", "--name-only", "-z", "--no-renames", "--diff-filter=AM", base, "HEAD", "--", "content/courses"]).split("\0");
  const findings = [];
  let required = 0;
  for (const name of names) {
    const slug = coursePath.exec(name)?.[1];
    if (!slug) continue; // Drafts and sidecars are not public courses.
    const raw = git(["show", "HEAD:" + name]);
    const c = parse(raw);
    if (c?.slug !== slug) { findings.push([slug, "course-slug-mismatch"]); continue; }
    const previous = old.has(name) ? parse(git(["show", base + ":" + name])) : undefined;
    const kind = classifyEdition(previous, c);
    if (kind === "invalid-version") { findings.push([slug, kind]); continue; }
    if (kind === "existing") continue;
    required++;
    let manifest;
    try { manifest = parse(git(["show", "HEAD:content/courses/_editorial/" + slug + ".quality.json"])); }
    catch { findings.push([slug, "missing-or-invalid-manifest"]); continue; }
    for (const violation of auditEvidence(c, raw, manifest)) findings.push([slug, violation]);
  }
  return { required, findings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { required, findings } = auditSince(process.argv[2]);
    for (const [slug, violation] of findings) console.error(slug + ": " + violation);
    console.log("New or major-edition public courses checked: " + required + "; violations: " + findings.length);
    process.exitCode = findings.length ? 1 : 0;
  } catch {
    console.error("Editorial gate requires a readable repository and an exact trusted ancestor commit.");
    process.exitCode = 2;
  }
}
