import { ImageResponse } from "next/og";

export const alt = "RoadMan Delivery — Local finds, clear delivery";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#0c3328",
          color: "#f7f8f4",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              background: "#f3c969",
              color: "#0c3328",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 38,
              fontWeight: 900,
            }}
          >
            R
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 32, fontWeight: 900 }}>RoadMan</span>
            <span style={{ fontSize: 16, letterSpacing: 5, color: "#a7bbb0" }}>DELIVERY</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 900 }}>
          <span style={{ fontSize: 22, color: "#f3c969", fontWeight: 800, letterSpacing: 3 }}>
            ACCRA&apos;S LOCAL MARKETPLACE
          </span>
          <span style={{ fontSize: 82, lineHeight: 1.02, letterSpacing: -4, fontWeight: 900, marginTop: 20 }}>
            Local finds.
            <br />
            Clear delivery.
          </span>
          <span style={{ fontSize: 24, color: "#b7c8be", marginTop: 26 }}>
            Food · Pharmacy · Local store · Auto care
          </span>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {["Live order status", "Cash on delivery", "Built for local life"].map((item) => (
            <div
              key={item}
              style={{
                border: "1px solid #395c4d",
                borderRadius: 999,
                padding: "12px 22px",
                fontSize: 18,
                color: "#dce7e0",
              }}
            >
              {item}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}

export default OpenGraphImage;
