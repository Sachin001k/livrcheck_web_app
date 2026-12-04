"use client";
import { useEffect, type ReactNode } from "react";
import { SessionProvider, useSession } from "./session";
import { usePageViews } from "@/lib/analytics";
import { loadSiteContent } from "@/lib/site-content";
import { AuthLinkHandlers } from "./gate";
import { CelebrateProvider, ToastProvider } from "./ui";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <CelebrateProvider>
        <SessionProvider>
          {children}
          <AuthLinkHandlers />
          <SiteServices />
        </SessionProvider>
      </CelebrateProvider>
    </ToastProvider>
  );
}

/** Admin-edited page text, and page-view counting for the admin dashboard. */
function SiteServices() {
  const { session } = useSession();
  useEffect(() => { void loadSiteContent(); }, []);
  usePageViews(session === undefined ? undefined : session !== null);
  return null;
}
