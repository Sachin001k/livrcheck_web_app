import { notFound } from "next/navigation";
import { findChapter, guideChapters } from "@/features/guide/guide-content";
import { ChapterClient } from "./chapter-client";
import { chapterMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return guideChapters.map((c) => ({ chapter: String(c.number) }));
}

export async function generateMetadata({ params }: { params: Promise<{ chapter: string }> }) {
  const c = findChapter((await params).chapter);
  return c ? chapterMetadata(c) : {};
}

/** A real 404 (not a soft "not found" page) for an unknown chapter. */
export default async function GuideChapterPage({ params }: { params: Promise<{ chapter: string }> }) {
  const { chapter } = await params;
  if (!findChapter(chapter)) notFound();
  return <ChapterClient />;
}
