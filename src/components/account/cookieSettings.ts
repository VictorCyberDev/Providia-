/**
 * Opens the cookie Preference Centre (device layer). The consent workstream's
 * listener should call `e.preventDefault()` when it opens the centre in place;
 * if nothing handles the event we fall back to the full /cookie-settings page.
 */
export function openCookieSettings(push: (href: string) => void) {
  const handled = !window.dispatchEvent(new Event("pv:open-cookie-settings", { cancelable: true }));
  if (!handled) push("/cookie-settings");
}
