"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Logo, LogoMark } from "@/components/logo";
import { useSession } from "@/lib/session";
import { landingImages, type LandingImage } from "./landing-images";

const communities = [
  { slug: "native-fashion", name: "Native Fashion", line: "Aso-oke, adire, kente, ankara" },
  { slug: "streetwear", name: "Streetwear", line: "Sneakers, drops and fits" },
  { slug: "culture-heritage", name: "Culture & Heritage", line: "Festivals, landmarks, crafts" },
  { slug: "tailoring-club", name: "Tailoring Club", line: "Tailors, fabrics, fittings" },
  { slug: "beauty-hair", name: "Beauty & Hair", line: "Makeup, braids, barbering" },
  { slug: "high-school-fashion", name: "High School Fashion", line: "Uniform hacks and prom looks" },
];

const pillars = [
  {
    tag: "Live now",
    title: "Community",
    body: "Post looks, ask questions in the open and join communities for every style and culture. Every conversation is public, so it helps the next person too.",
  },
  {
    tag: "Coming soon",
    title: "Storefronts",
    body: "Independent designers and brands sell straight from their profiles, with timed drops and payment held safely until your order arrives.",
  },
  {
    tag: "Coming soon",
    title: "Creative services",
    body: "Hire stylists, photographers, designers and tailors. You pay into escrow, and they're paid when the work is done.",
  },
];

const safety = [
  ["13+ with teen accounts", "Under-18s join with a parent or guardian's approval, and adults-only communities stay hidden from them."],
  ["No private messages", "Questions and feedback happen in public comments. Buyers and sellers talk only inside an order."],
  ["Report and block", "Every post, comment and profile can be reported. Repeat rule-breakers are removed."],
];

const cultureFallback = ["from-[#0d2745] to-[#1a3a5e]", "from-[#c18b2c] to-[#e0b862]", "from-[#6b4a3a] to-[#b86a44]", "from-[#6b7d5a] to-[#c4a872]", "from-[#1a3a5e] to-[#4a6278]", "from-[#8b6e4e] to-[#c18b2c]"];

/** A photo from landing-images.ts, or a brand gradient while none is set. */
function Photo({ image, gradient, className }: { image: LandingImage; gradient: string; className: string }) {
  if (!image) return <div aria-hidden="true" className={`${className} bg-gradient-to-br ${gradient}`} />;
  return (
    <div className={`${className} relative overflow-hidden bg-navy`}>
      <Image src={image.src} alt={image.alt} fill sizes="(max-width: 768px) 80vw, 400px" className="object-cover" />
    </div>
  );
}

