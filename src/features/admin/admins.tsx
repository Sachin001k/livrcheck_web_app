"use client";
// Admin → Admins: who can open the admin panel.
import { useState, type FormEvent } from "react";
import { useLoad } from "@/lib/data";
import { describeError } from "@/lib/auth";
import { useSession } from "@/components/session";
import { Button, ErrorState, Skeleton, useToast } from "@/components/ui";
import { addAdmin, fetchAdmins, removeAdmin } from "./admin-api";
import { Panel } from "./charts";

export function AdminAdmins() {
  const toast = useToast();
  const { session } = useSession();
  const me = session?.user.email?.toLowerCase();
  const admins = useLoad(fetchAdmins, []);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await addAdmin(email, note);
      setEmail("");
      setNote("");
      admins.reload();
      toast("Admin added");
    } catch (err) {
      toast(describeError(err, "Could not add admin (already on the list?)"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (target: string) => {
    if (!window.confirm(`Remove ${target} from the admins?`)) return;
    try {
      await removeAdmin(target);
      admins.reload();
      toast("Admin removed");
    } catch (err) {
      toast(describeError(err, "Could not remove admin."));
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-1 text-2xl font-extrabold">Admins</h1>
      <p className="mb-5 text-sm text-muted">
        People on this list can open the admin panel once they sign in with a LivrCheck account using this email (and have confirmed it).
      </p>
      <Panel title="Admin emails">
        {admins.error && !admins.data ? <ErrorState error={admins.error} onRetry={admins.reload} /> : !admins.data ? <Skeleton height={120} /> : (
          <ul className="divide-y divide-line/70">
            {admins.data.map((a) => (
              <li key={a.email} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="font-semibold break-all">{a.email}{a.email === me && <span className="ml-2 text-xs text-muted">(you)</span>}</div>
                  <div className="text-xs text-muted">{a.note ? `${a.note} · ` : ""}added {new Date(a.added_at).toLocaleDateString("en-IN")}</div>
                </div>
                <Button variant="outlined" disabled={a.email === me} title={a.email === me ? "You can't remove yourself" : undefined} onClick={() => void remove(a.email)}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Add an admin" className="mt-4">
        <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
          <input type="email" required placeholder="email@example.com" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-11 flex-1 rounded-xl border border-line px-3" />
          <input placeholder="Note (optional)" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-11 rounded-xl border border-line px-3 sm:w-44" />
          <Button variant="filled" type="submit" disabled={busy}>Add</Button>
        </form>
      </Panel>
    </div>
  );
}
