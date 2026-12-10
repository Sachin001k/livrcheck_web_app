import type { Metadata } from "next";
import { AuthPage } from "@/features/onboarding/auth-page";

export const metadata: Metadata = { title: "Log in", robots: { index: false, follow: true } };

export default function LoginPage() {
  return <AuthPage />;
}
