import { expect, test } from "@playwright/test";
import { isBlockedIp, parseIPv4, parseIPv6 } from "../../src/lib/sources/ip-policy";
import http from "node:http";
import { nodeTransport, safeFetch, validatePublicUrl, type Resolver, type Transport, type TransportResponse } from "../../src/lib/sources/safe-fetch";

const PUBLIC = "93.184.216.34";

async function* chunks(parts: Array<string | Uint8Array>): AsyncGenerator<Uint8Array> {
  for (const p of parts) yield typeof p === "string" ? new TextEncoder().encode(p) : p;
}
const html = (text: string, extra: Record<string, string> = {}): TransportResponse => ({ status: 200, headers: { "content-type": "text/html; charset=utf-8", ...extra }, body: chunks([text]), destroy: () => undefined });
const redirect = (to: string, status = 302): TransportResponse => ({ status, headers: { location: to }, body: chunks([]), destroy: () => undefined });

type Call = { url: string; address: string; headers: Record<string, string>; aborted: () => boolean };
function rig(routes: Record<string, TransportResponse | (() => TransportResponse | Promise<TransportResponse>)>, dns: Record<string, string[]> = {}) {
  const calls: Call[] = [];
  const lookups: string[] = [];
  const resolver: Resolver = async (host) => {
    lookups.push(host);
    const addrs = dns[host] ?? [PUBLIC];
    return addrs.map((address) => ({ address, family: address.includes(":") ? (6 as const) : (4 as const) }));
  };
  const transport: Transport = async (req) => {
    calls.push({ url: req.url.toString(), address: req.address, headers: req.headers, aborted: () => req.signal.aborted });
    const r = routes[req.url.toString()];
    if (!r) throw new Error(`no route for ${req.url}`);
    return typeof r === "function" ? r() : r;
  };
  return { resolver, transport, calls, lookups };
}
const noSleep = async () => undefined;

test.describe("IP policy: which addresses may be connected to", () => {
  const blocked = [
    "0.0.0.0", "10.0.0.1", "10.255.255.255", "100.64.0.1", "127.0.0.1", "127.255.255.254", "169.254.169.254", "169.254.0.1", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.5",
    "192.168.1.1", "198.18.0.1", "198.51.100.7", "203.0.113.9", "224.0.0.1", "239.255.255.255", "240.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.1.2.3", "::ffff:169.254.169.254", "64:ff9b::7f00:1", "64:ff9b::a9fe:a9fe", "64:ff9b:1::1", "2002:7f00:1::", "2002:a9fe:a9fe::1",
    "2001::1", "2001:db8::1", "fc00::1", "fd12:3456::1", "fe80::1", "fec0::1", "ff02::1", "::10.0.0.1", "0:0:0:0:0:ffff:192.168.0.1", "not an ip", "", "1.2.3", "300.1.1.1", "010.0.0.1", "fe80::1%eth0",
  ];
  const allowed = ["93.184.216.34", "8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "100.63.255.255", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001:81b::200e", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1"];
  for (const ip of blocked) test(`blocks ${JSON.stringify(ip)}`, () => expect(isBlockedIp(ip)).toBe(true));
  for (const ip of allowed) test(`allows ${ip}`, () => expect(isBlockedIp(ip)).toBe(false));
  test("parsers reject malformed input instead of guessing", () => {
    expect(parseIPv4("1.2.3.4")).not.toBeNull();
    for (const bad of ["1.2.3", "1.2.3.4.5", "256.1.1.1", "01.2.3.4", "a.b.c.d", "1.2.3.-4"]) expect(parseIPv4(bad), bad).toBeNull();
    expect(parseIPv6("::1")).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIPv6("::ffff:1.2.3.4")).toEqual([0, 0, 0, 0, 0, 0xffff, 0x0102, 0x0304]);
    for (const bad of [":::", "1::2::3", "12345::", "g::1", "1:2:3:4:5:6:7:8:9", "::1%lo", "1.2.3.4"]) expect(parseIPv6(bad), bad).toBeNull();
  });
});

