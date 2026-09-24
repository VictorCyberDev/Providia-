/**
 * Integration boundaries. Every external dependency sits behind one of these
 * interfaces. Phase 1 ships only the demo implementations (src/services/demo);
 * Phase 2 adds real ones and selects them via env vars in src/services/index.ts.
 */

export type EmailQuota = "ok" | "slow" | "capped" | "queued";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  method: "email" | "google";
}

export interface AuthService {
  /** Sends a 6-digit code BY EMAIL ONLY (never SMS/WhatsApp). */
  requestEmailCode(email: string): Promise<{ ok: true; resendInSec: number } | { ok: false; reason: "quota" | "rate-limited" | "invalid" }>;
  verifyEmailCode(email: string, code: string): Promise<{ ok: true; user: SessionUser } | { ok: false; reason: "wrong" | "expired" | "too-many" }>;
  /** Demo: resolves with the account picked in the simulated chooser. */
  signInWithGoogle(account: { email: string; name: string }): Promise<SessionUser>;
  signOut(): Promise<void>;
}

export interface EmailService {
  quota(): Promise<EmailQuota>;
  send(to: string, template: "code" | "digest" | "deadline", data: Record<string, string>): Promise<{ queued: boolean }>;
}

export interface DbService {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  del(key: string): Promise<void>;
}

export interface AiStreamOptions {
  signal?: AbortSignal;
  onToken: (chunk: string) => void;
}

export interface AiService {
  /** Streams a suggestion. Output is ALWAYS labelled AI-generated in the UI. */
  draft(kind: "outline" | "opening" | "improve" | "shorten" | "brag-sheet" | "request-email", input: Record<string, string>, opts: AiStreamOptions): Promise<void>;
  ask(question: string, context: { opportunityId?: string }, opts: AiStreamOptions): Promise<void>;
}

export interface StorageService {
  put(id: string, file: Blob): Promise<void>;
  get(id: string): Promise<Blob | null>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface GeoService {
  /** ISO alpha-2 from the edge header; never the IP itself. */
  country(): Promise<{ country: string | null; source: "ip" | "none" }>;
}

export interface Services {
  auth: AuthService;
  email: EmailService;
  db: DbService;
  ai: AiService;
  storage: StorageService;
  geo: GeoService;
}
