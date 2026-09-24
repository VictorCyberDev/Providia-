import type { Services } from "./types";
import { demoAuth } from "./demo/auth";
import { demoEmail } from "./demo/email";
import { demoDb } from "./demo/db";
import { demoAi } from "./demo/ai";
import { demoStorage } from "./demo/storage";
import { demoGeo } from "./demo/geo";
import { demoLetterheads } from "./demo/letterheads";

/**
 * Service registry. Phase 2: branch on env (e.g. process.env.AUTH_PROVIDER)
 * and return real adapters (Resend, Google OAuth, Postgres, model API, S3...).
 */
export const services: Services = {
  auth: demoAuth,
  email: demoEmail,
  db: demoDb,
  ai: demoAi,
  storage: demoStorage,
  geo: demoGeo,
  letterheads: demoLetterheads,
};

export type { Services } from "./types";
