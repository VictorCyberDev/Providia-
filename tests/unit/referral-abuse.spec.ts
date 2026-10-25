import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { attributionStatusAtSignup, DEFAULT_LIMITS, networkDecision, reviewTransition } from "../../src/domain/partners/abuse";
import { networkHash, networkOf } from "../../src/lib/trial";
import { requestNetworkHash } from "../../src/lib/referral/network";

const sql = readFileSync("supabase/migrations/0075_referral_attribution.sql", "utf8");
const H = (n: string) => networkHash(n, "test-key-only");

test.describe("referral anti-abuse rules", () => {
  test("self-referral is never attributed", () => {
    expect(attributionStatusAtSignup({ referrerId: "u1", referredId: "u1", referrerSignupsLast24h: 0 }).attribute).toBe(false);
    expect(attributionStatusAtSignup({ referrerId: "u1", referredId: "u2", referrerSignupsLast24h: 0 })).toEqual({ attribute: true, status: "pending" });
  });

  test("velocity: the 31st sign-up in 24 hours is held, the 30th is not", () => {
    expect(attributionStatusAtSignup({ referrerId: "a", referredId: "b", referrerSignupsLast24h: 29 }).status).toBe("pending");
    expect(attributionStatusAtSignup({ referrerId: "a", referredId: "b", referrerSignupsLast24h: 30 })).toEqual({ attribute: true, status: "held", reason: "velocity" });
    expect(attributionStatusAtSignup({ referrerId: "a", referredId: "b", referrerSignupsLast24h: 5 }, { velocity24h: 5, maxPerNetwork: 2 }).status).toBe("held");
  });

  test("network cap is per referrer: the third account of one referrer on one network is held", () => {
    const base = { networkHash: H("1.2.3.4"), referrerTrialHash: null, hoursSinceSignup: 1 };
    expect(networkDecision({ ...base, sameReferrerSameNetwork: 0 })).toEqual({ recorded: true });
    expect(networkDecision({ ...base, sameReferrerSameNetwork: 1 })).toEqual({ recorded: true });
    expect(networkDecision({ ...base, sameReferrerSameNetwork: 2 })).toEqual({ recorded: true, hold: "network_cap" });
  });

  test("an account on the referrer's own trial network is held (same keyed construction as the trial flow)", () => {
    const mine = H(networkOf("102.90.82.230")!);
    expect(networkDecision({ networkHash: mine, referrerTrialHash: mine, sameReferrerSameNetwork: 0, hoursSinceSignup: 2 })).toEqual({ recorded: true, hold: "same_network_as_referrer" });
    expect(networkDecision({ networkHash: H("9.9.9.9"), referrerTrialHash: mine, sameReferrerSameNetwork: 0, hoursSinceSignup: 2 })).toEqual({ recorded: true });
    // an IPv6 /64 and the same /64 from another address are the same network, so the same code
    expect(H(networkOf("2c0f:2a80:16:aa01::1")!)).toBe(H(networkOf("2c0f:2a80:16:aa01:dead:beef:0:9")!));
  });

  test("unknown stays unknown: no network code, a too-short code, or a late observation hold nobody", () => {
    expect(networkDecision({ networkHash: null, referrerTrialHash: "x".repeat(64), sameReferrerSameNetwork: 9, hoursSinceSignup: 1 })).toEqual({ recorded: false, reason: "no_network" });
    expect(networkDecision({ networkHash: "short", referrerTrialHash: null, sameReferrerSameNetwork: 9, hoursSinceSignup: 1 }).recorded).toBe(false);
    expect(networkDecision({ networkHash: H("1.1.1.1"), referrerTrialHash: null, sameReferrerSameNetwork: 9, hoursSinceSignup: 25 })).toEqual({ recorded: false, reason: "too_late" });
  });

  test("only a person moves an account out of held; release returns to pending, reject is final", () => {
    expect(reviewTransition("held", "release")).toBe("pending");
    expect(reviewTransition("pending", "release")).toBeNull();
    expect(reviewTransition("activated", "release")).toBeNull();
    expect(reviewTransition("rejected", "release")).toBeNull();
    expect(reviewTransition("held", "reject")).toBe("rejected");
    expect(reviewTransition("pending", "reject")).toBe("rejected");
    expect(reviewTransition("activated", "reject")).toBeNull();
    expect(reviewTransition("rejected", "reject")).toBeNull();
  });

  test("the defaults here equal the settings and rules in migration 0075", () => {
    expect(sql).toContain(`'referral_velocity_24h', '${DEFAULT_LIMITS.velocity24h}'`);
    expect(sql).toContain(`'referral_max_per_network', '${DEFAULT_LIMITS.maxPerNetwork}'`);
    expect(sql).toMatch(/private\.trial_claims tc where tc\.user_id = a\.referrer_id and tc\.ip_hash = p_hash/);
    expect(sql).toMatch(/check \(referred_id <> referrer_id\)/);
    expect(sql).toMatch(/if v_ref is null or v_ref = p_referred then return/);
    expect(sql).toMatch(/a\.signed_up_at < now\(\) - interval '24 hours'/);
  });

  test("the network code never contains or reveals an address, and needs the server key", () => {
    const h = new Headers({ "x-real-ip": "102.90.82.230" });
    const code = requestNetworkHash(h, "server-key-for-tests")!;
    expect(code).toMatch(/^[a-f0-9]{64}$/);
    expect(code).not.toContain("102");
    expect(requestNetworkHash(h, "")).toBeNull();
    expect(requestNetworkHash(new Headers(), "server-key-for-tests")).toBeNull();
    expect(requestNetworkHash(new Headers({ "x-real-ip": "not-an-ip" }), "server-key-for-tests")).toBeNull();
    // same construction as the trial flow: equal for the same network, different for another or another key
    expect(requestNetworkHash(h, "server-key-for-tests")).toBe(networkHash("102.90.82.230", "server-key-for-tests"));
    expect(requestNetworkHash(h, "another-key")).not.toBe(code);
  });

  test("no fingerprinting: the referral tables hold no address, agent, device or identity columns", () => {
    const code = [...sql.replace(/--[^\n]*/g, "").matchAll(/create table public\.\w+ \([\s\S]*?\n\);/g)].map((m) => m[0]).join("\n");
    expect(code).toContain("create table public.referral_attributions");
    for (const col of ["user_agent", "ip_address", "fingerprint", "device_id", "canvas", "email text", "full_name"]) expect(code, col).not.toContain(col);
    expect(code).toMatch(/network_hash text check \(network_hash is null or length\(network_hash\) >= 32\)/);
  });
});
