import { extendTailwindMerge } from "tailwind-merge";

/** Merge class names; later Tailwind classes win over earlier conflicting ones (e.g. className overrides on Button). */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ["1", "2", "3", "accent"],
    },
    classGroups: {
      "font-size": [{ text: ["hero"] }],
    },
  },
});

export function cn(...parts: Array<string | number | bigint | boolean | null | undefined>): string {
  return twMerge(parts.filter((p): p is string => typeof p === "string" && p.length > 0).join(" "));
}
