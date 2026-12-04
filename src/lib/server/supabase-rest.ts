// Server-only helpers for route handlers. They call Supabase's REST API with
// the public anon key (plus, for admin checks, the caller's own access
// token), so Row Level Security still decides what is allowed. Import only
// from route handlers (src/app/api). No
// service_role key is used anywhere.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseReady = url.startsWith("https://") && anonKey.length > 0;

export function rest(path: string, init: RequestInit & { token?: string } = {}) {
  const { token, headers, ...rest } = init;
  return fetch(`${url}/rest/v1/${path}`, {
    ...rest,
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${token ?? anonKey}`,
      "content-type": "application/json",
      ...headers,
    },
    cache: "no-store",
  });
}

/** True when the request carries the access token of a confirmed admin
 * (checked by the database function is_admin()). */
export async function isAdminRequest(request: Request): Promise<boolean> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !supabaseReady) return false;
  try {
    const res = await rest("rpc/is_admin", { method: "POST", body: "{}", token });
    if (!res.ok) return false;
    return (await res.json()) === true;
  } catch {
    return false;
  }
}
