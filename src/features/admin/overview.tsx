"use client";
// Admin → Overview: website visitors (from page_views) and app activity.
import { useMemo, useState } from "react";
import { useLoad } from "@/lib/data";
import { storage } from "@/lib/storage";
import { ErrorState, InfoBox, Skeleton } from "@/components/ui";
import { fetchAnalytics, fetchRecentSignups, rangeFor, type Breakdown } from "./admin-api";
import { BarList, DailyColumns, Panel, RangePicker, StatTile, num } from "./charts";

const RANGE_KEY = "admin_range_days";

/** The selected date range, remembered on this device. */
export function useAdminRange() {
  const [days, setDaysState] = useState<number>(() => {
    const saved = Number(storage.get(RANGE_KEY));
    return [1, 7, 30, 90, 365].includes(saved) ? saved : 30;
  });
  const setDays = (d: number) => { setDaysState(d); storage.set(RANGE_KEY, String(d)); };
  return { days, setDays };
}

const COUNTRY = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const LANG_NAMES: Record<string, string> = { en: "English", hi: "Hindi", ta: "Tamil", te: "Telugu", kn: "Kannada", ml: "Malayalam", mr: "Marathi", gu: "Gujarati", or: "Odia" };

const rows = (b: Breakdown[], name: (s: string) => string = (s) => s) =>
  b.map((r) => ({ name: name(r.name), value: r.visitors, detail: `${num(r.views)} views` }));

export function AdminOverview() {
  const { days, setDays } = useAdminRange();
  // Re-computed only when the range changes, so reloads keep the same window.
  const range = useMemo(() => rangeFor(days), [days]);
  const stats = useLoad(() => fetchAnalytics(range.from, range.to), [range.fromDay, days]);
  const signups = useLoad(() => fetchRecentSignups(15), []);
  const a = stats.data;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Overview</h1>
          <p className="text-sm text-muted">
            Website visitors and app activity · {range.fromDay} → {range.toDay} (India time)
            {a && <> · <span className="font-semibold text-ink">{num(a.active_now)}</span> on the site in the last 30 min</>}
          </p>
        </div>
        <RangePicker days={days} onChange={setDays} />
      </div>

      {stats.error && !a ? (
        <ErrorState error={stats.error} onRetry={stats.reload} />
      ) : !a ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={110} />)}</div>
      ) : (
        <div className="flex flex-col gap-4">
          {a.totals.views === 0 && a.previous.views === 0 && (
            <InfoBox tone="info" emoji="📭" title="No website visits recorded in this period yet">
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                <li>Visits are counted from the moment the admin migration was run and the new code was deployed; earlier visits can&apos;t be recovered.</li>
                <li>Visits from <code>localhost</code>, automated browsers and bots are not counted, and neither are the <code>/admin</code> pages.</li>
                <li>To test: open the live site in a private window, visit 2–3 pages, then reload this page.</li>
                <li>Still nothing? In Supabase → Table Editor, check that <code>page_views</code> exists. Ad blockers can also block counting for some visitors.</li>
              </ul>
            </InfoBox>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Visitors" hint="Different browsers/devices" value={a.totals.visitors} previous={a.previous.visitors} />
            <StatTile label="Page views" value={a.totals.views} previous={a.previous.views} />
            <StatTile label="Visits (sessions)" hint="A new visit starts after 30 idle minutes" value={a.totals.sessions} previous={a.previous.sessions} />
            <StatTile label="Bounce rate" hint="Visits that saw only one page" value={a.totals.bounce_rate} previous={a.previous.bounce_rate} format={(v) => `${v.toFixed(1)}%`} lowerIsBetter />
          </div>

          <Panel title="Visitors per day">
            <DailyColumns
              label="Visitors"
              data={a.daily.map((d) => ({ day: d.day, value: d.visitors, extra: `${num(d.views)} views` }))}
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Top pages"><BarList rows={rows(a.pages)} valueLabel="Visitors" /></Panel>
            <Panel title="Where visitors came from"><BarList rows={rows(a.referrers)} valueLabel="Visitors" /></Panel>
            <Panel title="Countries"><BarList rows={rows(a.countries, (c) => (c === "??" ? "Unknown" : COUNTRY?.of(c) ?? c))} valueLabel="Visitors" empty="Country is recorded once the site runs on Vercel (or behind Cloudflare)." /></Panel>
            <Panel title="Devices & browsers">
              <BarList rows={rows(a.devices, (d) => d[0].toUpperCase() + d.slice(1))} valueLabel="Visitors" />
              <div className="mt-4"><BarList rows={rows(a.browsers)} valueLabel="Visitors" limit={5} /></div>
            </Panel>
            <Panel title="Site language"><BarList rows={rows(a.languages, (l) => LANG_NAMES[l] ?? l)} valueLabel="Visitors" /></Panel>
            <Panel title="Campaigns (utm_source / medium / campaign)">
              <BarList rows={rows(a.campaigns)} valueLabel="Visitors" empty="No campaign links used yet. Add ?utm_source=whatsapp&utm_campaign=… to links you share." />
            </Panel>
          </div>

          <h2 className="mt-2 text-lg font-extrabold">App activity</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <StatTile label="Accounts (all time)" value={a.app.users_total} />
            <StatTile label="New sign-ups" value={a.app.users_new} />
            <StatTile label="Health checks (accounts)" value={a.app.checks} />
            <StatTile label="Health checks (guests)" value={a.app.guest_checks} />
            <StatTile label="Logins" value={a.app.logins} />
            <StatTile label="People who logged in" value={a.app.people_logged_in} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Sign-ups per day">
              <DailyColumns label="Sign-ups" color="#2e7d6b" data={a.signups_daily.map((d) => ({ day: d.day, value: d.count }))} height={140} />
            </Panel>
            <Panel title="Latest sign-ups">
              {signups.error ? <ErrorState error={signups.error} onRetry={signups.reload} /> : !signups.data ? <Skeleton height={200} /> : (
                <div className="max-h-[300px] overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-white text-xs text-muted"><tr><th className="py-1.5 pr-2">Name</th><th className="py-1.5 pr-2">Email / phone</th><th className="py-1.5">Joined</th></tr></thead>
                    <tbody>
                      {signups.data.map((s, i) => (
                        <tr key={i} className="border-t border-line/60">
                          <td className="py-1.5 pr-2">{s.full_name || <span className="text-muted">—</span>}</td>
                          <td className="py-1.5 pr-2 break-all">{s.email ?? s.phone ?? "—"}</td>
                          <td className="py-1.5 whitespace-nowrap text-muted">{new Date(s.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
