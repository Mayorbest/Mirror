import { createMirrorClient, type Schemas } from "@mirror/api-client";

// Locally the API runs on its own port. On Vercel it shares the site's address
// (vercel.json sends /v1 and /media to it), so the URL is left empty.
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:8080");

/** One shared, fully typed API client for the whole web app. */
export const api = createMirrorClient(API_URL);

export type User = Schemas["User"];
export type Post = Schemas["Post"];
export type Comment = Schemas["Comment"];
export type Community = Schemas["Community"];
export type Profile = Schemas["Profile"];
export type FeedItem = Schemas["FeedItem"];
export type Notification = Schemas["Notification"];
export type Report = Schemas["Report"];
export type Ad = Schemas["Ad"];
export type AdInput = Schemas["AdInput"];
export type TagCount = Schemas["TagCount"];
export type Member = Schemas["Member"];
export type AdminCommunity = Schemas["AdminCommunity"];
export type Badge = Schemas["Badge"];
export type Store = Schemas["Store"];
export type StoreInput = Schemas["StoreInput"];
export type Product = Schemas["Product"];
export type ProductInput = Schemas["ProductInput"];
export type ProductCategory = Schemas["ProductCategory"];
export type ProductComment = Schemas["ProductComment"];
export type AdminStore = Schemas["AdminStore"];

/** Shop categories, in the order they're shown. Same list as the API. */
export const CATEGORIES: { key: ProductCategory; label: string }[] = [
  { key: "clothing", label: "Clothing" },
  { key: "shoes", label: "Shoes" },
  { key: "bags", label: "Bags" },
  { key: "accessories", label: "Accessories" },
  { key: "jewellery", label: "Jewellery" },
  { key: "beauty", label: "Beauty" },
  { key: "hair", label: "Hair" },
  { key: "fabrics", label: "Fabrics" },
  { key: "home", label: "Home & lifestyle" },
  { key: "art", label: "Art" },
  { key: "other", label: "Other" },
];

export const categoryLabel = (c: string) => CATEGORIES.find((x) => x.key === c)?.label ?? c;

/** ₦12,500 from kobo. */
export function naira(kobo: number): string {
  return "₦" + new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Math.round(kobo / 100));
}

/** "Sold out", "Made to order", "Only 2 left" or null. */
export function stockLabel(p: Pick<Product, "madeToOrder" | "stock">): string | null {
  if (p.madeToOrder) return "Made to order";
  if (p.stock === 0) return "Sold out";
  if (p.stock != null && p.stock <= 3) return `Only ${p.stock} left`;
  return null;
}

/** Profile badges, in the order they're offered. Same list as the API. */
export const BADGES: Badge[] = [
  "Tailoring", "Native wear", "Streetwear", "Vintage", "Thrift", "Made-to-order", "Lagos-made",
  "Sustainable", "Knitwear", "Accessories", "Jewellery", "Footwear", "Beauty", "Hair",
  "Makeup", "Styling", "Photography", "Modelling", "Fabrics", "Luxury", "Minimalist", "Avant-garde",
];

/** A brand gradient picked from a name, for covers and banners without a photo. */
export function coverGradient(seed: string): string {
  const options = [
    "linear-gradient(135deg, #0d2745 0%, #1d4370 100%)",
    "linear-gradient(135deg, #0d2745 0%, #c18b2c 140%)",
    "linear-gradient(135deg, #8a5f17 0%, #c18b2c 100%)",
    "linear-gradient(135deg, #1a3a5e 0%, #4a6278 100%)",
    "linear-gradient(135deg, #6b4a3a 0%, #b86a44 100%)",
    "linear-gradient(135deg, #3c4d3a 0%, #8fa886 100%)",
  ];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return options[h % options.length];
}

/** "1.2K" style counts. */
export function compact(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** The message from an API error, or a fallback. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

/**
 * Shrinks big photos before upload: max 2048px on the long side, re-saved as JPEG.
 * Saves data for people on mobile plans and keeps uploads under the host's 4.5 MB limit.
 * GIFs (animation) and small files are sent as they are.
 */
async function shrink(file: File): Promise<File> {
  if (file.type === "image/gif" || file.size < 900 * 1024 || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Uploads one image and returns its URL. */
export async function uploadImage(file: File): Promise<string> {
  const small = await shrink(file);
  if (small.size > 4 * 1024 * 1024) throw new Error("That image is too large. Try one under 4 MB.");
  const body = new FormData();
  body.append("file", small);
  const res = await fetch("/api/upload", { method: "POST", body, credentials: "include" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorMessage(json, "Upload failed."));
  return json.url as string;
}

/** "3h", "2d", "Jan 4" */
export function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)}d`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
