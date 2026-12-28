// Server-side helpers for Google, link previews and the sitemap.

/** The public address of the site, e.g. https://mirror.style. Set NEXT_PUBLIC_SITE_URL in Vercel. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

/** Where the server can reach the API. On Vercel the API lives on the same site under /v1. */
const SERVER_API = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "production" ? SITE_URL : "http://localhost:8080")
).replace(/\/$/, "");

/**
 * GET an API path as a signed-out visitor (exactly what Google can see), cached for a few
 * minutes. Returns null for anything hidden, missing or failing, so a page never breaks
 * because its preview couldn't load.
 */
export async function publicGet<T>(path: string, revalidate = 300): Promise<T | null> {
  try {
    const res = await fetch(`${SERVER_API}${path}`, { next: { revalidate }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Turns /media/… and other relative picture paths into full links for previews. */
export function absolute(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//.test(url)) return url;
  return `${SITE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** One clean line for a description: no line breaks, at most `max` characters. */
export function snippet(text: string | null | undefined, max = 155): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

/** Search words Mirror wants to be found for. */
export const KEYWORDS = [
  "fashion", "fashion community", "Nigerian fashion", "African fashion", "Lagos fashion", "fashion designers Nigeria",
  "fashion stores Nigeria", "buy native wear online", "asoebi styles", "aso ebi", "adire", "ankara styles", "owambe outfits",
  "tailors in Lagos", "streetwear Nigeria", "models Nigeria", "modelling agency Nigeria", "casting call models",
  "fashion talent hunt", "stylists Lagos", "makeup artists Lagos", "beauty and hair", "lifestyle", "culture",
];
