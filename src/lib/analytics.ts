"use client";
// First-party page-view counting for the admin dashboard. Each page view is
// sent to /api/track (which adds the country and writes to page_views).
// Only a random visitor id (localStorage) and session id (sessionStorage) are
// kept — no names, emails or IP addresses.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getLang } from "./i18n";
import { storage } from "./storage";

const VISITOR_KEY = "lc_visitor";
const SESSION_KEY = "lc_session";
const SESSION_TIMEOUT = 30 * 60 * 1000; // a new session after 30 idle minutes

const uuid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));

function visitorId(): string {
  let id = storage.get(VISITOR_KEY);
  if (!id) { id = uuid(); storage.set(VISITOR_KEY, id); }
  return id;
}

function sessionId(): string {
  let s: { id: string; at: number } | null = null;
  try { s = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? "null"); } catch { /* ignore */ }
  const now = Date.now();
  if (!s || now - s.at > SESSION_TIMEOUT) s = { id: uuid(), at: now };
  s.at = now;
  try { window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  return s.id;
}

/** The referring site, only when it is another site. */
function referrerHost(): string | null {
  try {
    if (!document.referrer) return null;
    const host = new URL(document.referrer).hostname;
    return host && host !== window.location.hostname ? host.replace(/^www\./, "") : null;
  } catch { return null; }
}

/** Paths not counted: the admin panel itself. */
const skip = (path: string) => path === "/admin" || path.startsWith("/admin/");

let firstView = true;
let lastSent = "";

export function trackPageView(path: string, signedIn: boolean) {
  if (typeof window === "undefined" || skip(path)) return;
  if (navigator.webdriver) return; // automated browsers
  // Local development isn't real traffic.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) return;
  if (path === lastSent) return; // React strict mode / repeated effects
  lastSent = path;
  const params = new URLSearchParams(window.location.search);
  const body = JSON.stringify({
    visitor_id: visitorId(),
    session_id: sessionId(),
    path,
    // The referrer only belongs to the first page of the visit.
    referrer_host: firstView ? referrerHost() : null,
    utm_source: params.get("utm_source"),
    utm_medium: params.get("utm_medium"),
    utm_campaign: params.get("utm_campaign"),
    language: getLang(),
    signed_in: signedIn,
  });
  firstView = false;
  try {
    const sent = navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }));
    if (!sent) void fetch("/api/track", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  } catch { /* never break the page over analytics */ }
}

/** Counts a page view on every route change. */
export function usePageViews(signedIn: boolean | undefined) {
  const path = usePathname();
  useEffect(() => {
    // Wait until we know whether the visitor is signed in.
    if (signedIn === undefined) return;
    trackPageView(path, signedIn);
  }, [path, signedIn]);
}
