import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), "public/storm-logo.svg"), "utf8");
  const logoData = `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#ffffff",
          color: "#141414",
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
        <div
          style={{
            height: 144,
            padding: "37px 58px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#141414",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              style={{
                width: 185,
                height: 44,
                backgroundImage: `url(${logoData})`,
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center",
                backgroundSize: "contain",
              }}
            />
            <span style={{ width: 1, height: 34, margin: "0 19px", background: "#5b5b5b" }} />
            <span style={{ color: "white", fontSize: 17, fontWeight: 700, letterSpacing: 5 }}>GIFF</span>
          </div>
          <span style={{ color: "#c9c9c9", fontSize: 16, fontWeight: 300 }}>
            Site operations, finished properly.
          </span>
        </div>

        <div style={{ padding: "55px 60px 48px", display: "flex", flex: 1, flexDirection: "column" }}>
          <span style={{ width: 78, height: 6, display: "flex", background: "#c40014" }} />
          <span style={{ marginTop: 20, color: "#c40014", fontSize: 15, fontWeight: 800, letterSpacing: 3 }}>
            STORM EVENT OPERATIONS
          </span>
          <span style={{ maxWidth: 940, marginTop: 14, fontSize: 67, fontWeight: 700, letterSpacing: -3.8, lineHeight: 0.95 }}>
            Site tasks. Clear owners. Nothing forgotten.
          </span>

          <div style={{ marginTop: "auto", display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
            <span style={{ color: "#626368", fontSize: 19, fontWeight: 400 }}>
              Private GIFF links · priority-first tasks · clear ownership
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
              <span style={{ width: 48, height: 5, display: "flex", background: "#c40014" }} />
              <span style={{ color: "#141414", fontSize: 15, fontWeight: 800, letterSpacing: 2 }}>STORM GIFF</span>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
