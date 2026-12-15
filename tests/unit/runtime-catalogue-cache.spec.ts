import { expect, test } from "@playwright/test";
import { getRuntimeOpportunities } from "../../src/data/runtime";

test("runtime catalogue uses a bounded request and a recent last-known-good snapshot on refresh failure", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let calls = 0;
  const requestedUrls: URL[] = [];
  let requestInit: (RequestInit & { next?: { revalidate?: number } }) | undefined;

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://catalogue-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";

  const record = {
    slug: "runtime-cache-test-scholarship-2099",
    title: "Runtime Cache Test Scholarship 2099",
    provider: "Example Foundation",
    summary: "A test-only catalogue record.",
    officialUrl: "https://example.org/scholarship",
    sources: ["https://example.org/scholarship", "https://example.org/eligibility"],
    deadline: "2099-12-31",
    lastVerified: "2099-01-01",
    addedAt: "2099-01-01",
    eligibleCountries: "any",
    levels: ["undergraduate"],
    fields: ["science"],
    funding: "full",
    amountText: "Full tuition",
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1;
    requestedUrls.push(new URL(input instanceof Request ? input.url : String(input)));
    requestInit = init as (RequestInit & { next?: { revalidate?: number } }) | undefined;
    if (calls === 1) {
      return new Response(JSON.stringify([{ record }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    throw new Error("simulated catalogue timeout");
  }) as typeof fetch;

  try {
    const fresh = await getRuntimeOpportunities();
    expect(fresh.some((item) => item.slug === record.slug)).toBeTruthy();
    expect(requestedUrls[0]?.pathname).toBe("/rest/v1/collected_opportunities");
    expect(requestedUrls[0]?.searchParams.get("limit")).toBe("500");
    expect(requestedUrls[0]?.searchParams.get("order")).toBe("deadline.asc.nullslast");
    expect(requestInit?.next?.revalidate).toBe(180);
    expect(requestInit?.signal).toBeTruthy();

    const stale = await getRuntimeOpportunities();
    expect(stale.some((item) => item.slug === record.slug)).toBeTruthy();
    expect(calls).toBe(2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey;
  }
});
