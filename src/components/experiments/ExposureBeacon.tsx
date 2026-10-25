"use client";
import { useEffect } from "react";

/**
 * Logs an exposure once the variant is actually rendered (mounted), and never before. Render it INSIDE the variant branch:
 *
 *   {assignment.variant === "benefit" ? <><Cta label="Find my scholarship" /><ExposureBeacon experiment="exp-cta-label" /></> : <Cta label="Start" />}
 *
 * The body is only { experiment }. The server derives the subject from the first-party cookie and recomputes the variant, so
 * this component cannot claim a variant, and it needs no localStorage. Idempotent on the server; deduplicated per page here.
 * It renders nothing, so it cannot affect layout, focus order or accessible names.
 */
const sent = new Set<string>();

export function ExposureBeacon({ experiment }: { experiment: string }) {
  useEffect(() => {
    if (sent.has(experiment)) return;
    sent.add(experiment);
    void fetch("/api/experiments/exposure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ experiment }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {
      sent.delete(experiment);
    });
  }, [experiment]);
  return null;
}

/** Client-observable metric (for example the click that starts sign-up). Stored only for exposed subjects on declared metrics. */
export function trackExperimentMetric(experiment: string, metric: string): void {
  void fetch("/api/experiments/metric", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ experiment, metric }),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => undefined);
}
