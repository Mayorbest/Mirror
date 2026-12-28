import type { Metadata } from "next";
import type { Community } from "@/lib/api";
import { absolute, publicGet, snippet } from "@/lib/site";

type Props = { params: Promise<{ slug: string }>; children: React.ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await publicGet<Community>(`/v1/communities/${encodeURIComponent(slug)}`);
  if (!c) return { title: "Community", robots: { index: false } };
  const title = `${c.name} community: looks, makers and stores`;
  const members = c.memberCount >= 10 ? ` · ${c.memberCount.toLocaleString("en-NG")} members.` : "";
  const description = snippet(c.description ? `${c.description}${members}` : `Join the ${c.name} community on Mirror: looks, tips, makers and stores.${members}`);
  const image = absolute(c.coverUrl ?? c.iconUrl);
  const hide = c.visibility !== "public" || c.minAge !== 13;
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/c/${c.slug}` },
    robots: hide ? { index: false, follow: false } : undefined,
    openGraph: { type: "website", title, description, url: `/c/${c.slug}`, images: image ? [image] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default function Layout({ children }: Props) {
  return children;
}
