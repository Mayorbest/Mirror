// Image uploads.
//
// On Vercel the API's disk is temporary, so images go to Vercel Blob (when the project
// has a Blob store connected, Vercel sets BLOB_READ_WRITE_TOKEN). Locally, with no token,
// the upload is passed straight to the Go API, which saves it to disk as before.
import { put } from "@vercel/blob";
import { randomBytes } from "node:crypto";

export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB

function apiBase(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  // On your PC the Go API runs separately on port 8080; on Vercel it shares the site's address.
  return process.env.NODE_ENV === "production" ? new URL(req.url).origin : "http://localhost:8080";
}

function fail(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status });
}

/** Works out the image type from the file's first bytes, never from its name. */
function sniff(b: Uint8Array): { type: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { type: "image/gif", ext: "gif" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return { type: "image/webp", ext: "webp" };
  }
  return null;
}

export async function POST(req: Request) {
  // Only our own pages may upload (blocks other sites posting with the user's cookies).
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return fail(403, "bad_origin", "Uploads must come from Mirror.");

  const cookie = req.headers.get("cookie") ?? "";
  const base = apiBase(req);

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    // Local development: hand the upload to the Go API.
    const res = await fetch(`${base}/v1/media`, {
      method: "POST",
      headers: { cookie, "content-type": req.headers.get("content-type") ?? "", origin: process.env.WEB_ORIGIN ?? new URL(req.url).origin },
      body: await req.arrayBuffer(),
    });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  }

  // Must be signed in and active.
  const me = await fetch(`${base}/v1/me`, { headers: { cookie }, cache: "no-store" });
  if (!me.ok) return fail(401, "unauthenticated", "Sign in to upload images.");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "no_file", "Attach one image under 4 MB as the 'file' field.");
  if (file.size > MAX_BYTES) return fail(400, "too_big", "Images must be under 4 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return fail(400, "bad_type", "Only JPEG, PNG, GIF and WebP images are allowed.");

  const name = `media/${randomBytes(16).toString("hex")}.${kind.ext}`;
  try {
    const blob = await put(name, Buffer.from(bytes), {
      access: "public",
      contentType: kind.type,
      addRandomSuffix: false,
      cacheControlMaxAge: 31536000,
    });
    return Response.json({ url: blob.url }, { status: 201 });
  } catch (err) {
    console.error("blob upload failed", err);
    return fail(500, "internal", "Could not save the image.");
  }
}
