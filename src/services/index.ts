import type { Services } from "./types";
import { demoAuth } from "./demo/auth";
import { supabaseAuth } from "./supabase/auth";
import { demoEmail } from "./demo/email";
import { demoDb } from "./demo/db";
import { demoAi } from "./demo/ai";
import { remoteAi } from "./remote/ai";
import { AI_ON } from "@/lib/config";
import { demoStorage } from "./demo/storage";
import { supabaseStorage } from "./supabase/storage";
import { demoGeo } from "./demo/geo";
import { demoLetterheads } from "./demo/letterheads";

/**
 * Service registry. Phase 2: branch on env (e.g. process.env.AUTH_PROVIDER)
 * and return real adapters (Resend, Google OAuth, Postgres, model API, S3...).
 */
/** Real Supabase accounts whenever the project is configured; the device-only adapter remains for local tests. */
const SUPABASE_ON = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export const services: Services = {
  auth: SUPABASE_ON ? supabaseAuth : demoAuth,
  email: demoEmail,
  db: demoDb,
  ai: AI_ON && SUPABASE_ON ? remoteAi : demoAi,
  storage: SUPABASE_ON ? supabaseStorage : demoStorage,
  geo: demoGeo,
  letterheads: demoLetterheads,
};

export type { Services } from "./types";
