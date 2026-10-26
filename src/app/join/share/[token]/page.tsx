import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { backendReady } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { serverShareCatalogue } from "@/lib/referral/catalogue";
import { loadShare } from "@/lib/referral/shares";

/**
 * /join/share/<token>: the public page behind a value-moment share. It shows only what the share's frozen payload allows, resolved against
 * the public catalogue, and a tracked invite link. It reads no account, so it cannot leak one. Unknown, revoked and expired tokens are a 404.
 * Not indexed (a share is for the people it was sent to).
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared from Providia", robots: { index: false, follow: false, nocache: true }, referrer: "no-referrer" };

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20}$/.test(token) || !backendReady()) notFound();
  let found: Awaited<ReturnType<typeof loadShare>> = null;
  try {
    found = await loadShare(await partnersRpc(), serverShareCatalogue(), token);
  } catch {
    found = null;
  }
  if (!found) notFound();
  const { view, linkCode } = found;
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">Shared from Providia</p>
        <h1 className="text-[26px] font-[700] leading-tight text-ink">{view.headline}</h1>
      </header>
      <ul className="flex flex-col gap-3" aria-label="What was shared">
        {view.items.map((it) => (
          <li key={it.label} className="rounded-xl bg-surface p-4 shadow-1">
            {it.href ? (
              <a href={it.href} className="text-[17px] font-semibold text-accent underline underline-offset-2">
                {it.label}
              </a>
            ) : (
              <span className="text-[17px] font-semibold text-ink">{it.label}</span>
            )}
            {it.detail && <p className="mt-1 text-[14px] text-ink-3">{it.detail}</p>}
          </li>
        ))}
      </ul>
      {view.sharedResult && (
        <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] leading-5 text-ink" role="note">
          {view.sharedResult}
        </p>
      )}
      <p className="text-[13px] leading-5 text-ink-3">{view.basis}</p>
      <div className="flex flex-col gap-2 rounded-xl bg-surface p-5 shadow-1">
        <h2 className="text-[17px] font-[650] text-ink">Check your own</h2>
        <p className="text-[14px] leading-5 text-ink-3">Providia is free to start. It shows which verified opportunities you qualify for and what is still missing, and it says when it does not know.</p>
        <a href={linkCode ? `/join/${encodeURIComponent(linkCode)}` : "/signup"} className="mt-1 inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-ink">
          Create a free account
        </a>
      </div>
    </main>
  );
}
