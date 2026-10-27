import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");
const header = read("src/components/shell/PublicHeader.tsx");
const provenance = read("src/components/provenance/WhereThisComesFrom.tsx");

test.describe("global brand responsive release contracts", () => {
  test("the full public desktop header starts only at the known-good 1440px composition", () => {
    expect(header).toContain('min-[1440px]:flex');
    expect(header).toContain('min-[1440px]:block');
    expect(header).toContain('min-[1440px]:hidden');
    expect(header).not.toContain("xl:flex");
    expect(header).not.toContain("xl:block");
    expect(header).not.toContain("xl:hidden");
  });

  test("the compact public header remains bounded under narrow and zoomed layouts", () => {
    expect(header).toContain("max-[420px]:gap-[8px]");
    expect(header).toContain("max-[420px]:px-[16px]");
    expect(header).toContain("max-[420px]:gap-[4px]");
    expect(header).toContain("max-[420px]:size-[44px]");
    expect(header).toContain("max-[300px]:hidden");
    expect(header).toContain("hidden max-[300px]:block");
  });

  test("provenance source URLs cannot impose an intrinsic mobile width", () => {
    expect(provenance).toContain('<dd className="min-w-0 text-ink-2">');
    expect(provenance).toContain('className="break-all font-semibold text-accent-soft-ink');
  });
});
