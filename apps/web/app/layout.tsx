import type { Metadata } from "next";
import { Fraunces, Josefin_Sans, Roboto } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], style: ["italic"], weight: ["500"], variable: "--font-fraunces" });
const josefin = Josefin_Sans({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-josefin" });
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-roboto" });

export const metadata: Metadata = {
  title: { default: "Mirror", template: "%s · Mirror" },
  description: "Fashion, culture and lifestyle: communities, creators and independent designers.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${josefin.variable} ${roboto.variable}`}>
      <body className="min-h-screen antialiased">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
