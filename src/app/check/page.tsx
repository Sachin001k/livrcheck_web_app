import { pageMetadata } from "@/lib/seo";
import { CheckClient } from "./check-client";

export const metadata = pageMetadata({
  title: "Free fatty liver risk check — 2 minutes, no blood report needed",
  description:
    "Answer a few simple questions about your body, food, sleep and habits to see your fatty liver risk and a personal plan. Have a blood report? Add AST, ALT and platelets (or upload the PDF) for a FIB-4 score.",
  path: "/check",
});

export default function CheckPage() {
  return <CheckClient />;
}
