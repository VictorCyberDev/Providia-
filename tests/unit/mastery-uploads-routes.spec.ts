import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { checkUpload, MAX_FILE_BYTES, mimeFromObjectName } from "../../src/lib/mastery/uploads";

const bytes = (...b: number[]) => new Uint8Array(b);
const text = (s: string) => new TextEncoder().encode(s);

test.describe("artifact uploads", () => {
  test("accepts well-formed files of allowed types and names the object server-side under the owner's folder", () => {
    const pdf = checkUpload(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31), "application/pdf");
    expect(pdf.ok).toBe(true);
    if (pdf.ok) {
      const name = pdf.objectName("user-1");
      expect(name).toMatch(/^user-1\/[0-9a-f-]{36}\.pdf$/);
      expect(mimeFromObjectName(name)).toBe("application/pdf");
    }
    expect(checkUpload(text("# notes"), "text/markdown").ok).toBe(true);
    expect(checkUpload(text('{"a":1}'), "application/json; charset=utf-8").ok).toBe(true);
    expect(checkUpload(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), "image/png").ok).toBe(true);
    expect(checkUpload(bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg").ok).toBe(true);
  });

  test("rejects executables, scripts, svg and html by type", () => {
    for (const t of ["application/x-msdownload", "text/html", "image/svg+xml", "application/javascript", "application/zip", "", "application/octet-stream"]) expect(checkUpload(text("x"), t).ok, t).toBe(false);
  });

  test("rejects content that does not match the claimed type", () => {
    expect(checkUpload(text("<script>alert(1)</script>"), "application/pdf").ok).toBe(false);
    expect(checkUpload(text("MZ\u0090"), "image/png").ok).toBe(false);
    expect(checkUpload(bytes(0x68, 0x00, 0x69), "text/plain").ok).toBe(false); // NUL byte
    expect(checkUpload(bytes(0xc3, 0x28), "text/plain").ok).toBe(false); // invalid UTF-8
    expect(checkUpload(text("{not json"), "application/json").ok).toBe(false);
  });

  test("enforces the size limit and refuses empty files", () => {
    expect(checkUpload(new Uint8Array(0), "text/plain").ok).toBe(false);
    expect(checkUpload(new Uint8Array(MAX_FILE_BYTES + 1).fill(97), "text/plain").ok).toBe(false);
    expect(checkUpload(new Uint8Array(MAX_FILE_BYTES).fill(97), "text/plain").ok).toBe(true);
  });
});

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? routes(p) : n === "route.ts" ? [p] : [];
  });
}

test.describe("mastery API surface", () => {
  const files = routes("src/app/api/mastery");

  test("every route authenticates on the server and none takes the user id from the request", () => {
    expect(files.length).toBeGreaterThanOrEqual(9);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(/learnerOnly|adminOnly|planFromRequest/.test(src), `${f} has an auth gate`).toBe(true);
      expect(/body\.userId|body\.user_id|searchParams\.get\(["']user/.test(src), `${f} must not read a user id from the request`).toBe(false);
      expect(src, `${f} must stay dynamic`).toMatch(/dynamic = "force-dynamic"/);
    }
  });

  test("reviewer routes use the repo's admin gate and nothing else writes reviewer verdicts", () => {
    for (const f of files.filter((x) => /mastery\/review\//.test(x))) expect(readFileSync(f, "utf8")).toContain("adminOnly");
    for (const f of files.filter((x) => !/mastery\/review\//.test(x))) expect(readFileSync(f, "utf8"), f).not.toContain("reviewSubmission");
  });

  test("evidence is written only through the ledger recorder, never with a raw insert", () => {
    const all = [...files, ...routes("src/lib/mastery"), ...routes("src/components/proof")].filter((f) => !f.endsWith("testing.ts") && !f.endsWith("memory-store.ts"));
    for (const f of all) {
      const src = readFileSync(f, "utf8");
      expect(src.includes("learner_evidence"), `${f} must not touch the ledger table directly`).toBe(false);
    }
    expect(readFileSync("src/lib/mastery/runtime.ts", "utf8")).toContain("record: recordEvidence");
  });

  test("learner-facing code never imports answer-key content loaders on the client", () => {
    for (const f of routes("src/components/proof")) {
      const src = readFileSync(f, "utf8");
      expect(/from "@\/lib\/mastery\/content"/.test(src.replace(/import type [^;]*;/g, "")), `${f} imports the server loader`).toBe(false);
    }
  });
});
