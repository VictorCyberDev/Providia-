import type { Letterhead } from "@/data/letterheads";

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

export type AccountMethod = "none" | "email" | "google";
export type CodePurpose = "signup" | "new-device" | "reset" | "login";

/** Snapshot of the email-code limits for one address (60s resend, 5/day, 10-min expiry, 5 tries → 15-min pause). */
export interface CodeState {
  email: string;
  purpose: CodePurpose;
  /** When the latest code stops working (only the latest code works). */
  expiresAt: number;
  /** Earliest time another code can be requested. */
  resendAt: number;
  sentToday: number;
  remainingToday: number;
  triesLeft: number;
  /** New codes paused after too many wrong tries. */
  pausedUntil: number | null;
  /** Quota "queued": the code is reserved and will be sent around this time. */
  etaAt: number | null;
  delivery: "sent" | "slow" | "queued";
}

export type CodeRequestResult =
  | { ok: true; state: CodeState }
  | { ok: false; reason: "invalid" | "cooldown" | "daily-limit" | "paused" | "capped"; state: CodeState | null; retryAt: number | null };

export type CodeVerifyResult =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "wrong" | "expired" | "too-many" | "no-code"; triesLeft: number; pausedUntil: number | null };

/** A demo account record (lives in this browser only). Never holds the password itself. */
export interface AccountRecord {
  email: string;
  fullName: string;
  method: "email" | "google";
  passwordHash: string | null;
  googleLinked: boolean;
  createdAt: number;
  /** "Stay signed in" at last login. Off → the next login asks for a new-device code. */
  staySignedIn: boolean;
  sample?: boolean;
}

export interface AuthService {
  /** Which way this email signs in: no account, email+password, or Google only. */
  lookup(email: string): Promise<AccountMethod>;
  account(email: string): Promise<AccountRecord | null>;
  /** Password is the default login. Codes are only for sign-up, new devices and resets. */
  passwordLogin(email: string, password: string): Promise<{ ok: true; account: AccountRecord } | { ok: false; reason: "wrong" | "no-account" | "google-only" }>;
  /** Sends a 6-digit code BY EMAIL ONLY (never SMS/WhatsApp). Honours the email-quota state. */
  requestEmailCode(email: string, purpose: CodePurpose): Promise<CodeRequestResult>;
  verifyEmailCode(email: string, code: string): Promise<CodeVerifyResult>;
  /** Current limits for an email, without sending anything. */
  codeState(email: string): CodeState | null;
  /** Demo: resolves with the account picked in the simulated chooser. */
  signInWithGoogle(account: { email: string; name: string }): Promise<SessionUser>;
  /** Save (or update) an account record after sign-up, linking or a password change. */
  saveAccount(rec: AccountRecord): Promise<void>;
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

/** Workspace: context for the personal-statement flow (AI asks 3 questions first). */
export interface StatementContext {
  firstName: string;
  course: string;
  /** Only the profile fields the user allowed ("Let AI read my profile"). Empty when not shared. */
  level: string;
  programme: string;
  prompt?: string;
  words: number;
  answers: string[];
}
export type StatementRefine = "shorter" | "warmer" | "formal" | "opening" | "regenerate";
export interface InterviewQuestion {
  question: string;
  chips: string[];
}
export interface LetterContext {
  template: "academic" | "leadership" | "employer";
  studentName: string;
  refereeName: string;
  programme: string;
  /** The 6 guided answers, in order. */
  answers: string[];
  /** Optional: the school or scholarship the letter is addressed to. */
  recipient?: string;
  /** Which letter this is (Free: 5 different letters a month; redrafting one is free). */
  letterId?: string;
}

export interface AiService {
  /** Streams a suggestion. Output is ALWAYS labelled AI-generated in the UI. */
  draft(kind: "outline" | "opening" | "improve" | "shorten" | "brag-sheet" | "request-email", input: Record<string, string>, opts: AiStreamOptions): Promise<void>;
  ask(question: string, context: { opportunityId?: string; context?: unknown }, opts: AiStreamOptions): Promise<void>;
  /** The 3 personal questions asked before any statement draft (n22). */
  interview(ctx: Omit<StatementContext, "answers">): InterviewQuestion[];
  /** Streams a statement draft that quotes the user's own answers. */
  statement(ctx: StatementContext, opts: AiStreamOptions): Promise<void>;
  /** Streams one refine suggestion. The UI never applies it without an explicit tap. */
  refine(mode: StatementRefine, ctx: StatementContext & { text: string }, opts: AiStreamOptions): Promise<void>;
  /** Streams a recommendation-letter draft FOR THE REFEREE to edit and sign. */
  letter(ctx: LetterContext, opts: AiStreamOptions): Promise<void>;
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

/** Official letterhead library. Demo: sample letterheads + ones added in /admin/letterheads (this browser). */
export interface LetterheadService {
  list(): Promise<Letterhead[]>;
  /** A student asked for a university that isn't in the library yet. */
  request(name: string): Promise<void>;
}

export interface Services {
  auth: AuthService;
  email: EmailService;
  db: DbService;
  ai: AiService;
  storage: StorageService;
  geo: GeoService;
  letterheads: LetterheadService;
}
