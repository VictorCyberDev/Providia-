/** Sends a caught error (from the error pages) to /api/errors. No personal data: message, stack, page. */
export function reportError(error: Error & { digest?: string }) {
  if (process.env.NODE_ENV !== "production") return;
  const body = JSON.stringify({ message: (error.message || "Error").slice(0, 500), stack: error.stack?.slice(0, 3000), digest: error.digest, path: location.pathname });
  void fetch("/api/errors", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
}