test.describe("URL validation (before any DNS)", () => {
  const ok = (u: string) => expect(validatePublicUrl(u).ok, u).toBe(true);
  const bad = (u: string, reason: string, opts?: { allowHttp?: boolean }) => {
    const r = validatePublicUrl(u, opts);
    expect(r.ok, u).toBe(false);
    if (!r.ok) expect(r.reason, u).toBe(reason);
  };
  test("accepts ordinary public https URLs", () => {
    ok("https://www.chevening.org/apply");
    ok("https://apply.example.org/call?id=7");
    ok("https://EXAMPLE.org./x");
  });
  test("protocol allowlist: https only unless a caller opts in to http", () => {
    for (const u of ["http://example.org/", "ftp://example.org/", "file:///etc/passwd", "gopher://example.org/", "javascript:alert(1)", "data:text/html,x", "ws://example.org"]) bad(u, "blocked_protocol");
    ok("https://example.org/");
    expect(validatePublicUrl("http://example.org/", { allowHttp: true }).ok).toBe(true);
    bad("http://example.org:8080/", "blocked_port", { allowHttp: true });
    bad("ftp://example.org/", "blocked_protocol", { allowHttp: true });
  });
  test("credentials and non-default ports are refused", () => {
    bad("https://user:pw@example.org/", "blocked_credentials");
    bad("https://user@example.org/", "blocked_credentials");
    bad("https://example.org:8443/", "blocked_port");
    bad("https://example.org:80/", "blocked_port");
    ok("https://example.org:443/");
  });
  test("IP literals in every notation are refused", () => {
    for (const u of [
      "https://127.0.0.1/", "https://169.254.169.254/latest/meta-data", "https://10.0.0.1/", "https://2130706433/", "https://0x7f000001/", "https://0x7f.0.0.1/", "https://0177.0.0.1/", "https://017700000001/", "https://127.1/",
      "https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://[::ffff:7f00:1]/", "https://[fe80::1]/", "https://[2001:db8::1]/", "https://8.8.8.8/", "https://[64:ff9b::7f00:1]/",
    ])
      bad(u, "blocked_host");
  });
  test("internal and reserved names are refused", () => {
    for (const u of ["https://localhost/", "https://localhost./", "https://foo.localhost/", "https://printer.local/", "https://metadata.google.internal/", "https://intranet/", "https://corp/", "https://a.corp/", "https://router.lan/", "https://x.home/", "https://x.test/", "https://x.invalid/", "https://x.localdomain/", "https://abc.onion/"]) bad(u, "blocked_host");
  });
  test("unparseable input", () => {
    for (const u of ["", "not a url", "//example.org", "https://"]) bad(u, "invalid_url");
  });
});

