import { LandingPage } from "@/features/site/landing";
import { AGE_GROUPS, faqFor } from "@/features/guide/guide-content";
import { enText, homeJsonLd, jsonLdHtml, pageMetadata, siteDescription } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "LivrCheck — free fatty liver test & liver health check in 2 minutes",
  description: siteDescription,
  path: "/",
  absoluteTitle: true,
});

/** The FAQ shown on the home page, as structured data for search engines. */
function homeFaq() {
  const seen = new Set<string>();
  const out: { q: string; a: string }[] = [];
  for (const group of ["adults", ...AGE_GROUPS] as const) {
    for (const item of faqFor(group)) {
      if (seen.has(item.titleKey) || !item.bodyKey) continue;
      seen.add(item.titleKey);
      const q = enText(item.titleKey);
      const a = enText(item.bodyKey);
      if (q && a) out.push({ q, a });
    }
  }
  return out.slice(0, 12);
}

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(homeJsonLd(homeFaq()))} />
      <LandingPage />
    </>
  );
}
