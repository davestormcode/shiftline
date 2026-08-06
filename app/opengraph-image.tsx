import { ImageResponse } from "next/og";

export const alt = "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          overflow: "hidden",
          padding: "52px 64px 44px",
          background: "linear-gradient(135deg, #2b1013 0%, #141414 38%, #141414 100%)",
          color: "#ffffff",
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
        <div
          style={{
            width: 430,
            height: 430,
            position: "absolute",
            right: -150,
            top: -170,
            border: "72px solid #a20c13",
            borderRadius: 999,
            opacity: 0.9,
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <span
              style={{
                color: "#c40014",
                fontSize: 46,
                fontWeight: 800,
                letterSpacing: 1.5,
                lineHeight: 1,
              }}
            >
              STORM
            </span>
            <span
              style={{
                width: 2,
                height: 39,
                margin: "0 22px",
                background: "rgba(255,255,255,.28)",
              }}
            />
            <span style={{ fontSize: 23, fontWeight: 700, letterSpacing: 6 }}>GIFF</span>
          </div>
          <span
            style={{
              marginRight: 60,
              color: "rgba(255,255,255,.56)",
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: 2.6,
            }}
          >
            STORM EVENT OPERATIONS
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 66, position: "relative" }}>
          <span
            style={{
              maxWidth: 930,
              fontSize: 76,
              fontWeight: 300,
              letterSpacing: -4.2,
              lineHeight: 0.95,
            }}
          >
            Site tasks. Clear owners.
          </span>
          <span
            style={{
              maxWidth: 930,
              marginTop: 6,
              fontSize: 76,
              fontWeight: 300,
              letterSpacing: -4.2,
              lineHeight: 0.95,
            }}
          >
            Nothing forgotten.
          </span>
          <span
            style={{
              marginTop: 24,
              color: "rgba(255,255,255,.66)",
              fontSize: 22,
              fontWeight: 400,
              letterSpacing: -0.5,
            }}
          >
            Private GIFF links · priority-first tasks · clear ownership
          </span>
        </div>

        <div
          style={{
            width: 1072,
            minHeight: 98,
            marginTop: "auto",
            padding: "19px 25px 18px",
            display: "flex",
            flexDirection: "column",
            position: "relative",
            background: "#212121",
            borderTop: "5px solid #c40014",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              style={{
                color: "rgba(255,255,255,.62)",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 2.1,
              }}
            >
              TEAM PROGRESS
            </span>
            <span style={{ color: "#62dc83", fontSize: 25, fontWeight: 700 }}>76%</span>
          </div>
          <div
            style={{
              width: "100%",
              height: 11,
              marginTop: 12,
              display: "flex",
              overflow: "hidden",
              borderRadius: 999,
              background: "rgba(255,255,255,.14)",
            }}
          >
            <span style={{ width: "76%", height: "100%", background: "#26a65b", borderRadius: 999 }} />
          </div>
        </div>
      </div>
    ),
    size,
  );
}
