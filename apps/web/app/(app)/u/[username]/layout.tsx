import type { Metadata } from "next";
import type { Profile } from "@/lib/api";
import { absolute, publicGet, snippet } from "@/lib/site";

type Props = { params: Promise<{ username: string }>; children: React.ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const p = await publicGet<Profile>(`/v1/users/${encodeURIComponent(username)}`);
  if (!p) return { title: "Profile", robots: { index: false } };
  const name = p.displayName || p.username;
  const role = p.badges.length ? p.badges.slice(0, 3).join(", ") : "Fashion & style";
  const where = p.location ? ` in ${p.location}` : "";
  const title = `${name} (@${p.username}) · ${role}${where}`;
  const description = snippet(
    p.bio ? `${p.bio} · ${p.followers} followers on Mirror.` : `See ${name}'s looks, work and communities on Mirror, the home of fashion and culture.`,
  );
  const image = absolute(p.avatarUrl ?? p.bannerUrl);
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/u/${p.username}` },
    robots: p.indexable ? undefined : { index: false, follow: false },
    openGraph: { type: "profile", title, description, url: `/u/${p.username}`, username: p.username, images: image ? [image] : undefined },
    twitter: { card: "summary", title, description, images: image ? [image] : undefined },
  };
}

export default function Layout({ children }: Props) {
  return children;
}
