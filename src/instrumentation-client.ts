/** Browser errors are reported (message, stack, page) so crashes on real phones don't go unnoticed. */
const sent = new Set<string>();

function report(message: string, stack?: string) {
  if (process.env.NODE_ENV !== "production" || !message) return;
  const key = `${message}|${location.pathname}`;
  if (sent.has(key) || sent.size > 20) return;
  sent.add(key);
  const body = JSON.stringify({ message: message.slice(0, 500), stack: stack?.slice(0, 3000), path: location.pathname });
  if (!navigator.sendBeacon?.("/api/errors", new Blob([body], { type: "application/json" }))) {
    void fetch("/api/errors", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  }
}

window.addEventListener("error", (e) => report(e.message, e.error?.stack));
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { message?: string; stack?: string } | string | undefined;
  report(typeof r === "string" ? r : (r?.message ?? "Unhandled promise rejection"), typeof r === "object" ? r?.stack : undefined);
});
