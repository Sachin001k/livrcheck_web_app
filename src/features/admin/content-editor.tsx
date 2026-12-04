"use client";
// Admin → Page content: change any text on the website, per language.
// Every text on the site has a key (e.g. web_heroTitle); an edit is saved in
// site_content and shown instead of the built-in text. "Reset" deletes the
// edit and the built-in text shows again.
import { useEffect, useMemo, useState } from "react";
import { LANGUAGES, builtInText, englishKeys, type Lang } from "@/lib/i18n";
import { fetchContentRows, resetContent, saveContent, type ContentRow } from "@/lib/site-content";
import { useLoad } from "@/lib/data";
import { describeError } from "@/lib/auth";
import { Button, ErrorState, Skeleton, cx, useToast } from "@/components/ui";

/** Sections of the site, by key prefix. */
interface Section { id: string; label: string; prefixes: string[]; view?: string }
const SECTIONS: Section[] = [
  { id: "web", label: "Website — home page, header, footer", prefixes: ["web_"], view: "/" },
  { id: "gd", label: "Liver guide", prefixes: ["gd_"], view: "/guide" },
  { id: "sv", label: "Health check — questions & results", prefixes: ["sv_"], view: "/check" },
  { id: "hm", label: "Dashboard (home after login)", prefixes: ["hm_"], view: "/dashboard" },
  { id: "dl", label: "Daily check-in", prefixes: ["dl_"], view: "/dashboard" },
  { id: "ml", label: "Meals & foods", prefixes: ["ml_"], view: "/dashboard" },
  { id: "rw", label: "Rewards", prefixes: ["rw_"], view: "/rewards" },
  { id: "pf", label: "Profile & settings", prefixes: ["pf_"], view: "/profile" },
  { id: "pp", label: "Privacy policy", prefixes: ["pp_"], view: "/privacy" },
  { id: "au", label: "Login & error messages", prefixes: ["au_", "er_"], view: "/login" },
];
const OTHER: Section = { id: "other", label: "Other app text", prefixes: [] };
const ALL_SECTIONS: Section[] = [...SECTIONS, OTHER];

const sectionOf = (key: string) =>
  SECTIONS.find((s) => s.prefixes.some((p) => key.startsWith(p)))?.id ?? OTHER.id;

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const PAGE = 40;

