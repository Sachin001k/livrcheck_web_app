import { notFound } from "next/navigation";
import { findChapter, guideChapters } from "@/features/guide/guide-content";
import { TopicClient } from "./topic-client";
import { jsonLdHtml, topicJsonLd, topicMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return guideChapters.flatMap((c) => c.topics.map((t) => ({ chapter: String(c.number), topic: t.id })));
}

export async function generateMetadata({ params }: { params: Promise<{ chapter: string; topic: string }> }) {
  const { chapter, topic } = await params;
  const c = findChapter(chapter);
  const t = c?.topics.find((x) => x.id === topic);
  return c && t ? topicMetadata(c, t) : {};
}

/** A real 404 (not a soft "not found" page) for an unknown chapter or topic. */
export default async function GuideTopicPage({ params }: { params: Promise<{ chapter: string; topic: string }> }) {
  const { chapter, topic } = await params;
  if (!findChapter(chapter)?.topics.some((t) => t.id === topic)) notFound();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(topicJsonLd(chapter, topic))} />
      <TopicClient />
    </>
  );
}
