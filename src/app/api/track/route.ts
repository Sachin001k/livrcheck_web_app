// POST /api/track — records one page view (sent by src/lib/analytics.ts).
// Adds the visitor's country (from the host's geo header) and device/browser
// (from the User-Agent), skips bots, and writes to page_views. Never fails
// loudly: analytics must not affect the site.
import { rest, supabaseReady } from "@/lib/server/supabase-rest";
import { BOT_RE, parseUserAgent } from "@/lib/user-agent";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  if (!supabaseReady) return done;
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT_RE.test(ua)) return done;

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 4000) return done;
    body = JSON.parse(text);
  } catch {
    return done;
  }

  const path = str(body.path, 300);
  const visitor = str(body.visitor_id, 36);
  const session = str(body.session_id, 36);
  if (!path || !path.startsWith("/") || !visitor || !session || !UUID_RE.test(visitor) || !UUID_RE.test(session)) return done;

  const country = (request.headers.get("x-vercel-ip-country") ?? request.headers.get("cf-ipcountry") ?? "")
    .toUpperCase().slice(0, 2);
  const { device, browser, os } = parseUserAgent(ua);

  try {
    await rest("page_views", {
      method: "POST",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify({
        visitor_id: visitor,
        session_id: session,
        path,
        referrer_host: str(body.referrer_host, 200),
        utm_source: str(body.utm_source, 100),
        utm_medium: str(body.utm_medium, 100),
        utm_campaign: str(body.utm_campaign, 100),
        country: /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : null,
        device, browser, os,
        language: str(body.language, 5),
        signed_in: body.signed_in === true,
      }),
    });
  } catch {
    // ignore
  }
  return done;
}
