// GET /api/admin/search-console?from=YYYY-MM-DD&to=YYYY-MM-DD
// Google Search Console numbers for the admin dashboard. Admins only: the
// caller sends their Supabase access token and is_admin() must say yes.
import { isAdminRequest } from "@/lib/server/supabase-rest";
import { searchConsoleConfigured, searchConsoleReport } from "@/lib/server/search-console";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) {
    return Response.json({ error: "Admins only" }, { status: 403 });
  }
  if (!searchConsoleConfigured) {
    return Response.json({ configured: false });
  }
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
    return Response.json({ error: "from/to must be YYYY-MM-DD" }, { status: 400 });
  }
  try {
    const report = await searchConsoleReport(from, to);
    return Response.json({ configured: true, ...report }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return Response.json({ configured: true, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
