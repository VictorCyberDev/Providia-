import type { EmailService } from "../types";
import { getState } from "@/lib/store";

/** Demo email: nothing is sent. Quota state is driven by the hidden Admin toggle. */
export const demoEmail: EmailService = {
  async quota() {
    return getState().admin.emailQuota;
  },
  async send() {
    const q = getState().admin.emailQuota;
    return { queued: q !== "exhausted" };
  },
};
