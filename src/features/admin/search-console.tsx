"use client";
// Admin → Google Search: impressions, clicks, CTR and position from Google
// Search Console, through /api/admin/search-console.
import { useMemo } from "react";
import { useLoad } from "@/lib/data";
import { ErrorState, InfoBox, Skeleton } from "@/components/ui";
import { fetchSearchConsole, rangeFor, type GscRow } from "./admin-api";
import { BarList, DailyColumns, Panel, RangePicker, StatTile, num } from "./charts";
import { useAdminRange } from "./overview";

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const pos = (v: number) => v.toFixed(1);
const COUNTRY = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

/** GSC uses ISO-3166 alpha-3 country codes ("ind"); show names where we can. */
const ALPHA3: Record<string, string> = { ind: "IN", usa: "US", gbr: "GB", are: "AE", can: "CA", aus: "AU", sau: "SA", sgp: "SG", npl: "NP", bgd: "BD", pak: "PK", lka: "LK", deu: "DE", qat: "QA", kwt: "KW", omn: "OM" };
const countryName = (c: string) => { const a2 = ALPHA3[c.toLowerCase()]; return a2 ? COUNTRY?.of(a2) ?? c.toUpperCase() : c.toUpperCase(); };

const shortPage = (url: string) => { try { const u = new URL(url); return u.pathname + u.search || "/"; } catch { return url; } };

export function AdminSearchConsole() {
  const { days, setDays } = useAdminRange();
  const range = useMemo(() => rangeFor(Math.max(days, 7)), [days]);
  const report = useLoad(() => fetchSearchConsole(range.fromDay, range.toDay), [range.fromDay, range.toDay]);
  const r = report.data;

  const list = (rowsIn: GscRow[], name: (k: string) => string, href?: (k: string) => string) =>
    rowsIn.map((x) => ({
      name: name(x.keys?.[0] ?? ""),
      value: x.clicks,
      detail: `${num(x.impressions)} impr · ${pct(x.ctr)} · pos ${pos(x.position)}`,
      href: href?.(x.keys?.[0] ?? ""),
    }));

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Google Search</h1>
          <p className="text-sm text-muted">
            From Google Search Console{r && "site" in r ? <> · {r.site}</> : null} · {range.fromDay} → {range.toDay}.
            Google&apos;s numbers arrive 2–3 days late.
          </p>
        </div>
        <RangePicker days={days} onChange={setDays} />
      </div>

      {report.error && !r ? (
        <ErrorState error={report.error} onRetry={report.reload} />
      ) : !r ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={110} />)}</div>
      ) : !r.configured ? (
        <SetupHelp />
      ) : !("totals" in r) ? (
        <InfoBox tone="urgent" emoji="⚠️" title="Search Console returned an error">
          <p className="break-words">{r.error}</p>
          <p className="mt-2 text-sm">Check that the service account email is added as a user of this property in Search Console, and that GSC_SITE_URL matches the property exactly.</p>
        </InfoBox>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Impressions" hint="Times the site appeared in Google results" value={r.totals.impressions} />
            <StatTile label="Clicks" value={r.totals.clicks} />
            <StatTile label="Click-through rate" value={r.totals.ctr} format={pct} />
            <StatTile label="Average position" hint="1 = top of the first page" value={r.totals.impressions ? r.totals.position : null} format={pos} />
          </div>
          {/* Two measures with different scales: two charts, never two y-axes. */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Impressions per day">
              <DailyColumns label="Impressions" data={r.daily.map((d) => ({ day: d.keys![0], value: d.impressions, extra: `pos ${pos(d.position)}` }))} height={150} />
            </Panel>
            <Panel title="Clicks per day">
              <DailyColumns label="Clicks" color="#2e7d6b" data={r.daily.map((d) => ({ day: d.keys![0], value: d.clicks, extra: `CTR ${pct(d.ctr)}` }))} height={150} />
            </Panel>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Top searches (queries)"><BarList rows={list(r.queries, (k) => k)} valueLabel="Clicks" empty="No searches with clicks or impressions yet." /></Panel>
            <Panel title="Top pages in Google"><BarList rows={list(r.pages, shortPage, (k) => k)} valueLabel="Clicks" /></Panel>
            <Panel title="Countries"><BarList rows={list(r.countries, countryName)} valueLabel="Clicks" /></Panel>
            <Panel title="Devices"><BarList rows={list(r.devices, (k) => k[0] + k.slice(1).toLowerCase())} valueLabel="Clicks" /></Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function SetupHelp() {
  return (
    <Panel title="Connect Google Search Console">
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Verify the website in <a className="font-semibold text-teal-dark underline" href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Google Search Console</a> (a Domain property is best).</li>
        <li>In <a className="font-semibold text-teal-dark underline" href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console</a>: create a project → enable the <b>Google Search Console API</b> → IAM &amp; Admin → Service accounts → create one → Keys → Add key → JSON.</li>
        <li>In Search Console → Settings → Users and permissions → <b>Add user</b>: paste the service account&apos;s email, permission <b>Restricted</b>.</li>
        <li>
          Add these environment variables (Vercel → Project → Settings → Environment Variables, and <code>.env.local</code> for local runs), then redeploy:
          <pre className="mt-2 overflow-x-auto rounded-xl bg-page p-3 text-xs">{`GOOGLE_SERVICE_ACCOUNT_EMAIL=…@….iam.gserviceaccount.com
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\n…\\n-----END PRIVATE KEY-----\\n"
GSC_SITE_URL=sc-domain:your-domain.com   # or https://your-domain.com/ for a URL-prefix property`}</pre>
        </li>
      </ol>
      <p className="mt-3 text-sm text-muted">The key stays on the server: it is never sent to the browser, and only admins can call the report.</p>
    </Panel>
  );
}
