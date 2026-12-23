import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppSetup } from "@/components/install-app";
import { themeScript } from "@/components/theme";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

// Fonts ship with the app (app/fonts), so nothing is fetched from Google at build or run time.
const fraunces = localFont({ src: "./fonts/fraunces-latin-wght-italic.woff2", style: "italic", weight: "100 900", variable: "--font-fraunces", display: "swap" });
const josefin = localFont({ src: "./fonts/josefin-sans-latin-wght-normal.woff2", weight: "100 700", variable: "--font-josefin", display: "swap" });
const roboto = localFont({ src: "./fonts/roboto-latin-wght-normal.woff2", weight: "100 900", variable: "--font-roboto", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Mirror", template: "%s · Mirror" },
  description: "Fashion, culture and lifestyle: communities, creators and independent designers.",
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
        <AppSetup />
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
