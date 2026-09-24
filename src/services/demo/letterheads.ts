import { LETTERHEADS } from "@/data/letterheads";
import { requestLetterhead } from "@/lib/letterheads";
import { getState } from "@/lib/store";
import type { LetterheadService } from "../types";

/** Demo letterhead library: the sample set plus admin-added ones stored in this browser. */
export const demoLetterheads: LetterheadService = {
  async list() {
    return [...(getState().letterheads ?? []), ...LETTERHEADS];
  },
  async request(name) {
    requestLetterhead(name);
  },
};
