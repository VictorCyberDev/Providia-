import { expect, test } from "@playwright/test";
import { compileDay, pagelessItems } from "../../src/lib/authority/compile-day";
import type { AuthorityPort, PersistResult } from "../../src/lib/authority/store";
import type { ExistingAsset } from "../../src/domain/authority/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { MemoryDistributionStore } from "../../src/lib/distribution/memory-store";
import { BUSY_DAY, input, real } from "./authority-fixture";

/** In-memory port mirroring authority_persist_asset: noop on an identical content hash, else a new published version. */
class MemoryPort implements AuthorityPort {
  assets = new Map<string, { id: string; entityKey: string; topicKey: string; kind: string; title: string; versions: Array<{ id: string; version: number; hash: string; factRefs: Array<{ ref: string; fingerprint: string }> }> }>();
  persists = 0;
  editions: Array<{ date: string; assetId: string; versionId: string; noNews: boolean; itemCount: number }> = [];
  runs: string[] = [];
  extra: ExistingAsset[] = [];
  async loadExisting(): Promise<ExistingAsset[]> {
    return [
      ...[...this.assets.entries()].map(([slug, a]) => ({ slug, entityKey: a.entityKey, topicKey: a.topicKey, kind: a.kind, status: "active" as const, headline: a.title, latest: { version: a.versions.at(-1)!.version, contentHash: a.versions.at(-1)!.hash, published: true, factRefs: a.versions.at(-1)!.factRefs } })),
      ...this.extra,
    ];
  }
  async persist(p: Record<string, unknown>): Promise<PersistResult> {
    this.persists++;
    const slug = p.slug as string;
    const refs = (p.fact_refs as Array<{ ref: string; fingerprint: string }>).map((f) => ({ ref: f.ref, fingerprint: f.fingerprint }));
    let a = this.assets.get(slug);
    const created = !a;
    if (!a) {
      a = { id: `asset-${this.assets.size + 1}`, entityKey: p.entity_key as string, topicKey: p.topic_key as string, kind: p.kind as string, title: p.title as string, versions: [] };
      this.assets.set(slug, a);
    }
    const last = a.versions.at(-1);
    if (last && last.hash === p.content_hash) return { action: "noop", assetId: a.id, versionId: last.id, version: last.version };
    a.title = p.title as string;
    const v = { id: `ver-${slug}-${a.versions.length + 1}`, version: a.versions.length + 1, hash: p.content_hash as string, factRefs: refs };
    a.versions.push(v);
    return { action: created ? "created" : "updated", assetId: a.id, versionId: v.id, version: v.version };
  }
  async readPublished(slug: string) {
    const a = this.assets.get(slug);
    return a ? { assetId: a.id, versionId: a.versions.at(-1)!.id } : null;
  }
  async recordEdition(p: { date: string; assetId: string; versionId: string; noNews: boolean; itemCount: number }) {
    this.editions.push(p);
  }
  async recordRun(date: string) {
    this.runs.push(date);
  }
}

const setup = () => ({ port: new MemoryPort(), store: new MemoryDistributionStore() });

