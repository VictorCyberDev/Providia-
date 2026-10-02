import { recordError } from "@/lib/errors";

/** Browser error reports (from instrumentation-client and the error pages). Small, anonymous, no personal data. */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const text = await request.text().catch(() => "");
  if (text.length > 8000) return new Response(null, { status: 413 });
  let b: { message?: string; stack?: string; path?: string; digest?: string } = {};
  try {
    b = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!b.message || typeof b.message !== "string") return new Response(null, { status: 400 });
  // Ignore noise from browser extensions and third-party scripts.
  if (/extension:\/\/|ResizeObserver loop|Script error\.?$/i.test(`${b.message} ${b.stack ?? ""}`)) return new Response(null, { status: 204 });
  await recordError({ source: "client", message: b.message, stack: b.stack, path: b.path, digest: b.digest, ua: request.headers.get("user-agent") });
  return new Response(null, { status: 204 });
}
