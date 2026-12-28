import type { MetadataRoute } from "next";
import { publicGet, SITE_URL } from "@/lib/site";

// Rebuilt at most once an hour, from the API's list of public pages.
export const revalidate = 3600;

type Entry = { path: string; updated: string };

const weight = (path: string): number =>
  path.startsWith("/s/") ? 0.8 : path.startsWith("/product/") ? 0.7 : path.startsWith("/c/") ? 0.7 : path.startsWith("/t/") ? 0.6 : 0.5;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/explore`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/shop`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/communities`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/guidelines`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: "monthly", priority: 0.2 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "monthly", priority: 0.2 },
  ];
  const pages = (await publicGet<Entry[]>("/v1/sitemap", 3600)) ?? [];
  return [
    ...fixed,
    ...pages.map((p) => ({ url: `${SITE_URL}${p.path}`, lastModified: p.updated, priority: weight(p.path) })),
  ];
}
