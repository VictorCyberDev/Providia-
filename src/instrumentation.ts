import type { Instrumentation } from "next";

/** Server errors (rendering, route handlers, server actions) go to Supabase and the owner's inbox. */
export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/errors");
  const e = err as Error & { digest?: string };
  await recordError({ source: "server", message: e?.message ?? String(err), stack: e?.stack, digest: e?.digest, path: request.path }).catch(() => {});
};
