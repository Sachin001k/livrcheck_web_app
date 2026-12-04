// Google Search Console (Search Analytics API) through a Google Cloud
// service account — no SDK, just a signed JWT. Server-only.
//
// Setup (README → "Admin panel"):
//   GOOGLE_SERVICE_ACCOUNT_EMAIL        the service account's email
//   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY  its private key (the "private_key" from the JSON key file)
//   GSC_SITE_URL                        the property: "sc-domain:example.com" or "https://example.com/"
// and add the service account email as a user of the property in Search Console.
import { createSign } from "node:crypto";

const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "";
// Hosts often store the key with literal "\n"s; turn them back into newlines.
const privateKey = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
export const gscSiteUrl = process.env.GSC_SITE_URL ?? "";

export const searchConsoleConfigured = !!(email && privateKey.includes("PRIVATE KEY") && gscSiteUrl);

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.token;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(privateKey).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${json.error_description ?? json.error ?? res.status}`);
  cached = { token: json.access_token, exp: now + Number(json.expires_in ?? 3600) };
  return cached.token;
}

export interface GscRow { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }

async function query(token: string, body: Record<string, unknown>): Promise<GscRow[]> {
  const res = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(gscSiteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );
  const json = await res.json();
  if (!res.ok) throw new Error(`Search Console: ${json.error?.message ?? res.status}`);
  return (json.rows ?? []) as GscRow[];
}

/** Totals, a daily series and the top queries / pages / countries / devices. */
export async function searchConsoleReport(startDate: string, endDate: string) {
  const token = await accessToken();
  const base = { startDate, endDate, dataState: "all" };
  const [totals, daily, queries, pages, countries, devices] = await Promise.all([
    query(token, base),
    query(token, { ...base, dimensions: ["date"], rowLimit: 500 }),
    query(token, { ...base, dimensions: ["query"], rowLimit: 50 }),
    query(token, { ...base, dimensions: ["page"], rowLimit: 25 }),
    query(token, { ...base, dimensions: ["country"], rowLimit: 15 }),
    query(token, { ...base, dimensions: ["device"], rowLimit: 5 }),
  ]);
  return {
    site: gscSiteUrl,
    totals: totals[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    daily, queries, pages, countries, devices,
  };
}
