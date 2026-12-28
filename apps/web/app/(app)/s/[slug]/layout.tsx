import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import type { Store } from "@/lib/api";
import { absolute, publicGet, SITE_URL, snippet } from "@/lib/site";

type Props = { params: Promise<{ slug: string }>; children: React.ReactNode };

const load = (slug: string) => publicGet<Store>(`/v1/stores/${encodeURIComponent(slug)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await load((await params).slug);
  if (!s) return { title: "Store", robots: { index: false } };
  const where = s.location ? ` · ${s.location}` : " · Nigeria";
  const title = `${s.name}: shop fashion online${where}`;
  const items = `${s.productCount} ${s.productCount === 1 ? "piece" : "pieces"}`;
  const description = snippet(s.bio ? `${s.bio} · ${items} on Mirror.` : `Shop ${items} from ${s.name} on Mirror. Pay safely, with a delivery code that protects you.`);
  const image = absolute(s.bannerUrl ?? s.logoUrl);
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/s/${s.slug}` },
    robots: s.status === "active" ? undefined : { index: false },
    openGraph: { type: "website", title, description, url: `/s/${s.slug}`, images: image ? [image] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default async function Layout({ params, children }: Props) {
  const s = await load((await params).slug);
  return (
    <>
      {s?.status === "active" && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "ClothingStore", name: s.name, url: `${SITE_URL}/s/${s.slug}`,
          description: s.bio ?? undefined, image: absolute(s.logoUrl ?? s.bannerUrl), address: s.location ? { "@type": "PostalAddress", addressLocality: s.location, addressCountry: "NG" } : undefined,
        }} />
      )}
      {children}
    </>
  );
}
