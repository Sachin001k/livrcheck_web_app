import { ImageResponse } from "next/og";

// The picture shown when a LivrCheck link is shared (WhatsApp, Facebook, X…).
export const alt = "LivrCheck — free 2-minute liver health check";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          padding: "72px 80px", background: "linear-gradient(135deg, #1f5e55 0%, #2e7d6b 55%, #5fa79a 100%)", color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: "rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 800 }}>L</div>
          <div style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1 }}>LivrCheck</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.08, letterSpacing: -2, maxWidth: 980 }}>
            Is your liver healthy? Find out in 2 minutes.
          </div>
          <div style={{ fontSize: 30, opacity: 0.92, maxWidth: 960 }}>
            Free fatty liver screening, daily healthy habits and a liver guide for Indian families.
          </div>
        </div>
        <div style={{ display: "flex", gap: 14, fontSize: 24, fontWeight: 700 }}>
          {["100% free", "9 Indian languages", "No blood report needed"].map((s) => (
            <div key={s} style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: "rgba(255,255,255,0.16)" }}>{s}</div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
