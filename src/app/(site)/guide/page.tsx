import { LearnScreen } from "@/features/guide/learn-screen";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Fatty liver guide — causes, symptoms, tests, food & exercise",
  description:
    "A free, simple guide to fatty liver (NAFLD/MASLD) for Indian families: how the liver works, risk factors, tests like FIB-4 and FibroScan, Indian food swaps, exercise and myths.",
  path: "/guide",
});

export default function GuidePage() {
  return <LearnScreen />;
}
