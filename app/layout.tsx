import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Oswald } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { StatusBar } from "@/components/layout/StatusBar";

// Display / body / mono, self-hosted by next/font at build time — no
// runtime font CDN, so the CSP (font-src 'self') still holds.
const oswald = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-oswald",
});
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains-mono",
});

const SITE_URL = "https://neoe-404.github.io/valorant-sensitivity-finder/";
const TITLE = "Valorant Sensitivity Finder · 无畏契约灵敏度测试器";
const DESCRIPTION =
  "通过你自己的鼠标测试数据寻找最适合你的 VALORANT 灵敏度 — 不是复制职业选手参数。";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  icons: {
    // Absolute URL: Next emits a root-relative "/favicon.svg" for a
    // relative path, which would miss the GitHub Pages basePath.
    icon: `${SITE_URL}favicon.svg`,
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "Valorant Sensitivity Finder",
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
};

// Content-Security-Policy, delivered as a <meta> tag because this site is a
// static export hosted on GitHub Pages, which cannot set response headers.
// The app loads no external resources (no fonts, CDNs, analytics or APIs —
// the favicon is an absolute URL on this same origin), so default-src 'self'
// covers everything and object/frame/form targets are denied outright.
//
// Two deliberate weakenings, both forced by how Next.js renders:
//  - script-src 'unsafe-inline': the static export emits inline
//    `self.__next_f.push(...)` RSC-payload scripts on every page; without
//    'unsafe-inline' the app does not hydrate. A nonce-based policy is not
//    possible for a static export (no server to mint per-response nonces).
//  - style-src 'unsafe-inline': the <noscript> fallback below is an inline
//    <style> block and the pages use inline style="" attributes.
// A header-based policy could additionally set frame-ancestors, but that
// directive is ignored in <meta> tags, so clickjacking protection via
// frame-ancestors is a known gap on this host. If the site ever moves to a
// host that can set headers, move this policy there, add
// frame-ancestors 'none', and drop 'unsafe-inline' in favour of nonces.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${oswald.variable} ${inter.variable} ${jetbrainsMono.variable}`}>
      <head>
        <meta httpEquiv="Content-Security-Policy" content={CONTENT_SECURITY_POLICY} />
      </head>
      <body>
        <noscript>
          <style>{`.reveal, .reveal-fade { opacity: 1 !important; animation: none !important; }`}</style>
        </noscript>
        <Navbar />
        {children}
        <StatusBar />
      </body>
    </html>
  );
}
