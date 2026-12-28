import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppSetup } from "@/components/install-app";
import { themeScript } from "@/components/theme";
import { JsonLd } from "@/components/json-ld";
import { SessionProvider } from "@/lib/session";
import { KEYWORDS, SITE_URL } from "@/lib/site";
import "./globals.css";

// Fonts ship with the app (app/fonts), so nothing is fetched from Google at build or run time.
const fraunces = localFont({ src: "./fonts/fraunces-latin-wght-italic.woff2", style: "italic", weight: "100 900", variable: "--font-fraunces", display: "swap" });
const josefin = localFont({ src: "./fonts/josefin-sans-latin-wght-normal.woff2", weight: "100 700", variable: "--font-josefin", display: "swap" });
const roboto = localFont({ src: "./fonts/roboto-latin-wght-normal.woff2", weight: "100 900", variable: "--font-roboto", display: "swap" });

const DESCRIPTION =
  "Mirror is the home of fashion, culture and style: share your looks, get discovered as a model or creative, join communities for every style and shop the best fashion stores across Nigeria.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Mirror: fashion, models, designers and stores", template: "%s · Mirror" },
  description: DESCRIPTION,
  keywords: KEYWORDS,
  category: "fashion",
  openGraph: {
    type: "website", siteName: "Mirror", locale: "en_NG", url: "/",
    title: "Mirror: fashion, models, designers and stores", description: DESCRIPTION,
    images: [{ url: "/brand/og-image.png", width: 1200, height: 630, alt: "Mirror" }],
  },
  twitter: { card: "summary_large_image", title: "Mirror: fashion, models, designers and stores", description: DESCRIPTION, images: ["/brand/og-image.png"] },
  // Google Search Console: paste the code from its "HTML tag" option into Vercel as NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION.
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : undefined,
  applicationName: "Mirror",
  appleWebApp: { capable: true, title: "Mirror", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  // Colour of the phone's browser bar: Mirror navy in both themes.
  themeColor: "#0d2745",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the theme script may set data-theme before React loads.
    <html lang="en" suppressHydrationWarning className={`${fraunces.variable} ${josefin.variable} ${roboto.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <JsonLd data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "Mirror", url: SITE_URL, logo: `${SITE_URL}/icons/icon-512.png`, description: DESCRIPTION },
            { "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: "Mirror", url: SITE_URL, publisher: { "@id": `${SITE_URL}/#org` }, inLanguage: "en-NG" },
          ],
        }} />
        <AppSetup />
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
