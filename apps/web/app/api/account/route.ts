// Account deletion: asks the Go API to delete the account, then removes that
// account's uploaded photos from Vercel Blob so nothing personal is left in storage.
import { del } from "@vercel/blob";

export const runtime = "nodejs";

function apiBase(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  // On your PC the Go API runs separately on port 8080; on Vercel it shares the site's address.
  return process.env.NODE_ENV === "production" ? new URL(req.url).origin : "http://localhost:8080";
}

export async function DELETE(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) {
    return Response.json({ code: "bad_origin", message: "Requests must come from Mirror." }, { status: 403 });
  }
  const res = await fetch(`${apiBase(req)}/v1/me`, {
    method: "DELETE",
    headers: {
      cookie: req.headers.get("cookie") ?? "",
      "content-type": "application/json",
      origin: process.env.WEB_ORIGIN ?? new URL(req.url).origin,
    },
    body: await req.text(),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  const headers = new Headers({ "content-type": "application/json" });
  for (const c of res.headers.getSetCookie()) headers.append("set-cookie", c); // signs the browser out
  if (!res.ok) return new Response(JSON.stringify(body), { status: res.status, headers });

  const photos: string[] = Array.isArray(body.media) ? body.media : [];
  const blobPhotos = photos.filter((u) => u.includes(".blob.vercel-storage.com/"));
  if (blobPhotos.length && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      for (let i = 0; i < blobPhotos.length; i += 100) await del(blobPhotos.slice(i, i + 100));
    } catch (e) {
      // The account is already gone; log so leftover files can be cleared by hand.
      console.error("account deleted but photo cleanup failed", { count: blobPhotos.length, error: String(e) });
    }
  }
  return new Response(JSON.stringify({ deleted: true }), { status: 200, headers });
}
