/**
 * Official letterhead library. Each entry is an institution's letterhead: crest, name, motto,
 * address and contact lines, house colours and layout. Students pick their university and the
 * letter is set on that letterhead for their referee to review and sign.
 *
 * Demo mode: every institution here is FICTIONAL sample data (see docs/PRODUCT-RULES.md).
 * Phase 2: the Providia team adds real letterheads through /admin/letterheads from each
 * institution's official source, and they are served by services.letterheads.
 */

export type LetterheadLayout = "centered" | "left" | "band";

export type CrestSpec =
  /** Drawn crest: a shield/seal/book mark with the institution's monogram. */
  | { kind: "shield" | "seal" | "book"; monogram: string }
  /** Uploaded crest image (data URL or served asset). */
  | { kind: "image"; src: string };

export interface Letterhead {
  id: string;
  institution: string;
  /** e.g. "SSU". Used to match searches. */
  shortName: string;
  country: string; // ISO alpha-2
  motto?: string;
  addressLines: string[];
  phone?: string;
  email?: string;
  website?: string;
  colors: { primary: string; accent: string };
  crest: CrestSpec;
  layout: LetterheadLayout;
  /** Where the letterhead came from (official site, registry office…). */
  source: string;
  /** Source URLs the details were checked against (regulator list + the institution's own site). */
  sources?: string[];
  kind?: "federal-university" | "state-university" | "federal-polytechnic" | "state-polytechnic" | "private-polytechnic" | "other";
  /** State or region, e.g. "Lagos". */
  region?: string;
  updatedAt: string; // ISO date
  sample: boolean;
}

export const LETTERHEADS: Letterhead[] = [
  {
    id: "lh-sample-state",
    institution: "Sample State University",
    shortName: "SSU",
    country: "NG",
    motto: "Knowledge, Service, Integrity",
    addressLines: ["PMB 1234", "Sample City, Sample State"],
    phone: "+234 000 000 0000",
    email: "registrar@sample-state.example.org",
    website: "sample-state.example.org",
    colors: { primary: "#0b3d2e", accent: "#b8892b" },
    crest: { kind: "shield", monogram: "SSU" },
    layout: "centered",
    source: "Sample data",
    updatedAt: "2026-09-01",
    sample: true,
  },
  {
    id: "lh-iroko-fut",
    institution: "Iroko Federal University of Technology",
    shortName: "IFUT",
    country: "NG",
    motto: "Technology for Development",
    addressLines: ["PMB 704", "Iroko, Sample State"],
    phone: "+234 000 000 0001",
    email: "info@iroko-fut.example.org",
    website: "iroko-fut.example.org",
    colors: { primary: "#1d3b8f", accent: "#d0a019" },
    crest: { kind: "seal", monogram: "IFUT" },
    layout: "left",
    source: "Sample data",
    updatedAt: "2026-08-20",
    sample: true,
  },
  {
    id: "lh-harbourline",
    institution: "Harbourline State University",
    shortName: "HSU",
    country: "NG",
    motto: "Light and Learning",
    addressLines: ["1 Harbour Road", "Harbourline, Sample State"],
    email: "vc@harbourline.example.org",
    website: "harbourline.example.org",
    colors: { primary: "#6b1d2a", accent: "#6b1d2a" },
    crest: { kind: "book", monogram: "HSU" },
    layout: "band",
    source: "Sample data",
    updatedAt: "2026-07-11",
    sample: true,
  },
  {
    id: "lh-jade-river",
    institution: "Jade River University",
    shortName: "JRU",
    country: "GH",
    motto: "Veritas in Servitio",
    addressLines: ["PO Box LG 25", "Jade River, Sample Region"],
    phone: "+233 00 000 0000",
    website: "jade-river.example.org",
    colors: { primary: "#0f5257", accent: "#c27c0e" },
    crest: { kind: "shield", monogram: "JRU" },
    layout: "centered",
    source: "Sample data",
    updatedAt: "2026-06-30",
    sample: true,
  },
  {
    id: "lh-maple-crest",
    institution: "Maple Crest University",
    shortName: "MCU",
    country: "KE",
    addressLines: ["PO Box 30197-00100", "Maple Crest, Sample County"],
    email: "registrar@maple-crest.example.org",
    website: "maple-crest.example.org",
    colors: { primary: "#7a2e0e", accent: "#2f6b3a" },
    crest: { kind: "seal", monogram: "MCU" },
    layout: "left",
    source: "Sample data",
    updatedAt: "2026-05-18",
    sample: true,
  },
  {
    id: "lh-lanternbrook",
    institution: "Lanternbrook College",
    shortName: "LC",
    country: "NG",
    motto: "Let Your Light Shine",
    addressLines: ["14 College Avenue", "Lanternbrook, Sample State"],
    website: "lanternbrook.example.org",
    colors: { primary: "#2b2d6e", accent: "#9b7a2f" },
    crest: { kind: "book", monogram: "LC" },
    layout: "band",
    source: "Sample data",
    updatedAt: "2026-09-10",
    sample: true,
  },
  {
    id: "lh-wattle-coast",
    institution: "Wattle Coast University",
    shortName: "WCU",
    country: "ZA",
    motto: "Growth Through Wisdom",
    addressLines: ["Private Bag X1", "Wattle Coast, 0000"],
    phone: "+27 00 000 0000",
    website: "wattle-coast.example.org",
    colors: { primary: "#14532d", accent: "#b45309" },
    crest: { kind: "shield", monogram: "WCU" },
    layout: "centered",
    source: "Sample data",
    updatedAt: "2026-04-02",
    sample: true,
  },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Best matches for a typed university name (name, short name or any word prefix). */
export function searchLetterheads(list: Letterhead[], q: string, limit = 8): Letterhead[] {
  const n = norm(q);
  if (n.length < 2) return [];
  const scored = list
    .map((l) => {
      const name = norm(l.institution);
      const short = l.shortName.toLowerCase();
      let score = 0;
      if (name === n || short === n) score = 100;
      else if (name.startsWith(n)) score = 80;
      else if (short.startsWith(n)) score = 70;
      else if (name.includes(n)) score = 60;
      else if (n.split(" ").every((w) => name.split(" ").some((x) => x.startsWith(w)))) score = 50;
      else if (l.region && norm(l.region).startsWith(n)) score = 40;
      return { l, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.l.institution.localeCompare(b.l.institution));
  return scored.slice(0, limit).map((x) => x.l);
}

/** Exact match for a stored university name. */
export function findLetterhead(list: Letterhead[], name: string): Letterhead | undefined {
  const n = norm(name);
  return n ? list.find((l) => norm(l.institution) === n || l.shortName.toLowerCase() === n) : undefined;
}
