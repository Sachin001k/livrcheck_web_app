import { pageMetadata } from "@/lib/seo";
import { PrivacyClient } from "./privacy-client";

export const metadata = pageMetadata({
  title: "Privacy policy",
  description: "What LivrCheck collects, why, how it is protected, and how to download or delete your data.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return <PrivacyClient />;
}