test.describe("safeFetch: DNS validation and rebinding", () => {
  test("fetches a public page, connecting to the validated address with a hardened request", async () => {
    const r = rig({ "https://example.org/apply": html("<html>hello</html>") });
    const res = await safeFetch("https://example.org/apply", { resolver: r.resolver, transport: r.transport });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.body).toBe("<html>hello</html>");
    expect(res.address).toBe(PUBLIC);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.address).toBe(PUBLIC);
    expect(r.calls[0]!.headers["Accept-Encoding"]).toBe("identity");
  });

  test("every resolved address must be public: one private answer rejects the host", async () => {
    for (const answers of [["10.0.0.5"], ["127.0.0.1"], ["169.254.169.254"], [PUBLIC, "10.0.0.5"], ["10.0.0.5", PUBLIC], [PUBLIC, "::1"], ["::ffff:127.0.0.1"], ["64:ff9b::7f00:1"], ["2002:7f00:1::"], ["fc00::1"], ["fe80::1"], ["0.0.0.0"], ["192.168.0.10"], ["100.64.0.1"]]) {
      const r = rig({ "https://example.org/": html("x") }, { "example.org": answers });
      const res = await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport });
      expect(res.ok, answers.join(",")).toBe(false);
      if (!res.ok) expect(res.reason).toBe("blocked_address");
      expect(r.calls, "no connection may be attempted").toHaveLength(0);
    }
  });

  test("an IPv6 public answer is allowed and used as the pinned address", async () => {
    const r = rig({ "https://example.org/": html("v6") }, { "example.org": ["2606:4700:4700::1111"] });
    const res = await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport });
    expect(res.ok).toBe(true);
    expect(r.calls[0]!.address).toBe("2606:4700:4700::1111");
  });

  test("DNS failure, empty answer and a hung resolver are failures, never a fallback", async () => {
    const throwing: Resolver = async () => {
      throw new Error("ENOTFOUND");
    };
    const empty: Resolver = async () => [];
    const hung: Resolver = () => new Promise(() => undefined);
    const t: Transport = async () => {
      throw new Error("must not connect");
    };
    expect((await safeFetch("https://example.org/", { resolver: throwing, transport: t })).ok).toBe(false);
    const a = await safeFetch("https://example.org/", { resolver: throwing, transport: t });
    if (!a.ok) expect(a.reason).toBe("dns_failure");
    const b = await safeFetch("https://example.org/", { resolver: empty, transport: t });
    if (!b.ok) expect(b.reason).toBe("dns_failure");
    const c = await safeFetch("https://example.org/", { resolver: hung, transport: t, timeoutMs: 40 });
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toBe("timeout");
  });

  test("DNS rebinding: the connection uses the address that was validated, and no second lookup can change it", async () => {
    let n = 0;
    const calls: string[] = [];
    const resolver: Resolver = async () => {
      n++;
      return [{ address: n === 1 ? PUBLIC : "127.0.0.1", family: 4 }];
    };
    const transport: Transport = async (req) => {
      calls.push(req.address);
      return html("ok");
    };
    const res = await safeFetch("https://rebind.example.org/", { resolver, transport });
    expect(res.ok).toBe(true);
    expect(n).toBe(1);
    expect(calls).toEqual([PUBLIC]);
  });

  test("retries do not re-resolve either: the retry connects to the same validated address", async () => {
    let n = 0;
    const lookups: string[] = [];
    const addrs: string[] = [];
    const resolver: Resolver = async () => {
      lookups.push("x");
      return [{ address: lookups.length === 1 ? PUBLIC : "10.0.0.1", family: 4 }];
    };
    const transport: Transport = async (req) => {
      addrs.push(req.address);
      if (++n === 1) throw new Error("ECONNRESET");
      return html("recovered");
    };
    const res = await safeFetch("https://example.org/", { resolver, transport, sleep: noSleep });
    expect(res.ok).toBe(true);
    expect(addrs).toEqual([PUBLIC, PUBLIC]);
    expect(lookups).toHaveLength(1);
  });

  test("blocked URLs never reach DNS or the network", async () => {
    for (const u of ["http://example.org/", "https://127.0.0.1/", "https://[::1]/", "https://2130706433/", "https://0x7f000001/", "https://user:pw@example.org/", "https://example.org:8443/", "https://localhost/", "https://x.internal/", "file:///etc/passwd"]) {
      const r = rig({});
      const res = await safeFetch(u, { resolver: r.resolver, transport: r.transport });
      expect(res.ok, u).toBe(false);
      expect(r.lookups, u).toHaveLength(0);
      expect(r.calls, u).toHaveLength(0);
    }
  });
});