test.describe("authority: the daily compile is idempotent end to end", () => {
  test("first run creates every asset, records the edition and queues distribution; nothing is rejected", async () => {
    const { port, store } = setup();
    const rep = await compileDay(BUSY_DAY, { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY) });
    const result = compileNewsroom(input(BUSY_DAY));
    expect(rep.rejected).toEqual([]);
    expect(rep.assets.every((a) => a.decision === "create" && a.persisted === "created")).toBe(true);
    expect(rep.assets).toHaveLength(result.items.length + 1);
    expect(port.editions).toHaveLength(1);
    expect(port.editions[0]).toMatchObject({ date: BUSY_DAY, noNews: false, itemCount: result.items.length });
    expect(port.runs).toEqual([BUSY_DAY]);
    // one web job per asset, plus the edition's social, telegram and whatsapp jobs (this date is a Sunday: no email)
    const channels = [...store.jobs.values()].map((j) => j.input.channel);
    expect(channels.filter((c) => c === "web")).toHaveLength(rep.assets.length);
    expect(channels.filter((c) => c === "social")).toHaveLength(1);
    expect([...store.jobs.values()].every((j) => j.status === "scheduled")).toBe(true);
  });

  test("a second run on unchanged data changes nothing: planner skips, nothing is persisted, no new job", async () => {
    const { port, store } = setup();
    const deps = { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY) };
    await compileDay(BUSY_DAY, deps);
    const persistsBefore = port.persists;
    const jobsBefore = store.jobs.size;
    const rep = await compileDay(BUSY_DAY, deps);
    expect(rep.assets.every((a) => a.decision === "skip" && a.persisted === null)).toBe(true);
    expect(rep.assets[0]!.reasons).toEqual(["unchanged"]);
    expect(port.persists).toBe(persistsBefore);
    expect(store.jobs.size).toBe(jobsBefore);
    expect(rep.distribution).toEqual([]);
    expect(port.editions).toHaveLength(2); // recorded again, same ids: the SQL function upserts by (date, format)
    expect(port.editions[1]!.versionId).toBe(port.editions[0]!.versionId);
  });

  test("when a verified fact changes, exactly the assets that cite it are updated, and only they are redistributed", async () => {
    const { port, store } = setup();
    await compileDay(BUSY_DAY, { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY) });
    const jobsBefore = store.jobs.size;
    const first = compileNewsroom(input(BUSY_DAY));
    const target = first.items.find((i) => i.franchise === "new_opportunity" && i.draft.facts.some((f) => f.ref.endsWith(":funding")))!;
    const cycle = target.cycleId!;
    // a changed funding line (it does not reorder anything, so the item stays in the day's list)
    const moved = real().map((o) => (o.id === cycle ? { ...o, amountText: `${o.amountText} (revised terms)` } : o));
    const rep = await compileDay(BUSY_DAY, { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY, { opportunities: moved }) });
    const updated = rep.assets.filter((a) => a.decision === "update");
    expect(updated.length).toBeGreaterThan(0);
    expect(updated.every((a) => a.persisted === "updated")).toBe(true);
    expect(updated.map((a) => a.slug)).toContain(target.draft.slug);
    expect(updated.map((a) => a.slug)).toContain(`today-${BUSY_DAY}`);
    const citing = [...first.items.map((i) => i.draft), first.edition.draft].filter((d) => d.facts.some((f) => f.ref === `fact:${cycle}:funding`)).map((d) => d.slug);
    expect(updated.map((a) => a.slug).sort()).toEqual(expect.arrayContaining(citing));
    // an asset that does not cite that listing is untouched
    const untouched = first.items.find((i) => i.franchise === "work_simulation_spotlight")!.draft.slug;
    expect(rep.assets.find((a) => a.slug === untouched)!.decision).toBe("skip");
    expect(port.assets.get(target.draft.slug)!.versions).toHaveLength(2);
    expect(rep.distribution.length).toBe(updated.length);
    expect(store.jobs.size).toBeGreaterThan(jobsBefore);
  });

  test("a dry run plans against what exists and writes nothing", async () => {
    const { port, store } = setup();
    const rep = await compileDay(BUSY_DAY, { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY), dryRun: true });
    expect(rep.dryRun).toBe(true);
    expect(rep.assets.every((a) => a.decision === "create" && a.persisted === null)).toBe(true);
    expect(port.persists).toBe(0);
    expect(port.editions).toEqual([]);
    expect(port.runs).toEqual([]);
    expect(store.jobs.size).toBe(0);
  });

  test("an item the planner will not give a page (keyword duplicate) is compiled OUT of the edition, so the edition never links to a missing page", async () => {
    const { port, store } = setup();
    const first = compileNewsroom(input(BUSY_DAY));
    const victim = first.items.find((i) => i.franchise === "new_opportunity")!;
    // an existing active page of the same kind with the same headline, about another entity
    port.extra = [{ slug: "someone-elses-page", entityKey: "opportunity:other", topicKey: "new_opportunity", kind: "newsroom_item", status: "active", headline: victim.draft.headline.text, latest: { version: 1, contentHash: "x", published: true, factRefs: [] } }];
    expect(pagelessItems(first, port.extra).map((x) => x.slug)).toContain(victim.draft.slug);
    const rep = await compileDay(BUSY_DAY, { port, store, siteUrl: "https://providia.app", input: input(BUSY_DAY) });
    expect(rep.rejected.find((r) => r.slug === victim.draft.slug)!.reasons).toEqual(["excluded_by_planner"]);
    expect(rep.assets.some((a) => a.slug === victim.draft.slug)).toBe(false);
    expect(port.assets.has(victim.draft.slug)).toBe(false);
    const edition = [...port.assets.entries()].find(([slug]) => slug === `today-${BUSY_DAY}`)!;
    expect(edition).toBeTruthy();
    expect(JSON.stringify(rep)).not.toContain("undefined");
  });

  test("pagelessItems: unchanged canonical pages have pages; a canonical page under another slug does not", () => {
    const r = compileNewsroom(input(BUSY_DAY));
    const it = r.items.find((i) => i.franchise === "new_opportunity")!.draft;
    const same: ExistingAsset = { slug: it.slug, entityKey: it.entityKey, topicKey: it.topicKey, kind: it.kind, status: "active", headline: it.headline.text, latest: { version: 1, contentHash: null, published: true, factRefs: it.facts.map((f) => ({ ref: f.ref, fingerprint: f.fingerprint })) } };
    expect(pagelessItems(r, [same]).map((x) => x.slug)).not.toContain(it.slug);
    expect(pagelessItems(r, [{ ...same, slug: "other-slug" }]).map((x) => x.slug)).toContain(it.slug);
    expect(pagelessItems(r, [{ ...same, status: "retired" }]).map((x) => x.slug)).toContain(it.slug);
  });
});
