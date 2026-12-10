import { describe, expect, it } from "vitest";
import { guideChapters } from "@/features/guide/guide-content";
import { chapterMetadata, clip, publicPaths, topicJsonLd, topicMetadata } from "./seo";

describe("seo", () => {
  it("lists every guide chapter and topic in the sitemap", () => {
    const paths = new Set(publicPaths().map((p) => p.path));
    for (const c of guideChapters) {
      expect(paths.has(`/guide/${c.number}`)).toBe(true);
      for (const t of c.topics) expect(paths.has(`/guide/${c.number}/${t.id}`)).toBe(true);
    }
    expect(paths.has("/")).toBe(true);
    expect(paths.has("/check")).toBe(true);
    expect([...paths].some((p) => p.startsWith("/admin") || p.startsWith("/dashboard"))).toBe(false);
  });

  it("gives every guide page a real title and a search-sized description", () => {
    const descriptions = new Set<string>();
    for (const c of guideChapters) {
      const cm = chapterMetadata(c);
      expect(String(cm.title)).not.toMatch(/gd_|undefined/);
      for (const t of c.topics) {
        const m = topicMetadata(c, t);
        const title = String(m.title);
        const desc = String(m.description);
        expect(title, t.id).not.toMatch(/gd_|undefined|^\s*\|/);
        expect(desc.length, `${t.id}: ${desc}`).toBeGreaterThan(40);
        expect(desc.length, t.id).toBeLessThanOrEqual(160);
        expect(m.alternates?.canonical).toBe(`/guide/${c.number}/${t.id}`);
        descriptions.add(desc);
      }
    }
    // Mostly unique descriptions (Google ignores duplicated ones).
    const topics = guideChapters.reduce((n, c) => n + c.topics.length, 0);
    expect(descriptions.size).toBeGreaterThanOrEqual(Math.floor(topics * 0.8));
  });

  it("builds breadcrumbs for a topic", () => {
    const c = guideChapters[0];
    const ld = topicJsonLd(String(c.number), c.topics[0].id) as { "@graph": { "@type": string }[] };
    expect(ld["@graph"].map((x) => x["@type"])).toEqual(["MedicalWebPage", "BreadcrumbList"]);
    expect(topicJsonLd("99", "nope")).toBeNull();
  });

  it("clips at a word boundary", () => {
    expect(clip("short")).toBe("short");
    const long = "word ".repeat(60);
    const out = clip(long, 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith("…")).toBe(true);
  });
});