test.describe("safeFetch: redirects", () => {
  test("follows redirects, re-validating every hop (relative Location resolved)", async () => {
    const r = rig({ "https://a.example.org/start": redirect("/next", 301), "https://a.example.org/next": redirect("https://b.example.org/final", 302), "https://b.example.org/final": html("done") });
    const res = await safeFetch("https://a.example.org/start", { resolver: r.resolver, transport: r.transport });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.finalUrl).toBe("https://b.example.org/final");
    expect(res.redirects.map((h) => h.status)).toEqual([301, 302]);
    expect(r.lookups).toEqual(["a.example.org", "a.example.org", "b.example.org"]);
  });

  test("a redirect into private space is refused: by address, by literal and by name", async () => {
    const byAddress = rig({ "https://a.example.org/": redirect("https://internal-app.example.org/admin"), "https://internal-app.example.org/admin": html("secret") }, { "internal-app.example.org": ["10.0.0.9"] });
    const a = await safeFetch("https://a.example.org/", { resolver: byAddress.resolver, transport: byAddress.transport });
    expect(a.ok).toBe(false);
    if (!a.ok) {
      expect(a.reason).toBe("blocked_address");
      expect(a.redirects).toHaveLength(1);
    }
    expect(byAddress.calls.map((c) => c.url)).toEqual(["https://a.example.org/"]);

    for (const target of ["http://169.254.169.254/latest/meta-data/", "https://169.254.169.254/", "https://[::1]/", "https://2130706433/", "https://localhost/admin", "https://metadata.google.internal/", "https://user:pw@b.example.org/"]) {
      const r = rig({ "https://a.example.org/": redirect(target) });
      const res = await safeFetch("https://a.example.org/", { resolver: r.resolver, transport: r.transport });
      expect(res.ok, target).toBe(false);
      expect(r.calls, target).toHaveLength(1);
    }
  });

  test("a redirect from https to http is refused unless http was allowed", async () => {
    const r = rig({ "https://a.example.org/": redirect("http://b.example.org/"), "http://b.example.org/": html("plain") });
    const res = await safeFetch("https://a.example.org/", { resolver: r.resolver, transport: r.transport });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("blocked_protocol");
  });

  test("loops and limits", async () => {
    const loop = rig({ "https://a.example.org/a": redirect("https://a.example.org/b"), "https://a.example.org/b": redirect("https://a.example.org/a") });
    const l = await safeFetch("https://a.example.org/a", { resolver: loop.resolver, transport: loop.transport });
    expect(l.ok).toBe(false);
    if (!l.ok) expect(l.reason).toBe("redirect_loop");

    const self = rig({ "https://a.example.org/a": redirect("https://a.example.org/a") });
    const s = await safeFetch("https://a.example.org/a", { resolver: self.resolver, transport: self.transport });
    if (!s.ok) expect(s.reason).toBe("redirect_loop");

    const routes: Record<string, TransportResponse> = {};
    for (let i = 0; i < 10; i++) routes[`https://a.example.org/${i}`] = redirect(`https://a.example.org/${i + 1}`);
    const chain = rig(routes);
    const c = await safeFetch("https://a.example.org/0", { resolver: chain.resolver, transport: chain.transport });
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toBe("too_many_redirects");
    expect(chain.calls.length).toBe(6);
    const ok = await safeFetch("https://a.example.org/0", { resolver: chain.resolver, transport: chain.transport, maxRedirects: 20 });
    expect(ok.ok).toBe(false); // the chain simply ends in a missing route: a network error, not a redirect success
  });

  test("redirect without Location or with garbage Location", async () => {
    const none = rig({ "https://a.example.org/": { status: 302, headers: {}, body: chunks([]), destroy: () => undefined } });
    const a = await safeFetch("https://a.example.org/", { resolver: none.resolver, transport: none.transport });
    if (!a.ok) expect(a.reason).toBe("bad_redirect");
    else throw new Error("expected failure");
    const bad = rig({ "https://a.example.org/": redirect("http://[bad") });
    const b = await safeFetch("https://a.example.org/", { resolver: bad.resolver, transport: bad.transport });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.reason).toBe("bad_redirect");
  });
});

