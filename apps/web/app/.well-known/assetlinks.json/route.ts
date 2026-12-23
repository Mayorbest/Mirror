// Proves to Android that the Mirror app in the Play Store belongs to this website,
// so it opens full screen without a browser bar. Set two environment variables in
// Vercel once Google Play gives you the app's signing key (see docs/ANDROID.md):
//   ANDROID_PACKAGE_NAME   e.g. ng.mirror.app
//   ANDROID_CERT_SHA256    the SHA-256 fingerprint(s), comma-separated if more than one
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME?.trim();
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const body = pkg && fingerprints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
