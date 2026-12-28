import type { Metadata } from "next";

type Props = { params: Promise<{ tag: string }>; children: React.ReactNode };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tag = decodeURIComponent((await params).tag).toLowerCase();
  const title = `#${tag} styles, looks and inspiration`;
  const description = `The latest #${tag} looks, outfits and ideas from designers, models, stylists and stores on Mirror.`;
  return {
    title: { absolute: `${title} | Mirror` },
    description,
    alternates: { canonical: `/t/${tag}` },
    openGraph: { type: "website", title, description, url: `/t/${tag}` },
  };
}

export default function Layout({ children }: Props) {
  return children;
}
