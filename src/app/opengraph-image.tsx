import { ImageResponse } from "next/og";

export const alt = "Providia — One world. Your path.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const Mark = () => (
  <div style={{ width: 62, height: 62, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
    <div style={{ position: "absolute", left: 11, top: 7, width: 34, height: 49, borderLeft: "7px solid #3cd6a3", borderTop: "7px solid #3cd6a3", borderBottom: "7px solid #3cd6a3", borderRadius: "18px 0 0 18px" }} />
    <div style={{ position: "absolute", right: 2, top: 2, width: 15, height: 15, background: "#3cd6a3", transform: "rotate(45deg)", borderRadius: 3 }} />
  </div>
);

/** Default branded link preview for pages without a dedicated card. */
export default async function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", position: "relative", overflow: "hidden", background: "#0d1310", color: "#eef3f0", padding: "66px 78px" }}>
      <div style={{ position: "absolute", width: 520, height: 520, border: "42px solid rgba(60,214,163,.12)", borderRadius: "50%", right: -180, top: -210 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}><Mark /><div style={{ fontSize: 38, fontWeight: 760, letterSpacing: -1.3 }}>Providia</div></div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 980 }}>
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 2.2, color: "#3cd6a3", fontWeight: 750 }}>ONE WORLD. YOUR PATH.</div>
        <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.03, letterSpacing: -3 }}>Opportunities that fit you. Wherever you’re starting from.</div>
        <div style={{ fontSize: 27, color: "#b7c1bb", lineHeight: 1.35 }}>Verified scholarships, funding and career opportunities — with the source and the reasons visible.</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, color: "#3cd6a3", fontSize: 25, fontWeight: 650 }}>
        <div style={{ width: 410, height: 4, borderRadius: 999, background: "#3cd6a3" }} /> providia.app
      </div>
    </div>,
    size,
  );
}
