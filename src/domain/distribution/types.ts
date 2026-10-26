/**
 * Distribution Compiler model (M22). One canonical asset becomes channel-native derivatives; each channel has its own pure compiler
 * with its own constraints. Derivatives never add facts: their factual tokens must be a subset of the canonical asset's.
 */
export const CHANNELS = ["web", "email", "whatsapp", "telegram", "social"] as const;
export type Channel = (typeof CHANNELS)[number];

export interface Highlight {
  /** One short factual line taken from a block row of the canonical asset (already traced there). */
  text: string;
  /** Absolute URL of the page the line is about. */
  url: string | null;
}

/** What every channel compiler receives. Built from a stored, published asset version. */
export interface DistributableAsset {
  slug: string;
  versionId: string;
  version: number;
  kind: "edition" | "newsroom_item";
  franchise: string;
  title: string;
  summary: string;
  /** Absolute canonical URL of the asset's own page. */
  canonicalUrl: string;
  /** Site-relative path of the same page. */
  path: string;
  /** Latest recorded fact date, or null. */
  updatedOn: string | null;
  highlights: Highlight[];
  siteUrl: string;
}

export interface WebPayload {
  channel: "web";
  path: string;
  canonicalUrl: string;
  title: string;
  description: string;
  updatedOn: string | null;
}

export interface EmailPayload {
  channel: "email";
  subject: string;
  preheader: string;
  /** Contains the literal placeholder `%%UNSUBSCRIBE_URL%%`, replaced per recipient at send time. */
  html: string;
  text: string;
  /** The consent kind (src/lib/reminders EmailKind) that gates this email. */
  consentKind: "digest";
  links: string[];
}

export interface WhatsAppPayload {
  channel: "whatsapp";
  /** Plain text with WhatsApp's own formatting (*bold*). Raw URLs, no HTML, no markdown links. */
  body: string;
  /** Business-initiated WhatsApp messages need recipient opt-in and an approved template; this payload is the template body candidate. */
  messaging: { optInRequired: true; requiresApprovedTemplate: true };
  links: string[];
}

export interface TelegramPayload {
  channel: "telegram";
  /** Telegram Bot API sendMessage fields (text uses parse_mode HTML, so &, < and > are escaped). */
  method: "sendMessage";
  text: string;
  parse_mode: "HTML";
  link_preview: boolean;
  links: string[];
}

export interface SocialPayload {
  channel: "social";
  /** The main post. Each post is at most 280 characters with every URL counted as 23 (the common limit across networks). */
  post: string;
  thread: string[];
  hashtags: string[];
  links: string[];
}

export type ChannelPayload = WebPayload | EmailPayload | WhatsAppPayload | TelegramPayload | SocialPayload;

export interface ChannelLimits {
  maxTotal: number;
  maxHighlights: number;
}

export interface ClaimedJob {
  id: string;
  contentVersionId: string;
  channel: Channel;
  audienceSegment: string;
  scheduleSlot: string;
  payload: ChannelPayload;
  attempt: number;
  maxAttempts: number;
}

export type DeliveryOutcome =
  | { kind: "sent"; externalId: string | null; metrics?: Record<string, unknown> }
  | { kind: "exported"; note: string; metrics?: Record<string, unknown> }
  | { kind: "skipped"; reason: string }
  | { kind: "retry"; error: string }
  | { kind: "failed"; error: string };

export interface AdapterStatus {
  connected: boolean;
  /** When not connected: exactly what is missing, e.g. "adapter not connected: needs ...". */
  note: string | null;
}

export interface ChannelAdapter {
  channel: Channel;
  status(): AdapterStatus;
  deliver(job: ClaimedJob): Promise<DeliveryOutcome>;
}
