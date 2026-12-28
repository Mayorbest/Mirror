import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import type { Product } from "@/lib/api";
import { absolute, naira, publicGet, SITE_URL, snippet } from "@/lib/site";

type Props = { params: Promise<{ id: string }>; children: React.ReactNode };

const load = (id: string) => publicGet<Product>(`/v1/products/${encodeURIComponent(id)}`);

const priceText = (p: Product) =>
  p.minPriceKobo === p.maxPriceKobo ? naira(p.minPriceKobo) : `${naira(p.minPriceKobo)}–${naira(p.maxPriceKobo)}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p || !p.visible) return { title: "Product", robots: { index: false } };
  const title = `${p.title} by ${p.store.name}: ${priceText(p)}`;
  const description = snippet(
    `${p.description ? `${p.description} · ` : ""}${p.madeToOrder ? "Made to order" : p.stock === 0 ? "Sold out" : "In stock"}. Buy safely on Mirror: pay once, delivery code protects you.`,
  );
  const images = p.images.slice(0, 4).map((i) => absolute(i)!).filter(Boolean);
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/product/${p.id}` },
    openGraph: { type: "website", title, description, url: `/product/${p.id}`, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function Layout({ params, children }: Props) {
  const p = await load((await params).id);
  const inStock = p ? p.madeToOrder || (p.stock ?? 0) > 0 : false;
  return (
    <>
      {p?.visible && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "Product", name: p.title, description: p.description ?? undefined,
          image: p.images.map((i) => absolute(i)), category: p.category, url: `${SITE_URL}/product/${p.id}`,
          brand: { "@type": "Brand", name: p.store.name },
          aggregateRating: p.rating.count > 0 ? { "@type": "AggregateRating", ratingValue: p.rating.average, reviewCount: p.rating.count, bestRating: 5, worstRating: 1 } : undefined,
          offers: {
            "@type": p.minPriceKobo === p.maxPriceKobo ? "Offer" : "AggregateOffer",
            priceCurrency: "NGN",
            ...(p.minPriceKobo === p.maxPriceKobo
              ? { price: (p.minPriceKobo / 100).toFixed(2) }
              : { lowPrice: (p.minPriceKobo / 100).toFixed(2), highPrice: (p.maxPriceKobo / 100).toFixed(2) }),
            availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            seller: { "@type": "Organization", name: p.store.name, url: `${SITE_URL}/s/${p.store.slug}` },
            url: `${SITE_URL}/product/${p.id}`,
          },
        }} />
      )}
      {children}
    </>
  );
}
