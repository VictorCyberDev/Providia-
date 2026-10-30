import { NextResponse } from "next/server";
import { adminDb } from "@/lib/collector/db";

/** Counts the click, then sends the visitor to signup with campaign tags so the signup is attributed to the passport. */
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (/^[a-z0-9]{10,24}$/.test(slug) && process.env.SUPABASE_SECRET_KEY) {
    try {
      const db = adminDb();
      const { data } = await db.from("viral_assets").select("id").eq("slug", slug).is("revoked_at", null).maybeSingle();
      if (data) await db.from("viral_events").insert({ asset_id: data.id, event: "cta_clicked" });
    } catch {
      /* counting must never block the visitor */
    }
  }
  return NextResponse.redirect(new URL("/signup?utm_source=passport&utm_medium=share&utm_campaign=opportunity_passport", request.url), 302);
}
