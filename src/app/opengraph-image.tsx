import { ImageResponse } from "next/og";

export const alt = "Providia: scholarships that fit you, checked against official pages";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Default link preview (WhatsApp, X, LinkedIn, Facebook) for every page without its own. */
export default async function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0d1310", color: "#eef3f0", padding: "72px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: "#3cd6a3", display: "flex", alignItems: "center", justifyContent: "center", color: "#0d1310", fontSize: 34, fontWeight: 800 }}>P</div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>Providia</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2.5, maxWidth: 980 }}>Scholarships that fit you.</div>
          <div style={{ fontSize: 32, color: "#a7b3ad", maxWidth: 940, lineHeight: 1.35 }}>Open scholarships and funding for students worldwide, checked against official pages. Never pay to apply.</div>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#3cd6a3", fontWeight: 600 }}>providia.app</div>
      </div>
    ),
    size,
  );
}
