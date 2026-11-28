import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import "./globals.css";

const themeBootScript = `try{var key="storm-giff-theme:v1";var saved=localStorage.getItem(key);var theme=saved==="light"||saved==="dark"?saved:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme}catch(e){}`;

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const previewImage = `${protocol}://${host}/opengraph-image`;

  return {
    title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
    description: "Plan each shift, share the running order with the crew and see how much work is complete.",
    openGraph: {
      title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
      description: "Plan each shift, share the running order with the crew and see how much work is complete.",
      type: "website",
      images: [{ url: previewImage, width: 1200, height: 630, alt: "STORM GIFF team progress board" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "STORM GIFF — Site tasks. Clear owners. Nothing forgotten.",
      description: "Plan each shift, share the running order with the crew and see how much work is complete.",
      images: [previewImage],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ac1f23",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <body>
        <Script id="storm-giff-theme" strategy="beforeInteractive">{themeBootScript}</Script>
        {children}
      </body>
    </html>
  );
}
