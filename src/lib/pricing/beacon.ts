"use client";

/** Fire-and-forget POST that survives navigation. sendBeacon is used when available (it completes cleanly, unlike a keepalive fetch, which some browsers and test tools report as never finishing). */
export function beacon(url: string, body: unknown): void {
  const json = JSON.stringify(body);
  try {
    if (typeof navigator !== "undefined" && navigator.sendBeacon?.(url, new Blob([json], { type: "application/json" }))) return;
  } catch {
    /* fall through to fetch */
  }
  void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: json }).catch(() => {});
}
