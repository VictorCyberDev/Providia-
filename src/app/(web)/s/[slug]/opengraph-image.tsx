import { ImageResponse } from "next/og";
import { countryName, getOpportunities, getOpportunity } from "@/data";

export const alt = "Opportunity on Providia";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return getOpportunities().map((o) => ({ slug: o.slug }));
}

const fmt = (iso: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Rolling");
const safeMoney = (value: string) => value.replace(/₦\s?/g, "NGN ").slice(0, 110);

const Mark = () => (
  <div style={{ width: 56, height: 56, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div style={{ position: "absolute", left: 10, top: 7, width: 31, height: 43, borderLeft: "6px solid #3cd6a3", borderTop: "6px solid #3cd6a3", borderBottom: "6px solid #3cd6a3", borderRadius: "16px 0 0 16px" }} />
    <div style={{ position: "absolute", right: 2, top: 2, width: 13, height: 13, background: "#3cd6a3", transform: "rotate(45deg)", borderRadius: 3 }} />
  </div>
);

/** Public opportunity preview. Personalized profile/match context is intentionally excluded. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const o = getOpportunity((await params).slug);
  const title = safeMoney(o?.title ?? "Opportunity on Providia");
  const verified = o?.trust === "verified";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", position: "relative", overflow: "hidden", background: "#0d1310", color: "#eef3f0", padding: "62px 76px" }}>
      <div style={{ position: "absolute", width: 420, height: 420, border: "34px solid rgba(60,214,163,.10)", borderRadius: "50%", right: -125, top: -185 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 15 }}>
        <Mark />
        <div style={{ fontSize: 32, fontWeight: 760 }}>Providia</div>
        {o && <div style={{ marginLeft: "auto", fontSize: 24, color: "#b7c1bb" }}>{o.country === "XX" ? "Online" : countryName(o.country)}</div>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 17, maxWidth: 1040 }}>
        <div style={{ fontSize: title.length > 70 ? 54 : 64, fontWeight: 800, lineHeight: 1.06, letterSpacing: -2.3 }}>{title}</div>
        {o && <div style={{ fontSize: 28, color: "#b7c1bb" }}>{o.provider}</div>}
        {o?.amountText && <div style={{ fontSize: 28, color: "#eef3f0", maxWidth: 1000 }}>{safeMoney(o.amountText)}</div>}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 24, fontSize: 25 }}>
        <div style={{ display: "flex", background: "#e2f1ea", color: "#0d1310", fontWeight: 750, padding: "10px 20px", borderRadius: 999 }}>Deadline: {fmt(o?.deadline ?? "")}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: verified ? "#3cd6a3" : "#b7c1bb", fontWeight: 650 }}>
          {verified && <div style={{ width: 13, height: 13, background: "#3cd6a3", transform: "rotate(45deg)", borderRadius: 3 }} />}
          {verified ? "Verified by Providia" : "Check the source on Providia"}
        </div>
      </div>
    </div>,
    size,
  );
}
