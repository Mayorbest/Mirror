import { createMirrorClient, type Schemas } from "@mirror/api-client";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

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

/** The message from an API error, or a fallback. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

/** Uploads one image and returns its URL. */
export async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const res = await fetch(`${API_URL}/v1/media`, { method: "POST", body, credentials: "include" });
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