export function AdminContentEditor() {
  const [lang, setLang] = useState<Lang>("en");
  const [section, setSection] = useState("web");
  const [search, setSearch] = useState("");
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const data = useLoad(async () => {
    const [builtIn, english, rows] = await Promise.all([builtInText(lang), builtInText("en"), fetchContentRows(lang)]);
    return { builtIn, english, rows };
  }, [lang]);

  // Local copy of the edits, updated as the admin saves/resets.
  const [edits, setEdits] = useState<Record<string, ContentRow>>({});
  useEffect(() => {
    if (data.data) setEdits(Object.fromEntries(data.data.rows.map((r) => [r.key, r]))); // eslint-disable-line react-hooks/set-state-in-effect
  }, [data.data]);
  useEffect(() => setShown(PAGE), [lang, section, search, onlyEdited]); // eslint-disable-line react-hooks/set-state-in-effect

  const keys = useMemo(() => englishKeys(), []);
  const counts = useMemo(() => {
    const c: Record<string, { all: number; edited: number }> = {};
    for (const k of keys) {
      const s = sectionOf(k);
      c[s] ??= { all: 0, edited: 0 };
      c[s].all++;
      if (edits[k]) c[s].edited++;
    }
    return c;
  }, [keys, edits]);

  const list = useMemo(() => {
    if (!data.data) return [];
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      if (!q && sectionOf(k) !== section) return false; // search looks everywhere
      if (onlyEdited && !edits[k]) return false;
      if (!q) return true;
      const text = `${k} ${data.data!.builtIn[k] ?? ""} ${data.data!.english[k] ?? ""} ${edits[k]?.value ?? ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [keys, section, search, onlyEdited, edits, data.data]);

  const current = ALL_SECTIONS.find((s) => s.id === section);
  const totalEdited = Object.keys(edits).length;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4">
        <h1 className="text-2xl font-extrabold">Page content</h1>
        <p className="text-sm text-muted">
          Change any text on the website and app pages. Edits show to visitors straight away (on their next page load) and
          can be reset to the original at any time. {totalEdited > 0 && <b className="text-ink">{totalEdited} edited in this language.</b>}
        </p>
      </div>

      <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-line bg-page/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
        <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="min-h-10 rounded-xl border border-line bg-white px-3 text-sm font-semibold">
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
        <select aria-label="Section" value={section} onChange={(e) => setSection(e.target.value)} disabled={!!search.trim()} className="min-h-10 max-w-full rounded-xl border border-line bg-white px-3 text-sm font-semibold disabled:opacity-50">
          {ALL_SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({counts[s.id]?.all ?? 0}{counts[s.id]?.edited ? `, ${counts[s.id].edited} edited` : ""})
            </option>
          ))}
        </select>
        <input
          type="search"
          placeholder="Search all text…"
          aria-label="Search text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-sm"
        />
        <label className="flex items-center gap-1.5 text-sm font-semibold">
          <input type="checkbox" checked={onlyEdited} onChange={(e) => setOnlyEdited(e.target.checked)} className="size-4 accent-teal-dark" />
          Edited only
        </label>
        {current?.view && !search.trim() && (
          <a href={current.view} target="_blank" rel="noreferrer" className="text-sm font-semibold text-teal-dark hover:underline">View page ↗</a>
        )}
      </div>

      {data.error && !data.data ? (
        <ErrorState error={data.error} onRetry={data.reload} />
      ) : !data.data ? (
        <div className="flex flex-col gap-3">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} height={120} />)}</div>
      ) : list.length === 0 ? (
        <p className="py-10 text-center text-muted">No text matches.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">{list.length} texts</p>
          {list.slice(0, shown).map((k) => (
            <ContentItem
              key={`${lang}:${k}`}
              lang={lang}
              k={k}
              builtIn={data.data!.builtIn[k] ?? data.data!.english[k] ?? ""}
              english={lang === "en" ? null : data.data!.english[k] ?? null}
              edit={edits[k] ?? null}
              onSaved={(row) => setEdits((e) => {
                const next = { ...e };
                if (row) next[k] = row; else delete next[k];
                return next;
              })}
            />
          ))}
          {list.length > shown && (
            <Button variant="outlined" className="self-center" onClick={() => setShown((s) => s + PAGE)}>
              Show more ({list.length - shown} left)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ContentItem({ lang, k, builtIn, english, edit, onSaved }: {
  lang: Lang; k: string; builtIn: string; english: string | null; edit: ContentRow | null;
  onSaved: (row: ContentRow | null) => void;
}) {
  const toast = useToast();
  const live = edit?.value ?? builtIn;
  const [value, setValue] = useState(live);
  const [busy, setBusy] = useState(false);
  const dirty = value !== live;
  const missing = placeholders(builtIn).filter((p) => !placeholders(value).includes(p));
  const rows = Math.min(12, Math.max(2, Math.ceil(value.length / 90) + (value.match(/\n/g)?.length ?? 0)));

  const save = async () => {
    setBusy(true);
    try {
      if (value === builtIn) {
        // Same as the original: no edit needed.
        if (edit) await resetContent(lang, k);
        onSaved(null);
      } else {
        await saveContent(lang, k, value);
        onSaved({ lang, key: k, value, updated_at: new Date().toISOString() });
      }
      toast("Saved");
    } catch (e) {
      toast(describeError(e, "Could not save."));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm("Go back to the original text?")) return;
    setBusy(true);
    try {
      await resetContent(lang, k);
      setValue(builtIn);
      onSaved(null);
      toast("Reset to original");
    } catch (e) {
      toast(describeError(e, "Could not reset."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx("rounded-[18px] border bg-white p-3.5", edit ? "border-teal-light" : "border-line/70")}>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <code className="text-xs text-muted">{k}</code>
        {edit && (
          <span className="rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-teal-dark">
            Edited{edit.updated_at ? ` · ${new Date(edit.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
          </span>
        )}
      </div>
      {english && <p className="mb-1 text-xs text-muted"><b>English:</b> {english}</p>}
      <textarea
        aria-label={`Text for ${k}`}
        value={value}
        rows={rows}
        onChange={(e) => setValue(e.target.value)}
        className="w-full resize-y rounded-xl border border-line px-3 py-2 text-[15px] outline-none focus:border-teal-dark"
      />
      {edit && <p className="mt-1 text-xs text-muted"><b>Original:</b> {builtIn}</p>}
      {missing.length > 0 && (
        <p className="mt-1 text-xs font-semibold text-high">
          Keep {missing.map((p) => `{${p}}`).join(", ")} in the text — it is filled in automatically (a name, number or date).
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="filled" disabled={!dirty || busy || !value.trim()} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button>
        {dirty && <Button variant="text" disabled={busy} onClick={() => setValue(live)}>Undo changes</Button>}
        {edit && <Button variant="outlined" disabled={busy} onClick={() => void reset()}>Reset to original</Button>}
      </div>
    </div>
  );
}
