import { ImageResponse } from "next/og";
import { countryName, type Opportunity } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { programmeCycles, selectProgrammeCycle } from "@/lib/search";

export const alt = "Providia verified global scholarship and opportunity";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({ params }: { params: Promise<{ programme: string }> }) {
  const { programme } = await params;
  const opportunities = await getRuntimeOpportunities();
  const opportunity = selectProgrammeCycle(programmeCycles(opportunities, programme));
  const title = opportunity?.title ?? "Discover verified global opportunities";
  const destination = opportunity?.destinationNames?.join(" · ") || (opportunity ? countryName(opportunity.country) : "Scholarships · Fellowships · Research grants");
  const funding = opportunity?.amountText || "Eligibility, funding and official application routes";
  const deadline = opportunity?.deadline || "Check the current official call";

  return new ImageResponse(
    (
      <div style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "58px 68px",
        color: "#ffffff",
        background: "linear-gradient(125deg, #0b1530 0%, #142d59 58%, #244a7d 100%)",
        fontFamily: "Arial, sans-serif",
        position: "relative",
      }}>
        <div style={{ position: "absolute", right: -110, top: -180, width: 620, height: 620, borderRadius: 310, border: "2px solid rgba(255,255,255,0.12)", display: "flex" }} />
        <div style={{ position: "absolute", right: 100, bottom: -270, width: 500, height: 500, borderRadius: 250, border: "2px solid rgba(255,255,255,0.10)", display: "flex" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", position: "relative" }}>
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-1px" }}>PROVIDIA</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: "#cfe0ff", border: "1px solid rgba(255,255,255,0.28)", borderRadius: 24, padding: "10px 18px" }}>VERIFIED OPPORTUNITY</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 1020, position: "relative" }}>
          <div style={{ fontSize: 18, color: "#a9c7ff", fontWeight: 700, textTransform: "uppercase", letterSpacing: "3px" }}>{destination}</div>
          <div style={{ fontSize: title.length > 90 ? 42 : title.length > 60 ? 50 : 58, fontWeight: 800, lineHeight: 1.08, letterSpacing: "-1.8px", display: "-webkit-box", overflow: "hidden" }}>{title}</div>
          <div style={{ fontSize: 22, lineHeight: 1.35, color: "#e1eaff", maxWidth: 900 }}>{funding.length > 130 ? funding.slice(0, 127) + "…" : funding}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255,255,255,0.22)", paddingTop: 22, position: "relative" }}>
          <div style={{ fontSize: 18, color: "#d3e2ff" }}>Official source · Eligibility · Application route</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#ffffff" }}>Deadline: {deadline.length > 38 ? deadline.slice(0, 35) + "…" : deadline}</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
