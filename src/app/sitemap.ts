import type { MetadataRoute } from "next";
import { publicPaths, siteUrl } from "@/lib/seo";

/** /sitemap.xml — submit this in Google Search Console → Sitemaps. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return publicPaths().map(({ path, priority }) => ({
    url: `${siteUrl}${path === "/" ? "" : path}`,
    lastModified,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority,
  }));
}
