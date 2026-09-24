/**
 * Opens the cookie Preference Centre (Cookies board 11.2) from anywhere: the shared
 * footer ("Cookie settings", always the last Legal item), Me › Privacy, policy pages.
 *
 * Contract (shared with src/components/account/cookieSettings.ts): dispatch a
 * CANCELABLE `pv:open-cookie-settings` Event on window. <ConsentBanner /> (mounted once
 * in the root layout) listens, calls preventDefault() and opens the sheet. If nothing
 * cancels it, fall back to the /cookie-settings page.
 */
export const COOKIE_SETTINGS_EVENT = "pv:open-cookie-settings";

export function openCookieSettings(push?: (href: string) => void): void {
  if (typeof window === "undefined") return;
  const handled = !window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT, { cancelable: true }));
  if (handled) return;
  if (push) push("/cookie-settings");
  // Callers without a router (plain scripts) get a full navigation as a last resort.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  else window.location.href = "/cookie-settings";
}
