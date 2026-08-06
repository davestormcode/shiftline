import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Bebas_Neue, Inter, Manrope } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const bebasNeue = Bebas_Neue({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-bebas-neue",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const previewImage = `${protocol}://${host}/opengraph-image`;

  return {
    title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
    description: "Private GIFF task boards for priorities, assignees, team initials and live progress.",
    openGraph: {
      title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
      description: "A private GIFF task board that keeps the whole team clear and accountable.",
      type: "website",
      images: [{ url: previewImage, width: 1200, height: 630, alt: "STORM GIFF team progress board" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
      description: "A private GIFF task board that keeps the whole team clear and accountable.",
      images: [previewImage],
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#141414",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${bebasNeue.variable} ${manrope.variable}`}>
      <body>{children}</body>
    </html>
  );
}