export default function LandingPage() {
  const { user } = useSession();
  const router = useRouter();

  // Signed-in people go straight to their feed.
  useEffect(() => {
    if (user) router.replace("/home");
  }, [user, router]);

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* Top bar */}
      <header className="sticky top-0 z-30 bg-navy text-on-navy">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-4">
          <Link href="/" aria-label="Mirror home"><Logo /></Link>
          <nav aria-label="Main" className="hidden gap-6 text-sm text-on-navy-muted md:flex">
            <Link href="/explore" className="hover:text-on-navy">Explore</Link>
            <Link href="/communities" className="hover:text-on-navy">Communities</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className="hidden min-h-10 items-center rounded-full px-4 text-sm font-medium sm:inline-flex">Sign in</Link>
            <Link href="/signup" className="inline-flex min-h-10 items-center rounded-full bg-gold px-5 text-xs font-bold tracking-wide text-on-gold">JOIN MIRROR</Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-navy text-on-navy">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-12 px-5 pt-14 pb-20 md:pt-20 md:pb-28">
          <div className="min-w-0 flex-[1_1_420px]">
            <p className="text-[11px] tracking-[0.25em] text-gold uppercase">Fashion · Culture · Lifestyle</p>
            <h1 className="mt-4 font-heading text-4xl leading-[1.1] font-semibold md:text-6xl">
              Where the work of independent designers finds the people who&apos;ll wear it.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-7 text-on-navy-muted">
              Share your looks, join communities for every style and culture, and discover the makers behind them. All in one place, made in Lagos for the world.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-gold px-7 text-sm font-bold tracking-wide text-on-gold">JOIN MIRROR, IT&apos;S FREE</Link>
              <Link href="/explore" className="inline-flex min-h-12 items-center rounded-full border border-white/30 px-7 text-sm font-bold tracking-wide">BROWSE FIRST</Link>
            </div>
            <p className="mt-4 text-sm text-on-navy-muted">No account needed to look around.</p>
          </div>

          {/* A preview of the feed, drawn in CSS */}
          <div className="relative mx-auto h-[420px] w-full max-w-[380px] flex-[0_1_380px]">
            <div className="absolute top-6 left-0 w-[78%] rotate-[-4deg] rounded-2xl bg-white/10 p-3 backdrop-blur">
              <Photo image={landingImages.heroBack} gradient="from-[#2a4a6e] to-[#0d2745]" className="aspect-[4/5] rounded-xl" />
              <div className="mt-3 h-2.5 w-2/3 rounded bg-white/30" />
              <div className="mt-2 h-2.5 w-1/3 rounded bg-white/20" />
            </div>
            <div className="absolute right-0 bottom-0 w-[72%] rotate-[3deg] rounded-2xl bg-card p-4 text-ink shadow-2xl">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gold-tint text-xs font-semibold text-gold-text">AH</span>
                <div className="text-xs leading-4">
                  <p className="font-semibold">Adire House</p>
                  <p className="text-muted">in Native Fashion</p>
                </div>
              </div>
              <Photo image={landingImages.heroMain} gradient="from-[#c18b2c] to-[#8a5f17]" className="mt-3 aspect-[4/3] rounded-lg" />
              <p className="mt-3 text-sm leading-5">Indigo adire two-piece for owambe season. Hand-dyed in Abeokuta.</p>
              <div className="mt-2 flex gap-4 text-xs text-muted"><span>412 likes</span><span>58 comments</span></div>
            </div>
            <div className="absolute top-0 right-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gold text-on-gold shadow-lg">
              <LogoMark size={30} />
            </div>
          </div>
        </div>
      </section>

      {/* Three in one */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <p className="text-[11px] tracking-[0.25em] text-gold-text uppercase">One app</p>
        <h2 className="mt-3 max-w-2xl font-heading text-3xl font-semibold text-heading md:text-4xl">Talk about it, shop it, hire for it.</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {pillars.map((p) => (
            <div key={p.title} className="rounded-card border border-stroke bg-card p-6">
              <span className={`inline-block rounded px-2 py-1 text-[11px] font-bold tracking-wide ${p.tag === "Live now" ? "bg-navy text-white" : "bg-gold-tint text-gold-text"}`}>
                {p.tag.toUpperCase()}
              </span>
              <h3 className="mt-4 font-heading text-xl font-semibold text-heading">{p.title}</h3>
              <p className="mt-2 text-[15px] leading-6 text-muted">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Communities */}
      <section className="border-y border-stroke bg-card">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] tracking-[0.25em] text-gold-text uppercase">Communities</p>
              <h2 className="mt-3 font-heading text-3xl font-semibold text-heading md:text-4xl">Find your people.</h2>
            </div>
            <Link href="/communities" className="text-sm font-medium text-gold-text hover:underline">See all communities →</Link>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {communities.map((c) => (
              <Link key={c.slug} href={`/c/${c.slug}`} className="group flex items-center gap-4 rounded-card border border-stroke p-5 hover:border-gold">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy font-heading font-semibold text-gold">
                  {c.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block font-heading text-lg font-semibold text-heading group-hover:underline">{c.name}</span>
                  <span className="block text-sm text-muted">{c.line}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Culture */}
      <section className="mx-auto flex max-w-6xl flex-wrap items-center gap-10 px-5 py-20">
        <div className="flex-[1_1_380px]">
          <p className="text-[11px] tracking-[0.25em] text-gold-text uppercase">Culture & heritage</p>
          <h2 className="mt-3 font-heading text-3xl font-semibold text-heading md:text-4xl">More than clothes.</h2>
          <p className="mt-4 max-w-xl text-[17px] leading-7 text-muted">
            Festivals, landmarks, crafts, food and music sit right next to fashion on Mirror. Share the Olumo Rock sunrise, the dyers at Itoku market or your grandmother&apos;s aso-oke, and the stories behind them.
          </p>
        </div>
        <div className="grid flex-[1_1_380px] grid-cols-3 gap-3">
          {cultureFallback.map((g, i) => (
            <Photo key={g} image={landingImages.culture[i] ?? null} gradient={g} className="aspect-square rounded-xl" />
          ))}
        </div>
      </section>

      {/* Safety */}
      <section className="bg-navy text-on-navy">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <p className="text-[11px] tracking-[0.25em] text-gold uppercase">Safe by design</p>
          <h2 className="mt-3 max-w-2xl font-heading text-3xl font-semibold md:text-4xl">Open conversation, without the creeps.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {safety.map(([title, body]) => (
              <div key={title} className="rounded-card border border-white/15 bg-white/5 p-6">
                <h3 className="font-heading text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-on-navy-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final call */}
      <section className="mx-auto max-w-6xl px-5 py-20 text-center">
        <h2 className="mx-auto max-w-2xl font-heading text-3xl font-semibold text-heading md:text-4xl">Your style has a home.</h2>
        <p className="mt-3 text-muted">Free to join. Ages 13 and up.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-gold px-7 text-sm font-bold tracking-wide text-on-gold">CREATE YOUR ACCOUNT</Link>
          <Link href="/login" className="inline-flex min-h-12 items-center rounded-full border border-stroke bg-field px-7 text-sm font-bold tracking-wide text-ink">SIGN IN</Link>
        </div>
      </section>

      <footer className="border-t border-stroke">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <span className="text-heading"><Logo /></span>
          <nav aria-label="Footer" className="flex flex-wrap gap-5">
            <Link href="/explore" className="hover:text-ink">Explore</Link>
            <Link href="/communities" className="hover:text-ink">Communities</Link>
            <Link href="/signup" className="hover:text-ink">Join</Link>
          </nav>
          <span>© 2026 Mirror. Made in Lagos.</span>
        </div>
      </footer>
    </div>
  );
}
