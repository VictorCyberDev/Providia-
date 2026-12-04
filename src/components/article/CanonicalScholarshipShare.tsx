"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

export function CanonicalScholarshipShare({ url }: { url: string }) {
  const id = useId();
  const hasClipboard = useSyncExternalStore(
    noopSubscribe,
    () => typeof navigator.clipboard?.writeText === "function",
    () => false,
  );
  const hasNativeShare = useSyncExternalStore(
    noopSubscribe,
    () => {
      if (typeof navigator.share !== "function") return false;
      try {
        return typeof navigator.canShare !== "function" || navigator.canShare({ url });
      } catch {
        return false;
      }
    },
    () => false,
  );
  const sharing = useRef(false);
  const [status, setStatus] = useState("");

  async function shareWithDevice() {
    if (sharing.current) return;
    sharing.current = true;
    setStatus("");
    try {
      // Call inside the click so the browser still has user activation.
      // A resolved share request does not prove anyone received the link.
      await navigator.share({ url });
    } catch {
      setStatus("Link sharing did not complete. You can still copy the public link above.");
    } finally {
      sharing.current = false;
    }
  }

  return (
    <details className="mt-3 w-full max-w-md">
      <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold text-accent-soft-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        Share this scholarship
      </summary>
      <div className="space-y-2 py-2">
        <label className="block text-sm font-semibold text-ink" htmlFor={id}>Public scholarship link</label>
        <input
          id={id}
          type="url"
          value={url}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          className="min-h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <p className="text-sm text-ink-2">Anyone can read this page without an account.</p>
        {hasNativeShare ? (
          <button type="button" className="mr-4 min-h-11 rounded-sm font-semibold text-accent-soft-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" onClick={shareWithDevice}>
            Share with your apps
          </button>
        ) : null}
        {hasClipboard ? (
          <button type="button" className="min-h-11 rounded-sm font-semibold text-accent-soft-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setStatus("Link copied.");
            } catch {
              setStatus("Couldn’t copy automatically. Select and copy the link above.");
            }
          }}>Copy link</button>
        ) : null}
        <p role="status" className="text-sm text-ink-2">{status}</p>
      </div>
    </details>
  );
}
