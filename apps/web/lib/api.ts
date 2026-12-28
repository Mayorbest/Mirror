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
export type PersonResult = Schemas["PersonResult"];
export type ProfileSummary = Schemas["ProfileSummary"];
export type Rating = Schemas["Rating"];
export type Review = Schemas["Review"];
export type ReviewList = Schemas["ReviewList"];
export type SearchResult = Schemas["SearchResult"];
export type ContentSettings = Schemas["ContentSettings"];
export type Member = Schemas["Member"];
export type AdminCommunity = Schemas["AdminCommunity"];
export type Badge = Schemas["Badge"];
export type Store = Schemas["Store"];
export type StoreInput = Schemas["StoreInput"];
export type Product = Schemas["Product"];
export type ProductInput = Schemas["ProductInput"];
export type ProductCategory = Schemas["ProductCategory"];
export type ProductSizeType = Schemas["ProductSizeType"];
export type ProductMeasurement = Schemas["ProductMeasurement"];
export type ProductOption = Schemas["ProductOption"];
export type ProductOptionInput = Schemas["ProductOptionInput"];
export type ProductComment = Schemas["ProductComment"];
export type AdminStore = Schemas["AdminStore"];
export type Order = Schemas["Order"];
export type OrderInput = Schemas["OrderInput"];
export type Shipping = Schemas["Shipping"];
export type Bank = Schemas["Bank"];
export type RiderView = Schemas["RiderView"];
export type MoneySummary = Schemas["Money"];

/** Nigeria's 36 states and the FCT. Same list as the API. */
export const NG_STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
  "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT (Abuja)", "Gombe", "Imo", "Jigawa",
  "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo",
  "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

/** What each order status means, for buyers and sellers. */
export const ORDER_STATUS: Record<Order["status"], { label: string; tone: "muted" | "gold" | "navy" | "green" | "red" }> = {
  pending_payment: { label: "Waiting for payment", tone: "muted" },
  paid: { label: "Paid · preparing", tone: "gold" },
  shipped: { label: "On its way", tone: "navy" },
  delivered: { label: "Delivered · checking", tone: "navy" },
  completed: { label: "Completed", tone: "green" },
  disputed: { label: "Problem reported", tone: "red" },
  refunded: { label: "Refunded", tone: "muted" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

/** "in 31 hours", "in 12 minutes". */
export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "any moment now";
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return `in ${h} hour${h === 1 ? "" : "s"}`;
  const m = Math.max(1, Math.floor(ms / 60_000));
  return `in ${m} minute${m === 1 ? "" : "s"}`;
}

/** Shop categories, in the order they're shown. Same list as the API. */
export const CATEGORIES: { key: ProductCategory; label: string }[] = [
  { key: "clothing", label: "Clothing" },
  { key: "shoes", label: "Shoes" },
  { key: "bags", label: "Bags" },
  { key: "accessories", label: "Accessories" },
  { key: "jewellery", label: "Jewellery" },
  { key: "beauty", label: "Beauty" },
  { key: "fragrance", label: "Fragrance" },
  { key: "hair", label: "Hair" },
  { key: "fabrics", label: "Fabrics" },
  { key: "home", label: "Home & lifestyle" },
  { key: "art", label: "Art" },
  { key: "other", label: "Other" },
];

/** How a product is sized. `presets` are quick picks in the listing form. */
export const SIZE_TYPES: { key: ProductSizeType; label: string; hint: string; options: boolean; presets?: string[][] }[] = [
  { key: "none", label: "No sizes", hint: "Bags, art, home items", options: false },
  { key: "one_size", label: "One size", hint: "Fits most: caps, scarves, watches", options: false },
  { key: "letter", label: "S, M, L…", hint: "Tops, shirts, casual wear", options: true, presets: [["XS", "S", "M", "L", "XL", "XXL", "3XL"]] },
  { key: "uk", label: "UK dress size", hint: "Dresses, skirts, fitted pieces", options: true, presets: [["UK 6", "UK 8", "UK 10", "UK 12", "UK 14", "UK 16", "UK 18", "UK 20", "UK 22"]] },
  { key: "length", label: "Length (inches)", hint: "Long gowns, abayas, bubu, wigs", options: true, presets: [["50\"", "52\"", "54\"", "56\"", "58\"", "60\"", "62\""], ["10\"", "12\"", "14\"", "16\"", "18\"", "20\"", "22\"", "24\"", "26\"", "28\"", "30\""]] },
  { key: "shoe", label: "Shoe size (EU)", hint: "Shoes, slippers, sandals", options: true, presets: [["EU 36", "EU 37", "EU 38", "EU 39", "EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45", "EU 46", "EU 47"]] },
  { key: "volume", label: "Bottle size (ml)", hint: "Perfumes, oils, body mists", options: true, presets: [["5ml", "10ml", "30ml", "50ml", "75ml", "100ml", "200ml"]] },
  { key: "measure", label: "Made to measure", hint: "Sewn to the buyer's measurements", options: false },
];
export const sizeTypeInfo = (k: string) => SIZE_TYPES.find((x) => x.key === k) ?? SIZE_TYPES[0];

export const MEASUREMENTS: { key: ProductMeasurement; label: string }[] = [
  { key: "bust", label: "Bust / chest" },
  { key: "waist", label: "Waist" },
  { key: "hips", label: "Hips" },
  { key: "shoulder", label: "Shoulder" },
  { key: "sleeve", label: "Sleeve length" },
  { key: "height", label: "Height" },
  { key: "length", label: "Outfit length" },
  { key: "inseam", label: "Inseam (trousers)" },
  { key: "neck", label: "Neck" },
  { key: "head", label: "Head (caps, wigs)" },
];
export const measurementLabel = (k: string) => MEASUREMENTS.find((x) => x.key === k)?.label ?? k;

/** "₦12,500" or "From ₦12,500" when options cost different amounts. */
export function priceLabel(p: Pick<Product, "minPriceKobo" | "maxPriceKobo">): string {
  return p.minPriceKobo === p.maxPriceKobo ? naira(p.minPriceKobo) : `From ${naira(p.minPriceKobo)}`;
}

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
