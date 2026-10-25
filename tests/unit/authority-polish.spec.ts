import { expect, test } from "@playwright/test";
import { noNewFacts, polishAsset, type WordingPolisher } from "../../src/domain/authority/polish";
import { validateAsset } from "../../src/domain/authority/trace";
import { compileNewsroom } from "../../src/domain/today/edition";
import { BUSY_DAY, input } from "./authority-fixture";

const draft = compileNewsroom(input(BUSY_DAY)).items.find((i) => i.franchise === "new_opportunity")!.draft;

/** Injected fake: behaviour is scripted by each test. Production wires no polisher. */
const fake = (fn: (t: string) => string | Promise<string>): WordingPolisher => ({ polish: async ({ text }) => fn(text) });

test.describe("authority: AI wording polish is bounded to already-traced text", () => {
  test("a harmless rewording is accepted and the traces are untouched", async () => {
    const r = await polishAsset(draft, fake((t) => t.replace(/^Deadline: /, "The deadline is ")));
    expect(r.revertedAll).toBe(false);
    expect(r.draft.summary.traces).toEqual(draft.summary.traces);
    expect(r.draft.summary.derived).toEqual(draft.summary.derived);
    expect(validateAsset(r.draft).ok).toBe(true);
    expect(r.polished).toBeGreaterThan(0);
  });

  test("a polisher that ADDS a fact (number, date, amount, link) is rejected for that segment", async () => {
    for (const add of [" It pays US$900,000.", " Apply by 4 April 2031.", " Details at https://scam.example/apply.", " About 40% succeed."]) {
      const r = await polishAsset(draft, fake((t) => `${t}${add}`));
      expect(r.polished, add).toBe(0);
      expect(r.rejected.length, add).toBeGreaterThan(0);
      expect(r.draft.summary.text).toBe(draft.summary.text);
      expect(r.draft.headline.text).toBe(draft.headline.text);
    }
  });

  test("a polisher that DROPS or CHANGES a fact is rejected too (the token set must be identical)", async () => {
    const r = await polishAsset(draft, fake((t) => t.replace(/\d+/g, "7")));
    expect(r.polished).toBe(0);
    expect(r.rejected.some((x) => x.reason === "factual tokens differ")).toBe(true);
    const dropped = await polishAsset(draft, fake((t) => t.split(/[.:]/)[0] ?? t));
    expect(dropped.draft.headline.text).toBe(draft.headline.text);
  });

  test("hype and guarantee wording is refused, as are newlines and runaway length", async () => {
    expect(noNewFacts("Deadline: x.", "A guaranteed win, deadline: x.").reason).toBe("hype or guarantee wording");
    expect(noNewFacts("Deadline: x.", "Deadline:\nx.").reason).toBe("newline");
    expect(noNewFacts("Deadline: x.", "Deadline: x. ".repeat(20)).reason).toBe("too long");
    expect(noNewFacts("Deadline: x.", "   ").reason).toBe("empty");
    expect(noNewFacts("Deadline: x.", "The deadline is x.").ok).toBe(true);
  });

  test("a polisher that throws leaves the original text and does not fail the compile", async () => {
    const r = await polishAsset(draft, { polish: async () => { throw new Error("model unavailable"); } });
    expect(r.draft).toEqual(draft);
    expect(r.rejected.every((x) => x.reason === "polisher error")).toBe(true);
  });

  test("labels are never sent to the polisher", async () => {
    const seen: string[] = [];
    await polishAsset(draft, fake((t) => { seen.push(t); return t; }));
    for (const b of draft.blocks) expect(seen).not.toContain(b.heading.text);
  });

  test("the validator is re-run on the polished asset; a result that fails it falls back to the original", async () => {
    // a polisher that is allowed by noNewFacts (same tokens) but is run against a draft whose trace would break if text moved: emulate by
    // making the polisher return text with the same tokens but swapping the order so a *claim* check cannot fail; then corrupt validation
    // by resolving nothing: the re-run uses the same options, so a resolver that rejects forces the fallback.
    const r = await polishAsset(draft, fake((t) => t.replace(/^Deadline: /, "The deadline is ")), { resolve: () => false });
    expect(r.revertedAll).toBe(true);
    expect(r.draft).toEqual(draft);
    expect(r.violations.length).toBeGreaterThan(0);
  });
});
