import { expect, test } from "@playwright/test";
import { publicNav } from "../../src/components/shell/publicNav";
import { liveSwitch } from "../../src/lib/discovery/flags";

const hrefs = (raw: string | undefined) => {
  const n = publicNav(liveSwitch(raw));
  return { header: n.header.map((l) => l.href), menu: n.menu.map((l) => l.href), footer: n.footerProduct.map((l) => l.href) };
};

test.describe("public navigation follows the discovery live switch", () => {
  test("by default every page that is built is linked", () => {
    const h = hrefs(undefined);
    expect(h.header).toEqual(["/scholarships", "/opportunities", "/learn", "/careers", "/today", "/pricing"]);
    for (const list of [h.header, h.menu, h.footer]) {
      expect(list).toContain("/learn");
      expect(list).toContain("/careers");
    }
    const off = hrefs("-course,-career");
    for (const list of [off.header, off.menu, off.footer]) {
      expect(list).not.toContain("/learn");
      expect(list).not.toContain("/careers");
    }
    expect(h.menu).toEqual(expect.arrayContaining(["/newsroom", "/partners", "/install"]));
  });

  test("a page type appears in the header, menu and footer exactly when it is live", () => {
    const h = hrefs("+course,+career");
    for (const list of [h.header, h.menu, h.footer]) expect(list).toEqual(expect.arrayContaining(["/learn", "/careers"]));
    const onlyCourse = hrefs("-career");
    expect(onlyCourse.header).toContain("/learn");
    expect(onlyCourse.header).not.toContain("/careers");
    expect(hrefs("-programme").header).not.toContain("/opportunities");
  });

  test("everything live shows every link, with no duplicates, and the header stays short", () => {
    const h = hrefs("all");
    expect(h.header.length).toBeLessThanOrEqual(6);
    for (const list of [h.header, h.menu, h.footer]) expect(new Set(list).size).toBe(list.length);
  });
});
