import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// What Google may visit. Private, personal and money pages stay out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin", "/settings", "/checkout", "/orders", "/store/", "/profile/edit", "/new", "/notifications",
          "/home", "/search", "/d/", "/api/", "/v1/", "/login", "/signup", "/forgot", "/reset", "/guardian/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
