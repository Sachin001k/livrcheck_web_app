"use client";
// The admin panel's frame: sign-in form → admin check → sidebar + page.
// The real protection is in the database (is_admin() in every admin
// function and policy); this gate only decides what to show.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSession } from "@/components/session";
import { Logo } from "@/components/shell";
import { BigButton, Button, cx } from "@/components/ui";
import { isSupabaseConfigured } from "@/lib/supabase";
import { describeError, signInWithEmail, signOut } from "@/lib/auth";
import { checkIsAdmin } from "./admin-api";

const NAV = [
  { href: "/admin", label: "Overview", icon: "📊" },
  { href: "/admin/search", label: "Google Search", icon: "🔎" },
  { href: "/admin/content", label: "Page content", icon: "✏️" },
  { href: "/admin/admins", label: "Admins", icon: "🔐" },
] as const;

export function AdminFrame({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user.id;
  const [admin, setAdmin] = useState<{ user: string; ok: boolean | null; error?: string } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    checkIsAdmin().then(
      (ok) => alive && setAdmin({ user: userId, ok }),
      (e) => alive && setAdmin({ user: userId, ok: false, error: describeError(e, "Could not check admin access.") }),
    );
    return () => { alive = false; };
  }, [userId]);

  if (!isSupabaseConfigured) return <Centered><p>Supabase is not configured (.env.local).</p></Centered>;
  if (session === undefined) return <Centered><Spinner /></Centered>;
  if (!session) return <AdminLogin />;
  const mine = admin?.user === userId ? admin : null;
  if (!mine) return <Centered><Spinner /></Centered>;
  if (!mine.ok) {
    return (
      <Centered>
        <div className="text-5xl" aria-hidden>🔒</div>
        <h1 className="mt-3 text-2xl font-extrabold">No admin access</h1>
        <p className="mt-2 text-muted">
          {session.user.email ?? "This account"} is not on the admin list.
          {mine.error && <><br />{mine.error}</>}
        </p>
        <p className="mt-2 text-sm text-muted">
          Admins are added in Supabase (table <code>admin_users</code>) and must have confirmed their email.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/" className="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold text-teal-dark hover:bg-mint">Go to website</Link>
          <Button variant="outlined" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </Centered>
    );
  }
  return <AdminLayout email={session.user.email ?? ""}>{children}</AdminLayout>;
}

function AdminLayout({ email, children }: { email: string; children: ReactNode }) {
  const path = usePathname();
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[230px_1fr]">
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
        <div className="flex items-center gap-2 px-4 py-4">
          <Logo />
          <span className="rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-teal-dark">Admin</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible" aria-label="Admin">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cx(
                "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold",
                active(n.href) ? "bg-mint text-teal-dark" : "text-muted hover:bg-page hover:text-ink",
              )}
            >
              <span aria-hidden>{n.icon}</span>{n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-4 pt-4 text-xs text-muted lg:block">
          Signed in as<br /><span className="font-semibold break-all text-ink">{email}</span>
          <div className="mt-2"><Button variant="text" className="-ml-4" onClick={() => void signOut()}>Sign out</Button></div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 lg:px-8">{children}</main>
    </div>
  );
}

function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await signInWithEmail(email.trim(), password);
      if (error) throw error;
    } catch (err) {
      setError(describeError(err, "Could not sign in."));
    } finally {
      setBusy(false);
    }
  };
  const input = "w-full rounded-xl border border-line bg-white px-3 py-3 outline-none focus:border-teal-dark";
  return (
    <Centered>
      <form onSubmit={submit} className="w-full max-w-sm rounded-[20px] border border-line bg-white p-6 text-left shadow-sm">
        <div className="flex items-center gap-2"><Logo /><span className="rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-teal-dark">Admin</span></div>
        <h1 className="mt-4 text-xl font-extrabold">Admin sign-in</h1>
        <p className="text-sm text-muted">Use the LivrCheck account of an admin email.</p>
        <label className="mt-4 block text-sm font-semibold" htmlFor="admin-email">Email</label>
        <input id="admin-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        <label className="mt-3 block text-sm font-semibold" htmlFor="admin-password">Password</label>
        <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        {error && <p role="alert" className="mt-3 text-sm whitespace-pre-line text-high">{error}</p>}
        <BigButton type="submit" disabled={busy} className="mt-5">{busy ? "Signing in…" : "Sign in"}</BigButton>
        <p className="mt-3 text-center text-sm text-muted">
          Forgot the password? Reset it on the <Link href="/login" className="font-semibold text-teal-dark underline">normal login page</Link>.
        </p>
      </form>
    </Centered>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">{children}</div>;
}

function Spinner() {
  return <div className="size-8 animate-spin rounded-full border-[3px] border-line border-t-teal-dark" role="status" aria-label="Loading" />;
}
