import { expect, test } from "@playwright/test";

/**
 * Discovery QA against a running server (PW_BASE_URL; a production build for exact results). Samples the URLs the sitemap
 * advertises and checks what a crawler would: indexability, self-canonicals, metadata, structured data validity,
 * internal links, and duplicate/thin-page risk. Not part of the unit project; run with the e2e projects.
 */
const SAMPLE = 30;
const text = async (res: { text(): Promise<string> }) => res.text();
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

test.describe("discovery QA", () => {
  test("robots.txt separates search, AI-agent and training permissions and advertises the sitemap", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const body = await text(res);
    expect(body).toMatch(/User-Agent: \*/i);
    expect(body).toMatch(/Allow: \/api\/public\//i);
    expect(body).toMatch(/Sitemap: .*\/sitemap\.xml/i);
    for (const agent of ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "PerplexityBot"]) expect(body).toContain(agent);
    // Search engines must not be caught by a training block.
    expect(body).not.toMatch(/User-Agent: Googlebot\s+Disallow: \//i);
  });

  test("sitemap URLs are unique, answer 200 without redirect, are indexable, self-canonical and carry unique metadata", async ({ request, baseURL }) => {
    const sitemap = await text(await request.get("/sitemap.xml"));
    const urls = locs(sitemap);
    expect(urls.length).toBeGreaterThan(0);
    expect(new Set(urls).size).toBe(urls.length);

    const step = Math.max(1, Math.floor(urls.length / SAMPLE));
    const sample = urls.filter((_, i) => i % step === 0).slice(0, SAMPLE);
    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();
    for (const url of sample) {
      const path = new URL(url).pathname;
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), url).toBe(200);
      const html = await text(res);
      expect(res.headers()["x-robots-tag"] ?? "", url).not.toMatch(/noindex/i);
      expect(html, url).not.toMatch(/<meta[^>]+name="robots"[^>]+noindex/i);
      const canonical = /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i.exec(html)?.[1];
      expect(canonical, `${url} has a canonical`).toBeTruthy();
      expect(new URL(canonical!, baseURL).pathname, url).toBe(path);
      const title = /<title>([^<]+)<\/title>/i.exec(html)?.[1]?.trim();
      const description = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(html)?.[1]?.trim();
      expect(title, `${url} title`).toBeTruthy();
      expect(description?.length ?? 0, `${url} description`).toBeGreaterThan(40);
      expect(titles.get(title!), `duplicate title with ${titles.get(title!)}`).toBeUndefined();
      expect(descriptions.get(description!), `duplicate description with ${descriptions.get(description!)}`).toBeUndefined();
      titles.set(title!, url);
      descriptions.set(description!, url);
      expect((html.match(/<h1[\s>]/g) ?? []).length, `${url} has exactly one h1`).toBe(1);
      // thin-page risk: a page with almost no text is not worth indexing
      const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(visible.length, `${url} has substantive text`).toBeGreaterThan(400);
      expect((html.match(/<a\s[^>]*href="\//g) ?? []).length, `${url} links internally`).toBeGreaterThan(2);

      for (const block of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
        const ld = JSON.parse(block[1]) as Record<string, unknown>;
        expect(JSON.stringify(ld), url).not.toMatch(/"(aggregateRating|review|offers|hasCredential|educationalCredentialAwarded)"/);
        expect(ld["@context"], url).toBe("https://schema.org");
      }
    }
  });

  test("entity sitemap index is well-formed and its chunks list only 200 URLs", async ({ request }) => {
    const index = await request.get("/sitemaps/entities/index.xml");
    expect(index.status()).toBe(200);
    const chunks = locs(await text(index));
    for (const chunk of chunks.slice(0, 5)) {
      const res = await request.get(new URL(chunk).pathname);
      expect(res.status(), chunk).toBe(200);
      const urls = locs(await text(res));
      expect(urls.length).toBeLessThanOrEqual(10_000);
      for (const url of urls.slice(0, 3)) expect((await request.get(new URL(url).pathname, { maxRedirects: 0 })).status(), url).toBe(200);
    }
  });

  test("public API and feeds answer with canonical URLs that resolve", async ({ request }) => {
    const list = await request.get("/api/public/v1/programmes?page_size=3");
    expect(list.status()).toBe(200);
    const body = (await list.json()) as { data: Array<{ url: string }> };
    for (const d of body.data) expect((await request.get(new URL(d.url).pathname, { maxRedirects: 0 })).status(), d.url).toBe(200);
    expect((await request.get("/api/public/v1/openapi.json")).status()).toBe(200);
    expect((await request.get("/feeds/closing-soon.json")).status()).toBe(200);
  });
});
