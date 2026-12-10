// Search-engine basics shared by the server-rendered metadata, sitemap and
// structured data. English text is used for titles/descriptions because the
// pre-rendered HTML that crawlers fetch is English.
import type { Metadata } from "next";
import en from "@/i18n/en.json";
import webEn from "@/i18n/web/en.json";
import {
  findChapter, guideChapters, type GuideBlock, type GuideChapter, type GuideTopic,
} from "@/features/guide/guide-content";

/** The public address of the site, without a trailing slash. Set
 * NEXT_PUBLIC_SITE_URL in Vercel (e.g. https://livrcheck.in); on Vercel the
 * production domain is used when it isn't set. */
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/+$/, "");

export const siteName = "LivrCheck";
export const siteDescription =
  "A free 2-minute fatty liver (NAFLD/MASLD) screening, daily healthy-habit tracker and liver guide, in 9 Indian languages. A screening tool, not a diagnosis.";

const english: Record<string, string> = { ...(en as Record<string, string>), ...(webEn as Record<string, string>) };

/** Built-in English text for a key, without {placeholders} or markup. */
export function enText(key: string | undefined): string {
  if (!key) return "";
  return (english[key] ?? "").replace(/\{\w+\}/g, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

/** Cuts text to about `max` characters at a word boundary. */
export function clip(text: string, max = 158): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
}

/** The first paragraph-like text of a topic, for its description. */
function firstText(blocks: GuideBlock[]): string {
  for (const b of blocks) {
    const key =
      b.type === "text" || b.type === "key" ? b.key
      : b.type === "cards" ? b.introKey ?? b.items[0]?.bodyKey
      : b.type === "info" ? b.bodyKey
      : undefined;
    const text = enText(key);
    if (text.length > 40) return text;
  }
  return "";
}

/** The share picture (src/app/opengraph-image.tsx). A page that sets its own
 * openGraph replaces the inherited one, so it is listed again here. */
const shareImage = { url: "/opengraph-image", width: 1200, height: 630, alt: "LivrCheck — free 2-minute liver health check" };

/** Shared page metadata: title, description, canonical URL and share preview. */
export function pageMetadata({ title, description, path, absoluteTitle = false }: {
  title: string; description: string; path: string; absoluteTitle?: boolean;
}): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "website", siteName, locale: "en_IN", images: [shareImage] },
    twitter: { card: "summary_large_image", title, description, images: [shareImage.url] },
  };
}

export function chapterMetadata(chapter: GuideChapter): Metadata {
  return pageMetadata({
    title: `${enText(chapter.titleKey)} — fatty liver guide, chapter ${chapter.number}`,
    description: clip(enText(chapter.bodyKey)),
    path: `/guide/${chapter.number}`,
  });
}

export function topicMetadata(chapter: GuideChapter, topic: GuideTopic): Metadata {
  return pageMetadata({
    title: `${enText(topic.titleKey)} | ${enText(chapter.titleKey)}`,
    description: clip(firstText(topic.blocks) || enText(chapter.bodyKey)),
    path: `/guide/${chapter.number}/${topic.id}`,
  });
}

/** Every public page, for the sitemap. */
export function publicPaths(): { path: string; priority: number }[] {
  return [
    { path: "/", priority: 1 },
    { path: "/check", priority: 0.9 },
    { path: "/guide", priority: 0.8 },
    ...guideChapters.map((c) => ({ path: `/guide/${c.number}`, priority: 0.7 })),
    ...guideChapters.flatMap((c) => c.topics.map((t) => ({ path: `/guide/${c.number}/${t.id}`, priority: 0.6 }))),
    { path: "/privacy", priority: 0.2 },
  ];
}

// ---------------------------------------------------------------- structured data

const org = {
  "@type": "Organization",
  "@id": `${siteUrl}/#organization`,
  name: siteName,
  url: siteUrl,
  logo: `${siteUrl}/icons/Icon-512.png`,
};

export function homeJsonLd(faq: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      org,
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: siteName,
        description: siteDescription,
        inLanguage: ["en", "hi", "ta", "te", "kn", "ml", "mr", "gu", "or"],
        publisher: { "@id": `${siteUrl}/#organization` },
      },
      ...(faq.length
        ? [{
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          }]
        : []),
    ],
  };
}

export function topicJsonLd(chapterNumber: string, topicId: string) {
  const chapter = findChapter(chapterNumber);
  const topic = chapter?.topics.find((t) => t.id === topicId);
  if (!chapter || !topic) return null;
  const url = `${siteUrl}/guide/${chapter.number}/${topic.id}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalWebPage",
        "@id": url,
        url,
        name: enText(topic.titleKey),
        description: clip(firstText(topic.blocks) || enText(chapter.bodyKey), 300),
        inLanguage: "en",
        about: { "@type": "MedicalCondition", name: "Non-alcoholic fatty liver disease (MASLD)" },
        isPartOf: { "@id": `${siteUrl}/#website` },
        publisher: org,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Liver guide", item: `${siteUrl}/guide` },
          { "@type": "ListItem", position: 2, name: enText(chapter.titleKey), item: `${siteUrl}/guide/${chapter.number}` },
          { "@type": "ListItem", position: 3, name: enText(topic.titleKey), item: url },
        ],
      },
    ],
  };
}

/** Safe <script type="application/ld+json"> content (no "</script>" breakout). */
export const jsonLdHtml = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
