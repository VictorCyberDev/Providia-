import { ImageResponse } from "next/og";
import { countryName, getOpportunities, getOpportunity } from "@/data";

export const alt = "Scholarship on Providia";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

const fmt = (iso: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Rolling");

/** Link preview for one listing: title, provider, what you get and the deadline. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const o = getOpportunity((await params).slug);
  const title = (o?.title ?? "Scholarship on Providia").replace(/₦\s?/g, "NGN ");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0d1310", color: "#eef3f0", padding: "64px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 14, background: "#3cd6a3", display: "flex", alignItems: "center", justifyContent: "center", color: "#0d1310", fontSize: 28, fontWeight: 800 }}>P</div>
          <div style={{ fontSize: 32, fontWeight: 700 }}>Providia</div>
          {o && <div style={{ marginLeft: "auto", fontSize: 26, color: "#a7b3ad" }}>{o.country === "XX" ? "Online" : countryName(o.country)}</div>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: title.length > 70 ? 56 : 66, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2 }}>{title}</div>
          {o && <div style={{ fontSize: 30, color: "#a7b3ad" }}>{o.provider}</div>}
          {o?.amountText && <div style={{ fontSize: 30, color: "#eef3f0", maxWidth: 1000 }}>{o.amountText.replace(/₦\s?/g, "NGN ").slice(0, 110)}</div>}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28 }}>
          <div style={{ display: "flex", background: "#3cd6a3", color: "#0d1310", fontWeight: 700, padding: "10px 22px", borderRadius: 999 }}>Deadline: {fmt(o?.deadline ?? "")}</div>
          <div style={{ display: "flex", color: "#3cd6a3", fontWeight: 600 }}>Checked on the official page · providia.app</div>
        </div>
      </div>
    ),
    size,
  );
}
