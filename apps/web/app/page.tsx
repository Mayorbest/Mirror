"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { Logo } from "@/components/logo";
import { coverGradient } from "@/lib/api";
import { useSession } from "@/lib/session";
import { landingImages, type LandingImage } from "./landing-images";

const heroTags = ["Native Fashion", "Streetwear", "Tailoring Club", "Beauty & Hair", "Culture & Heritage", "High School Fashion"];
// Grid placement of the six hero tiles: tall, small, tall / small-tall, small, small.
const heroPlace = [
  "col-start-1 row-start-1 row-span-2",
  "col-start-2 row-start-1",
  "col-start-3 row-start-1 row-span-2",
  "col-start-2 row-start-2 row-span-2",
  "col-start-1 row-start-3",
  "col-start-3 row-start-3",
];
const heroDelay = ["0s", "0.5s", "1s", "0.3s", "0.8s", "1.2s"];

const communities = [
  { slug: "native-fashion", name: "Native Fashion", line: "Aso-oke, adire, kente, ankara" },
  { slug: "streetwear", name: "Streetwear", line: "Sneakers, drops and fits" },
  { slug: "tailoring-club", name: "Tailoring Club", line: "Tailors, fabrics, fittings" },
  { slug: "beauty-hair", name: "Beauty & Hair", line: "Makeup, braids, barbering" },
  { slug: "culture-heritage", name: "Culture & Heritage", line: "Festivals, landmarks, crafts" },
  { slug: "high-school-fashion", name: "High School Fashion", line: "Uniform hacks and prom looks" },
];

const facts = [
  { big: "8%", label: "Seller fee", note: "5% for founding sellers for 6 months" },
  { big: "0", label: "Private DMs", note: "Questions happen in public comments" },
  { big: "13+", label: "Age checked", note: "Teens join with a guardian's approval" },
  { big: "48 hrs", label: "Buyer protection", note: "Money is held until you confirm your order" },
];

const faqs = [
  { q: "Is Mirror free to use?", a: "Yes. Joining, posting and shopping are free. When stores open, sellers pay 8% on each sale (5% for founding sellers in their first 6 months). Buyers paying from abroad pay a small 3% fee. No monthly or listing fees." },
  { q: "Who can sell on Mirror?", a: "Independent designers, tailors, makers and small fashion brands. Stores are live: open yours from the menu, list your pieces and build your following. Founding sellers pay just 5% for their first 6 months." },
  { q: "How do payments and delivery work?", a: "You pay through Mirror and we hold the money safely. You get a 6-digit delivery code and give it to the rider only once the parcel is in your hands. Then you have 48 hours to check it and raise a problem. If all is well, the seller is paid." },
  { q: "Why are there no direct messages?", a: "To keep Mirror safe, especially for younger members. Questions about a look or a product go in the public comments, which helps the next person too. Buyers and sellers can talk privately only inside an order." },
  { q: "Can teenagers join?", a: "Yes, from age 13. Under-18s need a parent or guardian to approve their account by email, and adults-only communities are hidden from them." },
  { q: "Can models and creatives get discovered on Mirror?", a: "Yes. Post your looks, shoots and portfolio, tag them with topics like #models or #castingcall, and turn on \"Open for commissions\" on your profile. Designers, stylists and stores looking for new faces can find you through search and topics." },
  { q: "Where can I find good fashion stores in Nigeria?", a: "In Mirror's Shop. Independent designers, tailors and fashion brands from across Nigeria sell there, with safe payment and a delivery code that protects you. Look for the green tick for stores Mirror has checked." },
  { q: "What are communities?", a: "Spaces for every style and culture: Native Fashion, Streetwear, Tailoring Club, Beauty & Hair and more. Some are open to all; some are private and need approval to join. Anyone can start one." },
];

