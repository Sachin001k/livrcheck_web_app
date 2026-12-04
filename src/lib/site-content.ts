// Page text edited in the admin panel (table site_content, readable by
// everyone). Loaded once per page load and merged over the built-in text by
// src/lib/i18n.tsx. The last copy is kept in localStorage so returning
// visitors see edited text straight away, before the fresh copy arrives.
import { supabase, isSupabaseConfigured } from "./supabase";
import { setContentOverrides } from "./i18n";
import { storage } from "./storage";
import { fetchAllRows } from "./data";

export interface ContentRow { lang: string; key: string; value: string; updated_at?: string }

const CACHE_KEY = "site_content_v1";
let started = false;

/** Loads the overrides (once per page load; call again with force after editing). */
export async function loadSiteContent(force = false): Promise<void> {
  if (!isSupabaseConfigured || (started && !force)) return;
  if (!started) {
    started = true;
    const cached = storage.getJson<ContentRow[]>(CACHE_KEY);
    if (Array.isArray(cached)) setContentOverrides(cached);
  }
  try {
    const rows = (await fetchAllRows(() =>
      supabase().from("site_content").select("lang, key, value").order("lang").order("key"),
    )) as unknown as ContentRow[];
    storage.setJson(CACHE_KEY, rows);
    setContentOverrides(rows);
  } catch (e) {
    // The table may not exist yet (migration not run) — built-in text stays.
    console.warn("Could not load site content", e);
  }
}

// ---------------------------------------------------------------- admin edits

export async function fetchContentRows(lang: string): Promise<ContentRow[]> {
  return (await fetchAllRows(() =>
    supabase().from("site_content").select("lang, key, value, updated_at").eq("lang", lang).order("key"),
  )) as unknown as ContentRow[];
}

export async function saveContent(lang: string, key: string, value: string): Promise<void> {
  const { error } = await supabase().from("site_content").upsert({ lang, key, value }, { onConflict: "lang,key" });
  if (error) throw error;
  await loadSiteContent(true);
}

/** Removes the override, so the built-in text shows again. */
export async function resetContent(lang: string, key: string): Promise<void> {
  const { error } = await supabase().from("site_content").delete().eq("lang", lang).eq("key", key);
  if (error) throw error;
  await loadSiteContent(true);
}
