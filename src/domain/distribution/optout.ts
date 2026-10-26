/**
 * Who may receive an email (M22). This is the same rule src/lib/reminders.ts applies to its reminder and digest emails, extracted so
 * it can be tested on its own and so the distribution email adapter cannot drift from it:
 *
 *   - the address is confirmed and the account is not being deleted;
 *   - the account setting for this kind is ON (user_state.state.consents[kind].on);
 *   - and no unsubscribe (email_optouts row) happened AFTER the setting was last turned on. Turning the setting back on after an
 *     unsubscribe is a fresh, deliberate consent and wins; an unsubscribe link click after it wins over the setting.
 * Nothing here looks at the plan (Plus never changes who may be emailed or what the email says).
 */
export type EmailConsentKind = "digest" | "reminders";

export interface RecipientFacts {
  emailConfirmed: boolean;
  deleting: boolean;
  /** user_state.state.consents[kind]: `since` is the epoch ms it was turned on. */
  consent: { on: boolean; since: number | null } | undefined;
  /** email_optouts.at (epoch ms) for this kind, if the person ever unsubscribed. */
  optOutAt: number | null;
}

export type EmailDecision = { send: true } | { send: false; reason: "unconfirmed_email" | "account_deleting" | "consent_off" | "unsubscribed" };

export function emailDecision(r: RecipientFacts): EmailDecision {
  if (!r.emailConfirmed) return { send: false, reason: "unconfirmed_email" };
  if (r.deleting) return { send: false, reason: "account_deleting" };
  if (!r.consent?.on) return { send: false, reason: "consent_off" };
  if (r.optOutAt && (r.consent.since ?? 0) <= r.optOutAt) return { send: false, reason: "unsubscribed" };
  return { send: true };
}
