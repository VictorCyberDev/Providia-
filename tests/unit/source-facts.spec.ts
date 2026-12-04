import { expect, test } from "@playwright/test";
import { extractFacts, factSetFingerprint, firstDate } from "../../src/domain/sources/facts";
import { htmlToText } from "../../src/lib/collector/web";

const facts = (text: string, html?: string) => extractFacts({ text, html, baseUrl: "https://example.org/call" });
const val = (text: string, key: "deadline" | "opens_on" | "status" | "application_url", html?: string) => facts(text, html).facts[key]?.value ?? null;

test.describe("dates", () => {
  test("firstDate reads ISO, written and unambiguous numeric dates; refuses the rest", () => {
    expect(firstDate("on 2026-10-15.")?.iso).toBe("2026-10-15");
    expect(firstDate("15 October 2026")?.iso).toBe("2026-10-15");
    expect(firstDate("15th of Oct. 2026")?.iso).toBe("2026-10-15");
    expect(firstDate("October 15, 2026")?.iso).toBe("2026-10-15");
    expect(firstDate("Sept 5 2026")?.iso).toBe("2026-09-05");
    expect(firstDate("25/10/2026")?.iso).toBe("2026-10-25");
    expect(firstDate("10/25/2026")?.iso).toBe("2026-10-25");
    expect(firstDate("05/05/2026")?.iso).toBe("2026-05-05");
    expect(firstDate("03/04/2026"), "dd/mm vs mm/dd is unknown, never a guess").toBeNull();
    expect(firstDate("31 February 2026")).toBeNull();
    expect(firstDate("15 October")).toBeNull();
    expect(firstDate("October 2026")).toBeNull();
    expect(firstDate("1999-01-01")).toBeNull();
    expect(firstDate("no date here")).toBeNull();
  });
});

test.describe("deadline, opens_on, status", () => {
  test("deadline: keyword + complete date", () => {
    expect(val("Application deadline: 15 October 2026", "deadline")).toBe("2026-10-15");
    expect(val("Applications close on October 15, 2026 at noon.", "deadline")).toBe("2026-10-15");
    expect(val("Apply by 2026-11-30", "deadline")).toBe("2026-11-30");
    expect(val("The closing date is 1st December 2026", "deadline")).toBe("2026-12-01");
    expect(val("Deadline\n15 October 2026", "deadline"), "a date on the next line is not tied to the keyword").toBeNull();
  });
  test("deadline: absent, partial or ambiguous stays unknown", () => {
    expect(val("Applications are open all year.", "deadline")).toBeNull();
    expect(val("Deadline: 15 October", "deadline")).toBeNull();
    expect(val("Deadline: 03/04/2026", "deadline")).toBeNull();
    const two = facts("Round 1 deadline: 1 March 2026. Round 2 deadline: 1 September 2026.");
    expect(two.facts.deadline).toBeUndefined();
    expect(two.ambiguous).toContain("deadline");
    expect(facts("Deadline: 1 March 2026. Final deadline 1 March 2026").facts.deadline?.value, "the same date twice is one fact").toBe("2026-03-01");
  });
  test("a date that merely appears on the page is not a deadline", () => {
    expect(val("Published 15 October 2026. Contact us for details.", "deadline")).toBeNull();
    expect(val("The programme starts on 1 September 2027.", "deadline")).toBeNull();
  });
  test("opens_on", () => {
    expect(val("Applications open on 1 March 2026 and close on 30 April 2026.", "opens_on")).toBe("2026-03-01");
    expect(val("Applications open on 1 March 2026 and close on 30 April 2026.", "deadline")).toBe("2026-04-30");
    expect(val("Opening date: 2026-03-01", "opens_on")).toBe("2026-03-01");
    expect(val("Applications open soon", "opens_on")).toBeNull();
  });
  test("status: only a standalone current suspension is recognized, with evidence and conflict handling", () => {
    const suspension = "Applications are suspended until further notice.";
    const f = facts(`Bursary 2027\n${suspension}\nApplication deadline: 29 January 2027`);
    expect(f.facts.status?.value).toBe("closed");
    expect(f.facts.status?.evidence.snippet).toContain(suspension);
    expect(f.facts.deadline?.value).toBe("2027-01-29");
    expect(val("Applications are temporarily suspended until further notice.", "status")).toBe("closed");
    expect(val("Applications have been suspended until further notice.", "status")).toBe("closed");
    for (const line of [
      "If applications are suspended until further notice, contact us.",
      "Applications are not suspended until further notice.",
      "Applications were suspended until further notice.",
      "Applications are suspended until further notice for one department.",
      "Do not assume applications are suspended until further notice.",
    ]) expect(val(line, "status"), line).toBeNull();
    const conflict = facts(`${suspension}\nApplications are now open.`);
    expect(conflict.facts.status).toBeUndefined();
    expect(conflict.ambiguous).toContain("status");
  });
  test("status: closed and open phrases, with negation and conflict handling", () => {
    for (const t of ["Applications are now closed.", "This scholarship is closed.", "We are no longer accepting applications.", "The application deadline has passed.", "Applications for this round have closed.", "Call closed"]) expect(val(t, "status"), t).toBe("closed");
    for (const t of ["Applications are now open!", "We are now accepting applications.", "Applications are open."]) expect(val(t, "status"), t).toBe("open");
    for (const t of ["Applications will be closed once the quota is filled.", "Applications close on 15 October 2026.", "Applications open on 1 March 2026.", "Applications open in January", "Not closed yet"]) expect(val(t, "status"), t).toBeNull();
    const both = facts("Applications are open for the 2027 intake. Applications are now closed for 2026.");
    expect(both.facts.status).toBeUndefined();
    expect(both.ambiguous).toContain("status");
  });
});

