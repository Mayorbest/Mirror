import type { Metadata } from "next";
import type { Post } from "@/lib/api";
import { absolute, publicGet, snippet } from "@/lib/site";

type Props = { params: Promise<{ id: string }>; children: React.ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await publicGet<Post>(`/v1/posts/${encodeURIComponent(id)}`);
  if (!post) return { title: "Post", robots: { index: false } };
  const name = post.author.displayName || post.author.username;
  const text = snippet(post.body, 70);
  const tags = post.tags.length ? ` · ${post.tags.map((t) => `#${t}`).join(" ")}` : "";
  const title = text ? `${name}: “${text}”` : `A look by ${name}`;
  const description = snippet(`${post.body || `A look shared by ${name}`}${tags} · Shared on Mirror, the home of fashion, culture and style.`);
  const image = absolute(post.media[0] ?? post.video?.poster ?? post.author.avatarUrl);
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/p/${post.id}` },
    robots: post.indexable ? undefined : { index: false, follow: false },
    openGraph: { type: "article", title, description, url: `/p/${post.id}`, images: image ? [image] : undefined, publishedTime: post.createdAt, tags: post.tags },
    twitter: { card: post.media.length || post.video ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default function Layout({ children }: Props) {
  return children;
}
