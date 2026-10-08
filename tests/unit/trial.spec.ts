import { expect, test } from "@playwright/test";
import { clientIp, networkHash, networkOf } from "../../src/lib/trial";

const H = (o: Record<string, string>) => new Headers(o);
const KEY = "test-key-only"; // made up for tests

test.describe("free-trial network check", () => {
  test("reads the address Vercel reports: x-real-ip first, else the first x-forwarded-for entry", () => {
    expect(clientIp(H({ "x-real-ip": "102.90.82.230", "x-forwarded-for": "1.2.3.4" }))).toBe("102.90.82.230");
    expect(clientIp(H({ "x-forwarded-for": "102.90.82.230, 10.0.0.1" }))).toBe("102.90.82.230");
    expect(clientIp(H({}))).toBeNull();
    expect(clientIp(H({ "x-real-ip": "not-an-ip" }))).toBeNull();
  });

  test("IPv4 is the network; IPv6 is cut to its /64 so a phone can't rotate addresses within it", () => {
    expect(networkOf("102.90.82.230")).toBe("102.90.82.230");
    expect(networkOf("2c0f:2a80:16:aa01::1")).toBe(networkOf("2c0f:2a80:0016:aa01:dead:beef:0:9"));
    expect(networkOf("2c0f:2a80:16:aa01::1")).not.toBe(networkOf("2c0f:2a80:16:aa02::1"));
    expect(networkOf("::ffff:102.90.82.230")).toBe("102.90.82.230");
    expect(networkOf("garbage")).toBeNull();
  });

  test("the stored code is keyed and one-way: same network → same code, no address inside, other key → other code", () => {
    const a = networkHash("102.90.82.230", KEY);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(networkHash("102.90.82.230", KEY));
    expect(a).not.toBe(networkHash("102.90.82.231", KEY));
    expect(a).not.toBe(networkHash("102.90.82.230", "another-key"));
    expect(a).not.toContain("102");
  });
});