test.describe("application url", () => {
  const page = (inner: string) => `<html><body><nav><a href="https://other.org/apply">Apply</a></nav><main>${inner}</main><footer><a href="https://footer.org/apply">Apply</a></footer></body></html>`;
  test("one apply link in the main content is the application URL; nav and footer are ignored", () => {
    const html = page('<p>Ready? <a href="https://apply.example.org/form?utm_source=x">Apply now</a></p>');
    expect(val("text", "application_url", html)).toBe("https://apply.example.org/form");
    expect(val("text", "application_url", page('<a href="/apply">Start here</a>'))).toBe("https://example.org/apply");
  });
  test("the same link twice is one fact; two different links are ambiguous; none is unknown", () => {
    expect(val("t", "application_url", page('<a href="https://a.org/x">Apply</a><a href="https://a.org/x/">Apply here</a>'))).toBe("https://a.org/x");
    const two = facts("t", page('<a href="https://a.org/x">Apply</a><a href="https://b.org/y">Apply online</a>'));
    expect(two.facts.application_url).toBeUndefined();
    expect(two.ambiguous).toContain("application_url");
    expect(val("t", "application_url", page("<p>no link</p>"))).toBeNull();
    expect(val("t", "application_url")).toBeNull();
  });
  test("non-https, credentialed, mailto and javascript links are never an application URL", () => {
    for (const href of ["http://a.org/apply", "https://u:p@a.org/apply", "mailto:x@a.org", "javascript:apply()", "ftp://a.org/apply"]) expect(val("t", "application_url", page(`<a href="${href}">Apply</a>`)), href).toBeNull();
  });
});

test.describe("fingerprints", () => {
  test("a fact's fingerprint depends only on key and value", () => {
    const a = facts("Deadline: 15 October 2026");
    const b = facts("Updated page. The deadline is 15 October 2026 for everyone.");
    expect(a.facts.deadline?.fingerprint).toBe(b.facts.deadline?.fingerprint);
    expect(a.facts.deadline?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(facts("Deadline: 16 October 2026").facts.deadline?.fingerprint).not.toBe(a.facts.deadline?.fingerprint);
  });
  test("the fact-set fingerprint ignores page noise and moves when a fact, or its ambiguity, moves", () => {
    const base = factSetFingerprint(facts("Deadline: 15 October 2026. Applications are open."));
    expect(factSetFingerprint(facts("Totally different surrounding copy.\nDeadline: 15 October 2026\nApplications are open."))).toBe(base);
    expect(factSetFingerprint(facts("Deadline: 16 October 2026. Applications are open."))).not.toBe(base);
    expect(factSetFingerprint(facts("Deadline: 15 October 2026."))).not.toBe(base);
    expect(factSetFingerprint(facts("Deadline: 15 October 2026 and deadline: 20 October 2026. Applications are open."))).not.toBe(base);
  });
  test("works on real page text produced by the collector's own text extractor", () => {
    const html = `<html><head><title>x</title><script>var deadline='1 Jan 2030'</script></head><body><nav>Deadline: 1 January 2031</nav><main><h1>Call</h1><p>Application deadline: <b>15 October 2026</b>.</p><p>Applications are now open.</p><a href="https://apply.example.org/start">Apply now</a></main></body></html>`;
    const f = extractFacts({ text: htmlToText(html, 20_000), html, baseUrl: "https://example.org/call" });
    expect(f.facts.deadline?.value).toBe("2026-10-15");
    expect(f.facts.status?.value).toBe("open");
    expect(f.facts.application_url?.value).toBe("https://apply.example.org/start");
  });
});
