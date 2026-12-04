// Admin panel data. Everything goes through Supabase with the admin's own
// session; the database functions (is_admin, admin_analytics, …) refuse
// anyone who isn't on the admin list. See the migration
// supabase/migrations/20261204120000_admin_analytics_content.sql.
import { supabase } from "@/lib/supabase";
import { check } from "@/lib/data";

export async function checkIsAdmin(): Promise<boolean> {
  return check(await supabase().rpc("is_admin")) === true;
}

// ---------------------------------------------------------------- ranges

const IST_OFFSET = 330 * 60 * 1000;
const DAY = 86400000;

/** The last `days` calendar days in India time, ending now. */
export function rangeFor(days: number, now = Date.now()) {
  const istMidnight = Math.floor((now + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
  const from = new Date(istMidnight - (days - 1) * DAY);
  const to = new Date(now);
  const ymd = (d: Date) => new Date(d.getTime() + IST_OFFSET).toISOString().slice(0, 10);
  return { from, to, fromDay: ymd(from), toDay: ymd(to) };
}

// ---------------------------------------------------------------- site analytics

export interface Breakdown { name: string; views: number; visitors: number }
export interface PeriodTotals {
  views: number; visitors: number; sessions: number;
  bounce_rate: number | null; pages_per_session: number | null;
}
export interface Analytics {
  totals: PeriodTotals;
  previous: PeriodTotals;
  active_now: number;
  daily: { day: string; views: number; visitors: number }[];
  pages: Breakdown[]; referrers: Breakdown[]; campaigns: Breakdown[];
  countries: Breakdown[]; devices: Breakdown[]; browsers: Breakdown[]; languages: Breakdown[];
  app: { users_total: number; users_new: number; checks: number; guest_checks: number; logins: number; people_logged_in: number };
  signups_daily: { day: string; count: number }[];
}

export async function fetchAnalytics(from: Date, to: Date): Promise<Analytics> {
  return check(await supabase().rpc("admin_analytics", { p_from: from.toISOString(), p_to: to.toISOString() })) as Analytics;
}

export interface Signup { full_name: string | null; email: string | null; phone: string | null; created_at: string; last_sign_in_at: string | null }

export async function fetchRecentSignups(limit = 15): Promise<Signup[]> {
  return check(await supabase().rpc("admin_recent_signups", { p_limit: limit })) as Signup[];
}

// ---------------------------------------------------------------- search console

export interface GscRow { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }
export type SearchConsole =
  | { configured: false }
  | { configured: true; error: string }
  | {
      configured: true; site: string; totals: GscRow;
      daily: GscRow[]; queries: GscRow[]; pages: GscRow[]; countries: GscRow[]; devices: GscRow[];
    };

export async function fetchSearchConsole(fromDay: string, toDay: string): Promise<SearchConsole> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Not signed in");
  const res = await fetch(`/api/admin/search-console?from=${fromDay}&to=${toDay}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 403) throw new Error("Admins only");
  if (!res.ok && !json.error) throw new Error(`Search Console request failed (${res.status})`);
  return json as SearchConsole;
}

// ---------------------------------------------------------------- admins

export interface AdminUser { email: string; note: string | null; added_at: string }

export async function fetchAdmins(): Promise<AdminUser[]> {
  return check(await supabase().from("admin_users").select("email, note, added_at").order("added_at")) as AdminUser[];
}

export async function addAdmin(email: string, note: string): Promise<void> {
  check(await supabase().from("admin_users").insert({ email: email.trim().toLowerCase(), note: note.trim() || null }));
}

export async function removeAdmin(email: string): Promise<void> {
  check(await supabase().from("admin_users").delete().eq("email", email));
}