test.describe("safeFetch: bodies, time and content types", () => {
  test("body size cap while streaming and from Content-Length", async () => {
    const big = new Uint8Array(600);
    const streamed = rig({ "https://example.org/": { status: 200, headers: { "content-type": "text/html" }, body: chunks([big, big, big]), destroy: () => undefined } });
    const a = await safeFetch("https://example.org/", { resolver: streamed.resolver, transport: streamed.transport, maxBytes: 1000 });
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.reason).toBe("body_too_large");

    let read = false;
    const declared = rig({ "https://example.org/": { status: 200, headers: { "content-type": "text/html", "content-length": "5000000" }, body: (async function* () { read = true; yield new Uint8Array(1); })(), destroy: () => undefined } });
    const b = await safeFetch("https://example.org/", { resolver: declared.resolver, transport: declared.transport });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.reason).toBe("body_too_large");
    expect(read, "an oversized declared body is not read").toBe(false);

    const exact = rig({ "https://example.org/": { status: 200, headers: { "content-type": "text/html" }, body: chunks([new Uint8Array(1000)]), destroy: () => undefined } });
    expect((await safeFetch("https://example.org/", { resolver: exact.resolver, transport: exact.transport, maxBytes: 1000 })).ok).toBe(true);
  });

  test("truncate keeps the first maxBytes and says so", async () => {
    const r = rig({ "https://example.org/": { status: 200, headers: { "content-type": "text/html" }, body: chunks(["abcdef", "ghijkl"]), destroy: () => undefined } });
    const res = await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport, maxBytes: 8, truncate: true });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.body).toBe("abcdefgh");
      expect(res.truncated).toBe(true);
    }
  });

  test("a slow body is cut off at the deadline and the request is aborted", async () => {
    let destroyed = false;
    const slow = (async function* () {
      yield new TextEncoder().encode("<html>");
      await new Promise((r) => setTimeout(r, 2000));
      yield new TextEncoder().encode("never</html>");
    })();
    const r = rig({ "https://example.org/": { status: 200, headers: { "content-type": "text/html" }, body: slow, destroy: () => (destroyed = true) } });
    const t0 = Date.now();
    const res = await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport, timeoutMs: 80 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("timeout");
    expect(destroyed).toBe(true);
    expect(r.calls[0]!.aborted()).toBe(true);
  });

  test("a connection that never answers times out; the deadline covers all hops together", async () => {
    const hang = rig({ "https://example.org/": () => new Promise<TransportResponse>(() => undefined) });
    const a = await safeFetch("https://example.org/", { resolver: hang.resolver, transport: hang.transport, timeoutMs: 50 });
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.reason).toBe("timeout");

    const slowHop = (to: string) => async () => {
      await new Promise((r) => setTimeout(r, 60));
      return redirect(to);
    };
    const r = rig({ "https://a.example.org/1": slowHop("https://a.example.org/2"), "https://a.example.org/2": slowHop("https://a.example.org/3"), "https://a.example.org/3": slowHop("https://a.example.org/4"), "https://a.example.org/4": html("late") });
    const b = await safeFetch("https://a.example.org/1", { resolver: r.resolver, transport: r.transport, timeoutMs: 150 });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.reason).toBe("timeout");
  });

  test("content types: only readable text is accepted; error pages are not read", async () => {
    for (const type of ["application/pdf", "image/png", "application/octet-stream", "application/zip", "video/mp4", "application/javascript", ""]) {
      const r = rig({ "https://example.org/": { status: 200, headers: type ? { "content-type": type } : {}, body: chunks(["x"]), destroy: () => undefined } });
      const res = await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport });
      expect(res.ok, type).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe("unsupported_content_type");
        expect(res.status).toBe(200);
      }
    }
    for (const type of ["text/html", "text/html; charset=ISO-8859-1", "application/xhtml+xml", "TEXT/PLAIN", "application/xml", "text/xml"]) {
      const r = rig({ "https://example.org/": { status: 200, headers: { "content-type": type }, body: chunks(["ok"]), destroy: () => undefined } });
      expect((await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport })).ok, type).toBe(true);
    }
    const notFound = rig({ "https://example.org/": { status: 404, headers: { "content-type": "application/pdf" }, body: chunks(["secret"]), destroy: () => undefined } });
    const nf = await safeFetch("https://example.org/", { resolver: notFound.resolver, transport: notFound.transport });
    expect(nf.ok).toBe(true);
    if (nf.ok) {
      expect(nf.status).toBe(404);
      expect(nf.body).toBe("");
    }
  });
});

