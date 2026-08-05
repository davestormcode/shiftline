import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const previewImage = `${protocol}://${host}/og.png`;

  return {
    title: "Shiftline — One shift. One team. All done.",
    description: "A shared event shift board for jobs, details, team initials and live progress.",
    openGraph: {
      title: "Shiftline — One shift. One team. All done.",
      description: "A shared event shift board that gets the whole team over the line.",
      type: "website",
      images: [{ url: previewImage, width: 1731, height: 909, alt: "Shiftline team progress board" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Shiftline — One shift. One team. All done.",
      description: "A shared event shift board that gets the whole team over the line.",
      images: [previewImage],
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#f4f1e8",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
