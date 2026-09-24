/**
 * Opens the cookie Preference Centre (Cookies board 11.2) from anywhere:
 * the shared footer ("Cookie settings", always the last Legal item), Me › Privacy,
 * the Cookie Policy page… The sheet itself is mounted once, globally, by
 * <ConsentBanner /> in the root layout.
 */
export const COOKIE_SETTINGS_EVENT = "pv:cookie-settings";

export function openCookieSettings(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COOKIE_SETTINGS_EVENT));
}
