import { currentLetterheads, requestLetterhead } from "@/lib/letterheads";
import type { LetterheadService } from "../types";

/** Letterhead library: whatever /api/letterheads served this account (Plus only), plus local team edits in development. */
export const demoLetterheads: LetterheadService = {
  async list() {
    return currentLetterheads();
  },
  async request(name) {
    requestLetterhead(name);
  },
};
