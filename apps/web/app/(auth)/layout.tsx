import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-wrap">
      <section className="flex min-w-0 flex-[1_1_420px] flex-col gap-10 bg-bg px-6 py-8 md:px-12">
        <Link href="/" className="text-heading"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">{children}</div>
        <p className="text-center text-xs text-muted">© 2026 Mirror</p>
      </section>
      <aside className="hidden flex-[1_1_420px] flex-col justify-end bg-navy p-12 text-on-navy lg:flex">
        <p className="text-[11px] tracking-[0.2em] text-gold">— A SPACE FOR MAKERS</p>
        <p className="mt-3 max-w-lg font-heading text-3xl leading-snug">
          &ldquo;Where the work of independent designers finds the people who&apos;ll wear it.&rdquo;
        </p>
        <p className="mt-3 text-xs tracking-wide text-on-navy-muted">MIRROR, EST. 2026</p>
      </aside>
    </div>
  );
}
