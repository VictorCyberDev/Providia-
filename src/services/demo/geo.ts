import type { GeoService } from "../types";

/**
 * Compatibility adapter. Network location is intentionally not promoted into profile country.
 * Country, residence and education context must come from explicit user input/profile data.
 */
export const demoGeo: GeoService = {
  async country() {
    return { country: null, source: "none" };
  },
};
