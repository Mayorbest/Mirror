import Link from "next/link";
import { Logo } from "@/components/logo";
import { CONTACT_EMAIL, LAST_UPDATED } from "@/lib/legal";

const pages = [
  ["/terms", "Terms"],
  ["/guidelines", "Community Guidelines"],
  ["/privacy", "Privacy Policy"],
  ["/delete-account", "Delete your account"],
];

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-navy text-on-navy">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/" aria-label="Mirror home"><Logo /></Link>
          <Link href="/signup" className="rounded-full bg-gold px-4 py-2 text-xs font-bold text-on-gold">JOIN MIRROR</Link>
        </div>
      </header>
      <nav aria-label="Legal" className="border-b border-stroke bg-card">
        <div className="mx-auto flex max-w-3xl gap-5 overflow-x-auto px-5 text-sm">
          {pages.map(([href, label]) => <Link key={href} href={href} className="shrink-0 py-3 text-muted hover:text-ink">{label}</Link>)}
        </div>
      </nav>
      <main className="mx-auto max-w-3xl px-5 py-8 md:py-12">
        <p className="mb-6 rounded-[10px] border border-gold/40 bg-gold-tint px-4 py-3 text-sm">
          <b>Draft, under legal review.</b> This page explains how Mirror works today in plain language. Our lawyers are reviewing it, and we&apos;ll tell members about any changes.
        </p>
        <article className="legal">{children}</article>
        <p className="mt-10 border-t border-stroke pt-6 text-sm text-muted">
          Last updated {LAST_UPDATED}.{" "}
          {CONTACT_EMAIL ? <>Questions? Email <a href={`mailto:${CONTACT_EMAIL}`} className="text-gold-text underline">{CONTACT_EMAIL}</a>.</> : "Questions? Use the contact email on this page once it's added."}
        </p>
      </main>
    </div>
  );
}