/** A photo with a brand-colour block behind it, shown if the photo can't load. */
function Photo({ image, seed, className = "", style, children }: { image?: LandingImage; seed: string; className?: string; style?: React.CSSProperties; children?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A photo can fail before the page's scripts start, so check once they do.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: coverGradient(seed), ...style }}>
      {image && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={image.src} alt={image.alt} loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      )}
      {children}
    </div>
  );
}

function Eyebrow({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  return <p className={`mb-3 text-[11px] font-bold tracking-[0.22em] uppercase ${light ? "text-gold" : "text-gold-text"}`}>{children}</p>;
}

function ArrowRight() {
  return <Icon d="M5 12h14M13 6l6 6-6 6" size={14} />;
}

export default function LandingPage() {
  const { user } = useSession();
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(0);

  // Signed-in people go straight to their feed.
  useEffect(() => {
    if (user) router.replace("/home");
  }, [user, router]);

  // Solid nav after scrolling, and sections that slide in as they appear.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add("in")),
      { threshold: 0.12 },
    );
    root.current?.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  return (
    <div ref={root} className="min-h-screen overflow-x-hidden bg-card text-ink">
      {/* ------------------------------------------------ nav */}
      <header className={`fixed inset-x-0 top-0 z-40 transition-all duration-300 ${scrolled ? "border-b border-stroke bg-card/90 py-3 backdrop-blur-lg" : "py-4"}`}>
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-5 md:px-8">
          <Link href="/" aria-label="Mirror home" className={scrolled ? "text-heading" : "text-white"}><Logo /></Link>
          <nav aria-label="Sections" className={`hidden flex-1 justify-center gap-7 text-[13.5px] font-medium lg:flex ${scrolled ? "text-muted" : "text-white/75"}`}>
            {[["#about", "About"], ["#who", "Who it's for"], ["#how", "How it works"], ["#communities", "Communities"], ["#faq", "FAQ"]].map(([href, label]) => (
              <a key={href} href={href} className={scrolled ? "hover:text-gold-text" : "hover:text-white"}>{label}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className={`hidden min-h-10 items-center rounded-full px-4 text-[13.5px] font-semibold sm:inline-flex ${scrolled ? "text-heading hover:bg-bg" : "text-white hover:bg-white/10"}`}>Sign in</Link>
            <Link href="/signup" className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-gold px-5 text-[13px] font-bold text-on-gold transition hover:-translate-y-px hover:brightness-95">
              Get started <ArrowRight />
            </Link>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------ hero */}
      <section className="relative flex min-h-screen items-center overflow-hidden bg-[linear-gradient(135deg,#0d2745_0%,#1a3a5e_100%)] px-5 pt-28 pb-24 text-white md:px-8 md:pt-36">
        <div aria-hidden="true" className="drift-a pointer-events-none absolute -top-[10%] -right-[10%] h-[700px] w-[700px] rounded-full bg-[radial-gradient(circle,rgb(193_139_44/0.22),transparent_60%)]" />
        <div aria-hidden="true" className="drift-b pointer-events-none absolute -bottom-[20%] -left-[10%] h-[600px] w-[600px] rounded-full bg-[radial-gradient(circle,rgb(193_139_44/0.12),transparent_60%)]" />

        <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div className="reveal in min-w-0">
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3.5 py-2 text-[11px] font-bold tracking-[0.22em] text-gold uppercase">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-gold" /> Early access · Made in Lagos
            </p>
            <h1 className="font-logo text-[44px] leading-[0.98] tracking-[-0.03em] italic sm:text-6xl lg:text-[80px]">
              Where <em className="text-gold">designers</em><br />and <em className="text-gold">dressers</em> meet.
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-white/75 sm:text-lg">
              The home of fashion, culture and style. Share your looks, get discovered as a model or creative, join communities for every style, and shop the best fashion stores across Nigeria.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="shine inline-flex min-h-12 items-center gap-2 rounded-full bg-gold px-7 text-[13px] font-bold tracking-[0.08em] text-on-gold uppercase transition hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgb(193_139_44/0.35)]">
                Join Mirror, it&apos;s free <ArrowRight />
              </Link>
              <a href="#how" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-6 text-[13px] font-semibold tracking-[0.08em] uppercase backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/15">
                See how it works
              </a>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <div className="flex" aria-hidden="true">
                {["N", "S", "T", "B", "+"].map((l, i) => (
                  <span key={l} className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-navy font-logo text-[13px] text-white italic first:ml-0" style={{ background: coverGradient(l + i) }}>{l}</span>
                ))}
              </div>
              <p className="text-[13px] text-white/65"><b className="text-white">Free to join.</b> Ages 13 and up. No DMs, ever.</p>
            </div>
          </div>

          {/* bento of floating photo tiles */}
          <div className="reveal relative mx-auto aspect-square w-full max-w-[540px] lg:ml-auto lg:aspect-[1/1.15]" style={{ transitionDelay: "0.2s" }}>
            <div className="grid h-full grid-cols-3 grid-rows-3 gap-3 md:gap-3.5">
              {landingImages.hero.map((img, i) => (
                <Photo key={i} image={img} seed={heroTags[i]} className={`float-slow rounded-2xl border border-white/10 ${heroPlace[i]}`} style={{ animationDelay: heroDelay[i], animationDuration: `${6 + (i % 3) * 0.5}s` }}>
                  <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,transparent_50%,rgb(13_39_69/0.6)_100%)]" />
                  <span className="absolute bottom-2 left-2 z-10 max-w-[calc(100%-1rem)] truncate rounded bg-white/90 px-1.5 py-1 text-[8px] font-bold tracking-[0.1em] text-navy uppercase backdrop-blur sm:px-2 sm:text-[9px] sm:tracking-[0.13em]">{heroTags[i]}</span>
                </Photo>
              ))}
            </div>
            <div className="float-slow absolute top-[12%] -left-[8%] z-20 hidden items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 text-navy shadow-[0_12px_36px_rgb(0_0_0/0.18)] md:flex" style={{ animationDelay: "0.5s" }}>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#6b8aa5] text-white"><Icon d={icons.comment} size={15} /></span>
              <span className="text-[11px] leading-4"><b className="block text-xs">New comment</b><span className="text-[#8c97a8]">&ldquo;Where&apos;s the fabric from?&rdquo;</span></span>
            </div>
            <div className="float-slow absolute -right-[8%] bottom-[10%] z-20 hidden items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 text-navy shadow-[0_12px_36px_rgb(0_0_0/0.18)] md:flex" style={{ animationDelay: "1.5s" }}>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gold text-white"><Icon d={icons.hash} size={15} /></span>
              <span className="text-[11px] leading-4"><b className="block text-xs">#asoebi</b><span className="text-[#8c97a8]">Trending in Native Fashion</span></span>
            </div>
          </div>
        </div>

        <a href="#about" className="absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 text-[10px] font-bold tracking-[0.22em] text-white/50 uppercase md:flex">
          Scroll <span className="scroll-cue h-8 w-px bg-[linear-gradient(180deg,#c18b2c,transparent)]" />
        </a>
      </section>

      {/* ------------------------------------------------ about */}
      <section id="about" className="scroll-mt-20 border-b border-stroke bg-bg px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-10 md:grid-cols-2 md:gap-20">
          <Photo image={landingImages.about} seed="about" className="reveal aspect-[16/10] rounded-3xl md:aspect-[4/5]">
            <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,transparent_60%,rgb(13_39_69/0.45)_100%)]" />
            <span className="absolute bottom-6 left-6 z-10 text-white">
              <span className="block text-[10px] font-bold tracking-[0.2em] text-gold uppercase">Behind Mirror</span>
              <span className="font-logo text-[22px] italic">Built in Lagos</span>
            </span>
          </Photo>
          <div className="reveal" style={{ transitionDelay: "0.1s" }}>
            <Eyebrow>About Mirror</Eyebrow>
            <h2 className="font-logo text-[32px] leading-[1.05] tracking-[-0.02em] text-heading italic md:text-5xl">Built for the people who make, and the people who care.</h2>
            <p className="mt-5 text-base leading-relaxed text-muted">
              Mirror started with a simple frustration: there was no good home online where independent designers, tailors and makers could be discovered and followed, without shouting into feeds that don&apos;t care about fashion.
            </p>
            <blockquote className="my-7 border-l-[3px] border-gold pl-5 font-logo text-lg leading-normal text-heading italic md:text-2xl">
              So we&apos;re building one. A place where <em className="text-gold-text">the work</em> comes first, and the people who make it keep their voice.
            </blockquote>
            <p className="text-base leading-relaxed text-muted">
              From owambe aso-ebi to streetwear drops, from the tailor down the street to the brand with a waitlist, Mirror is for the culture around what we wear, and the people who wear it.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ two doors */}
      <section id="who" className="scroll-mt-20 bg-card px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="reveal mx-auto mb-12 max-w-2xl text-center">
            <Eyebrow>Who Mirror is for</Eyebrow>
            <h2 className="font-logo text-[32px] leading-[1.05] text-heading italic md:text-5xl">Two doors. One home.</h2>
            <p className="mt-4 text-[15px] text-muted md:text-[17px]">Whether you&apos;re here to dress or to design, Mirror helps you find your people and your pieces.</p>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {[
              {
                dark: false, eyebrow: "For dressers", title: "Find your style.", desc: "A feed shaped by the communities you join and the people you follow. Makers you won't find at the mall.",
                items: ["Communities for every style and culture", "Save posts to come back to", "Ask anything in public comments", "Quote and share the looks you love"],
                cta: "Join Mirror",
              },
              {
                dark: true, eyebrow: "For designers", title: "Open your studio.", desc: "Post your lookbooks, build a real audience, and sell straight from your own storefront.",
                items: ["A profile that shows off your craft", "Storefronts are live", "Founding sellers pay 5% for 6 months", "Payment held safely until delivery"],
                cta: "Claim your profile",
              },
            ].map((card, i) => (
              <div key={card.eyebrow} className={`reveal relative flex flex-col overflow-hidden rounded-3xl p-8 transition hover:-translate-y-1 hover:shadow-[0_24px_60px_rgb(13_39_69/0.1)] md:p-11 ${card.dark ? "bg-[linear-gradient(135deg,#0d2745_0%,#1a3a5e_100%)] text-white" : "border border-stroke bg-bg"}`} style={{ transitionDelay: `${0.1 + i * 0.1}s` }}>
                {card.dark && <span aria-hidden="true" className="pointer-events-none absolute -top-[30%] -right-[20%] h-[400px] w-[400px] rounded-full bg-[radial-gradient(circle,rgb(193_139_44/0.22),transparent_65%)]" />}
                <p className={`relative text-[10px] font-bold tracking-[0.22em] uppercase ${card.dark ? "text-gold" : "text-gold-text"}`}>{card.eyebrow}</p>
                <h3 className={`relative mt-3 font-logo text-[28px] leading-tight italic md:text-4xl ${card.dark ? "" : "text-heading"}`}>{card.title}</h3>
                <p className={`relative mt-4 text-[15px] leading-relaxed ${card.dark ? "text-white/75" : "text-muted"}`}>{card.desc}</p>
                <ul className="relative mt-6 mb-8 flex flex-col gap-1">
                  {card.items.map((it) => (
                    <li key={it} className={`flex items-center gap-3 py-2 text-sm ${card.dark ? "text-white/85" : "text-muted"}`}>
                      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-gold text-on-gold"><Icon d={icons.check} size={11} /></span>{it}
                    </li>
                  ))}
                </ul>
                <Link href="/signup" className={`relative mt-auto inline-flex min-h-11 items-center gap-2 self-start rounded-full px-6 text-[13px] font-bold tracking-[0.06em] uppercase transition hover:-translate-y-px ${card.dark ? "bg-gold text-on-gold" : "bg-heading text-bg"}`}>
                  {card.cta} <ArrowRight />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ how it works */}
      <section id="how" className="scroll-mt-20 border-y border-stroke bg-bg px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="reveal mx-auto mb-12 max-w-2xl text-center">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="font-logo text-[32px] leading-[1.05] text-heading italic md:text-5xl">Three steps in.</h2>
            <p className="mt-4 text-[15px] text-muted md:text-[17px]">Signing up takes a minute. The rest is just good taste.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["01", "Pick your communities", "Native Fashion, Streetwear, Tailoring Club and more. Join the ones that feel like you, and your feed fills up."],
              ["02", "Follow the makers", "Find designers, tailors and stylists whose work you love. Comment, quote, save, and tag your looks so others find them."],
              ["03", "Wear the piece", "Shop straight from makers, with your money held safely until the order reaches you."],
            ].map(([n, t, d], i) => (
              <div key={n} className="reveal rounded-[20px] border border-stroke bg-card px-7 py-9 text-center transition hover:-translate-y-1 hover:border-gold hover:shadow-[0_18px_48px_rgb(13_39_69/0.08)]" style={{ transitionDelay: `${0.1 * (i + 1)}s` }}>
                <span className="block font-logo text-5xl font-light text-gold-text italic">{n}</span>
                <h3 className="mt-4 font-logo text-[22px] text-heading italic">{t}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ communities rail */}
      <section id="communities" className="scroll-mt-20 bg-card px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="reveal mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Communities</Eyebrow>
              <h2 className="font-logo text-[32px] leading-[1.05] text-heading italic md:text-5xl">Find your people.</h2>
            </div>
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-text hover:underline">See all communities <ArrowRight /></Link>
          </div>
          <div className="reveal -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-3 md:mx-0 md:px-0" style={{ transitionDelay: "0.1s" }}>
            {communities.map((c, i) => (
              <Link key={c.slug} href={`/c/${c.slug}`} className="group w-[180px] shrink-0 snap-start sm:w-[240px]">
                <Photo image={landingImages.communities[i]} seed={c.slug} className="aspect-[3/4] rounded-2xl transition duration-300 group-hover:scale-[1.02]">
                  <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,transparent_40%,rgb(13_39_69/0.8)_100%)]" />
                  <span className="absolute inset-x-4 bottom-4 z-10 text-white">
                    <span className="block font-logo text-xs text-gold italic">No. {String(i + 1).padStart(2, "0")}</span>
                    <span className="block font-logo text-lg leading-tight italic sm:text-[22px]">{c.name}</span>
                    <span className="block text-[11px] text-white/70">{c.line}</span>
                  </span>
                </Photo>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ facts band */}
      <section className="relative overflow-hidden bg-[linear-gradient(135deg,#0d2745_0%,#1a3a5e_100%)] px-5 py-16 text-white md:px-8 md:py-20">
        <span aria-hidden="true" className="pointer-events-none absolute -top-[30%] -right-[10%] h-[500px] w-[500px] rounded-full bg-[radial-gradient(circle,rgb(193_139_44/0.2),transparent_60%)]" />
        <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-8 text-center md:grid-cols-4">
          {facts.map((f, i) => (
            <div key={f.label} className="reveal" style={{ transitionDelay: `${0.1 * (i + 1)}s` }}>
              <p className="font-logo text-[44px] leading-none tracking-[-0.02em] text-gold italic md:text-6xl">{f.big}</p>
              <p className="mt-2 text-[11px] font-bold tracking-[0.18em] text-white/80 uppercase">{f.label}</p>
              <p className="mt-1 text-xs text-white/55">{f.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ FAQ */}
      <section id="faq" className="scroll-mt-20 bg-card px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <div className="reveal lg:sticky lg:top-28 lg:self-start">
            <Eyebrow>Common questions</Eyebrow>
            <h2 className="font-logo text-[28px] leading-[1.05] text-heading italic md:text-[42px]">Things people ask.</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-muted">Still curious? Join and ask in any community. Our team reads them every day.</p>
          </div>
          <div className="reveal flex flex-col gap-3" style={{ transitionDelay: "0.1s" }}>
            {faqs.map((f, i) => {
              const isOpen = open === i;
              return (
                <div key={f.q} className={`overflow-hidden rounded-[14px] border transition ${isOpen ? "border-gold bg-card shadow-[0_8px_24px_rgb(193_139_44/0.08)]" : "border-stroke bg-bg"}`}>
                  <button onClick={() => setOpen(isOpen ? -1 : i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left md:px-6">
                    <span className="font-logo text-base leading-snug text-heading italic md:text-lg">{f.q}</span>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${isOpen ? "rotate-180 bg-gold text-on-gold" : "bg-stroke text-ink"}`}>
                      <Icon d="M6 9l6 6 6-6" size={13} />
                    </span>
                  </button>
                  <div className={`grid transition-[grid-template-rows] duration-400 ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <p className="overflow-hidden px-5 text-sm leading-relaxed text-muted md:px-6">
                      <span className="block pb-5">{f.a}</span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ final call */}
      <section className="relative overflow-hidden bg-[linear-gradient(135deg,#0d2745_0%,#1a3a5e_100%)] px-5 py-16 text-center text-white md:py-24">
        <span aria-hidden="true" className="pointer-events-none absolute -top-[40%] left-1/2 h-[700px] w-[700px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgb(193_139_44/0.22),transparent_60%)]" />
        <div className="reveal relative">
          <Eyebrow light>Your style has a home</Eyebrow>
          <h2 className="font-logo text-4xl leading-[1.05] tracking-[-0.02em] italic md:text-6xl">Step inside Mirror.</h2>
          <p className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-white/70 md:text-lg">A minute to sign up. Whether you&apos;re here to dress or to design, there&apos;s a place for you.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className="shine inline-flex min-h-12 items-center gap-2 rounded-full bg-gold px-7 text-[13px] font-bold tracking-[0.08em] text-on-gold uppercase transition hover:-translate-y-0.5">
              Get started, it&apos;s free <ArrowRight />
            </Link>
            <Link href="/login" className="inline-flex min-h-12 items-center rounded-full border border-white/15 bg-white/10 px-6 text-[13px] font-semibold tracking-[0.08em] uppercase backdrop-blur transition hover:bg-white/15">Sign in</Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ footer */}
      <footer className="bg-[#081b32] px-5 pt-14 pb-8 text-white/60 md:px-8">
        <div className="mx-auto grid max-w-6xl gap-10 border-b border-white/10 pb-10 sm:grid-cols-2 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <span className="text-white"><Logo /></span>
            <p className="mt-3 max-w-[240px] font-logo text-sm leading-relaxed text-white/50 italic">Where designers and dressers meet.</p>
          </div>
          <div>
            <h4 className="mb-4 text-[11px] font-bold tracking-[0.18em] text-gold uppercase">Mirror</h4>
            <ul className="flex flex-col gap-2.5 text-[13.5px]">
              <li><a href="#about" className="hover:text-gold">About</a></li>
              <li><a href="#how" className="hover:text-gold">How it works</a></li>
              <li><a href="#faq" className="hover:text-gold">FAQ</a></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-[11px] font-bold tracking-[0.18em] text-gold uppercase">Explore</h4>
            <ul className="flex flex-col gap-2.5 text-[13.5px]">
              <li><Link href="/explore" className="hover:text-gold">Communities</Link></li>
              <li><Link href="/signup" className="hover:text-gold">Join Mirror</Link></li>
              <li><Link href="/login" className="hover:text-gold">Sign in</Link></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 pt-6 text-xs text-white/40">
          <p>© 2026 Mirror. Made in Lagos.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-5">
            <Link href="/terms" className="hover:text-gold">Terms</Link>
            <Link href="/guidelines" className="hover:text-gold">Community Guidelines</Link>
            <Link href="/privacy" className="hover:text-gold">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
