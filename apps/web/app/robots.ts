import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// What Google may visit. Private, personal and money pages stay out.
// /v1/ stays open: public pages load their posts, profiles and products from it, and Google
// must be able to fetch those to see the page's content. Private API answers need sign-in anyway.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin", "/settings", "/checkout", "/orders", "/store/", "/profile/edit", "/new", "/notifications",
          "/home", "/search", "/d/", "/api/", "/login", "/signup", "/forgot", "/reset", "/guardian/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
