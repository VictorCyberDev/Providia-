import { expect, test } from "@playwright/test";
import { cronSecretOk, MIN_TOKEN_LENGTH, operatorTokenOk } from "../../src/lib/growth/auth";
import { handleGrowthRequest } from "../../src/lib/growth/handler";

const TOKEN = "t".repeat(24) + "0123456789abcdefABCDEF-_xyz";
const never = async () => {
  throw new Error("rpc must not be called without a valid token");
};
const req = (auth?: string, path = "/api/growth/read_state", init: RequestInit = {}) =>
  new Request(`http://x.test${path}`, { method: "GET", ...init, headers: { ...(auth ? { authorization: auth } : {}), ...(init.headers as Record<string, string>) } });

test.describe("growth: operator token", () => {
  test("accepts only the exact bearer token", () => {
    expect(operatorTokenOk(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(operatorTokenOk(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
    expect(operatorTokenOk(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN)).toBe(false);
    expect(operatorTokenOk(TOKEN, TOKEN)).toBe(false); // no Bearer prefix
    expect(operatorTokenOk(`bearer ${TOKEN}`, TOKEN)).toBe(false);
    expect(operatorTokenOk(`Bearer  ${TOKEN}`, TOKEN)).toBe(false);
    expect(operatorTokenOk("", TOKEN)).toBe(false);
    expect(operatorTokenOk(null, TOKEN)).toBe(false);
    expect(operatorTokenOk(undefined, TOKEN)).toBe(false);
  });

  test("unset or short token never authenticates, even when the header equals it", () => {
    expect(operatorTokenOk("Bearer ", undefined)).toBe(false);
    expect(operatorTokenOk("Bearer undefined", undefined)).toBe(false);
    expect(operatorTokenOk("Bearer ", "")).toBe(false);
    const weak = "x".repeat(MIN_TOKEN_LENGTH - 1);
    expect(operatorTokenOk(`Bearer ${weak}`, weak)).toBe(false);
    const ok = "x".repeat(MIN_TOKEN_LENGTH);
    expect(operatorTokenOk(`Bearer ${ok}`, ok)).toBe(true);
  });

  test("comparison is constant-time: it uses timingSafeEqual over fixed-length digests (source check)", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/lib/growth/auth.ts", "utf8");
    expect(src).toContain("timingSafeEqual");
    expect(src).toContain("createHash(\"sha256\")");
    // no early-exit string comparison of the secret
    expect(src).not.toMatch(/===\s*expected|expected\s*===|given\s*===|===\s*given/);
  });

  test("wrong-length and same-length wrong tokens are rejected without throwing", () => {
    for (const bad of ["a", "a".repeat(5000), TOKEN.replace(/.$/, "!"), "\u0000", "é".repeat(40)]) expect(operatorTokenOk(`Bearer ${bad}`, TOKEN)).toBe(false);
  });

  test("the API answers 404 (not 401/403) for missing, wrong and unconfigured tokens, and touches no database", async () => {
    for (const [auth, token] of [[undefined, TOKEN], ["Bearer nope", TOKEN], [`Bearer ${TOKEN}`, undefined], [`Bearer ${TOKEN}`, "short"]] as const) {
      const res = await handleGrowthRequest(req(auth), "read_state", { rpc: never, token });
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("Not found");
    }
  });

  test("an unknown verb is 404 for an authenticated caller, indistinguishable from a bad token", async () => {
    const res = await handleGrowthRequest(req(`Bearer ${TOKEN}`, "/api/growth/drop_everything"), "drop_everything", { rpc: never, token: TOKEN });
    expect(res.status).toBe(404);
    const proto = await handleGrowthRequest(req(`Bearer ${TOKEN}`, "/api/growth/__proto__"), "__proto__", { rpc: never, token: TOKEN });
    expect(proto.status).toBe(404);
  });

  test("cron secret check", () => {
    expect(cronSecretOk("Bearer s3cret", "s3cret")).toBe(true);
    expect(cronSecretOk("Bearer s3cret2", "s3cret")).toBe(false);
    expect(cronSecretOk("Bearer s3cret", undefined)).toBe(false);
    expect(cronSecretOk(null, "s3cret")).toBe(false);
  });
});
