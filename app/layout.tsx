import type { Metadata, Viewport } from "next";
import "./globals.css";

// The middleware creates a fresh CSP nonce per request. Cached HTML would
// carry a different nonce and prevent the browser from loading the app.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inkweft",
  description: "Inkweft — 面向长篇小说写作的 AI 辅助工作台",
  applicationName: "Inkweft",
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Background matches --color-background (#f7f1e6); keeps Safari status bar
  // and Android Chrome top chrome aligned with the page.
  themeColor: "#f7f1e6",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
