import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { siteDescription, siteName, siteUrl } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "LivrCheck — liver health check", template: "%s · LivrCheck" },
  description: siteDescription,
  applicationName: siteName,
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.png", apple: "/icons/Icon-192.png" },
  openGraph: { siteName, type: "website", locale: "en_IN", description: siteDescription },
  twitter: { card: "summary_large_image" },
  // Google Search Console "HTML tag" verification (only the content="…" value).
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1f5e55",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