test.describe("safeFetch: bounded retries", () => {
  test("transient failures are retried once, then reported; policy rejections are never retried", async () => {
    let n = 0;
    const flaky = rig({ "https://example.org/": () => (++n === 1 ? { status: 503, headers: { "retry-after": "1" }, body: chunks([]), destroy: () => undefined } : html("back")) });
    const sleeps: number[] = [];
    const res = await safeFetch("https://example.org/", { resolver: flaky.resolver, transport: flaky.transport, sleep: async (ms) => void sleeps.push(ms) });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.attempts).toBe(2);
    expect(sleeps).toEqual([1000]);

    let m = 0;
    const down = rig({ "https://example.org/": () => (++m, { status: 503, headers: {}, body: chunks([]), destroy: () => undefined }) });
    const d = await safeFetch("https://example.org/", { resolver: down.resolver, transport: down.transport, sleep: noSleep });
    expect(m).toBe(2);
    expect(d.ok && d.status).toBe(503);

    let e = 0;
    const err: Transport = async () => {
      e++;
      throw new Error("ECONNRESET");
    };
    const f = await safeFetch("https://example.org/", { resolver: async () => [{ address: PUBLIC, family: 4 }], transport: err, sleep: noSleep, maxRetries: 2 });
    expect(e).toBe(3);
    expect(f.ok).toBe(false);
    if (!f.ok) {
      expect(f.reason).toBe("network_error");
      expect(f.attempts).toBe(3);
    }

    const blocked = rig({}, { "example.org": ["10.0.0.1"] });
    const b = await safeFetch("https://example.org/", { resolver: blocked.resolver, transport: blocked.transport, sleep: noSleep, maxRetries: 5 });
    expect(b.ok).toBe(false);
    expect(blocked.lookups).toHaveLength(1);
    expect(blocked.calls).toHaveLength(0);
  });

  test("a huge Retry-After cannot stall the fetch", async () => {
    let n = 0;
    const r = rig({ "https://example.org/": () => (++n === 1 ? { status: 429, headers: { "retry-after": "86400" }, body: chunks([]), destroy: () => undefined } : html("ok")) });
    const sleeps: number[] = [];
    await safeFetch("https://example.org/", { resolver: r.resolver, transport: r.transport, sleep: async (ms) => void sleeps.push(ms) });
    expect(Math.max(...sleeps)).toBeLessThanOrEqual(2000);
  });
});

test.describe("real transport", () => {
  test("connects to the pinned address (no DNS for the hostname) and keeps the original Host header", async () => {
    let seenHost = "";
    const server = http.createServer((req, res) => {
      seenHost = String(req.headers.host);
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<html>pinned</html>");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    try {
      // "pinned.invalid" cannot resolve; the response can only arrive if the transport used the supplied address.
      const resp = await nodeTransport({ url: new URL(`http://pinned.invalid:${port}/p`), address: "127.0.0.1", family: 4, headers: { "Accept-Encoding": "identity" }, signal: new AbortController().signal });
      let body = "";
      for await (const c of resp.body) body += new TextDecoder().decode(c);
      expect(resp.status).toBe(200);
      expect(body).toBe("<html>pinned</html>");
      expect(seenHost).toBe(`pinned.invalid:${port}`);
    } finally {
      server.close();
    }
  });

  test("an aborted signal destroys the request", async () => {
    const server = http.createServer(() => undefined); // never answers
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    const ac = new AbortController();
    try {
      const p = nodeTransport({ url: new URL(`http://pinned.invalid:${port}/`), address: "127.0.0.1", family: 4, headers: {}, signal: ac.signal });
      setTimeout(() => ac.abort(), 30);
      await expect(p).rejects.toBeTruthy();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
