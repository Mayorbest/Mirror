import type { MetadataRoute } from "next";

/** Makes Mirror installable: name, icons and how it opens from the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  const icons: MetadataRoute.Manifest["icons"] = [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ];
  return {
    id: "/",
    name: "Mirror",
    short_name: "Mirror",
    description: "Fashion, culture and lifestyle: communities, creators and independent designers.",
    start_url: "/home?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0d2745",
    theme_color: "#0d2745",
    lang: "en",
    categories: ["social", "lifestyle", "shopping"],
    icons,
    shortcuts: [
      { name: "New post", short_name: "Post", url: "/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Activity", url: "/notifications", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Explore communities", short_name: "Explore", url: "/explore", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
