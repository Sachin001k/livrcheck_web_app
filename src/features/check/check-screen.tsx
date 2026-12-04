"use client";
// Port of lib/survey/health_survey_screen.dart — the one-question-per-screen
// health check in the Check tab. In-progress answers are kept in
// sessionStorage (the app keeps them alive in an IndexedStack), and browser
// Back steps to the previous question / closes the results.
// With `guest`, anyone can take the check without an account: they give a
// name (and optionally an email) first, and the result goes to
// guest_survey_responses instead of their profile.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getLang, useT } from "@/lib/i18n";
import { useLoad, type Profile } from "@/lib/data";
import { describeError } from "@/lib/auth";
import { useSession } from "@/components/session";
import { BigButton, ProgressBar, ScoreRing, SurfaceCard, cx, haptic } from "@/components/ui";
import { assess, plateletsToG, type Answers, type AssessmentResult } from "./assess";
import { BodyMap } from "./body-map";
import { kDisclaimer, kHigh, kModDark, scoreColor, shortDate, tierText, trText } from "./health-ui";
import {
  isValidEmail, lastEntry, loadProgress, newSaveProgress, saveGuestResult, saveResult,
  type GuestInfo, type ProgressData, type ScoreEntry,
} from "./progress-store";
import { toggleMulti, visibleQuestions, type Opt, type Question } from "./questions";
import { ResultsView } from "./results";
import type { LabReport } from "./lab-report";
import { ReportError, readLabReport } from "./lab-report-pdf";

/** How often we suggest re-taking the check (the plan says 3 months). */
const RECHECK_DAYS = 90;

type Labs = {
  ast: number | null; alt: number | null; plt: number | null;
  unit: string; skip: Record<string, boolean>; unitPicked?: boolean;
};

interface Stored {
  started: boolean;
  step: number;
  answers: Answers;
  fromProfile: Record<string, number>;
  /** Guest mode only: who is taking the check. */
  guest?: GuestInfo;
}

type ResultsState = {
  result: AssessmentResult;
  takenAt?: Date;
  fresh: boolean;
  saveError: string | null;
  retry?: () => Promise<string | null>;
};

const storeKey = (uid: string) => `livrcheck_check_${uid}`;
function readStored(uid: string): Stored | null {
  try {
    const raw = sessionStorage.getItem(storeKey(uid));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}
function writeStored(uid: string, s: Stored) {
  try { sessionStorage.setItem(storeKey(uid), JSON.stringify(s)); } catch { /* ignore */ }
}

const noProgress = async (): Promise<ProgressData> => ({ history: [] });

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Pre-fills what the profile already knows; the user only confirms. With
 * `old`, only fields that differ from `old` are applied. */
function prefill(a: Answers, fromProfile: Record<string, number>, p: Profile, old?: Profile) {
  if (!old || p.gender !== old.gender) {
    if (p.gender === "male") a.sex = "m";
    if (p.gender === "female") a.sex = "f";
  }
  const stat = (k: string, value: number | null, oldValue: number | null | undefined, min: number, max: number) => {
    if (value == null || (old && value === oldValue)) return;
    const v = Math.round(clamp(value, min, max));
    a[k] = v;
    fromProfile[k] = v;
  };
  stat("age", p.age, old?.age, 18, 90);
  stat("height", p.heightCm, old?.heightCm, 130, 210);
  stat("weight", p.weightKg, old?.weightKg, 30, 180);
}

/** Pushes one history entry while `active`, so browser Back calls onBack
 * instead of leaving the page; re-armed after each Back while still active. */
function useBackGuard(active: boolean, onBack: () => void) {
  const pushed = useRef(false);
  const ignoreNext = useRef(false);
  const onBackRef = useRef(onBack);
  const [rearm, setRearm] = useState(0);
  useEffect(() => { onBackRef.current = onBack; });

  useEffect(() => {
    if (active && !pushed.current) {
      window.history.pushState({ lcCheckGuard: true }, "");
      pushed.current = true;
    } else if (!active && pushed.current) {
      // Left by a button: drop the guard entry we added.
      pushed.current = false;
      ignoreNext.current = true;
      window.history.back();
    }
  }, [active, rearm]);

  useEffect(() => {
    const h = () => {
      if (ignoreNext.current) { ignoreNext.current = false; return; }
      if (!pushed.current) return;
      pushed.current = false;
      onBackRef.current();
      setRearm((n) => n + 1);
    };
    window.addEventListener("popstate", h);
    return () => window.removeEventListener("popstate", h);
  }, []);

  /** Forget the guard entry without going back (the caller replaces it). */
  return useCallback(() => { pushed.current = false; }, []);
}

export function CheckScreen({ guest = false }: { guest?: boolean }) {
  const { t, tf } = useT();
  const router = useRouter();
  const session = useSession();
  const reloadProfile = session.reloadProfile;
  // Signed in, the Gate only shows this page once the profile is complete.
  const profile = guest ? null : session.profile;
  const storeId = profile?.id ?? "guest";

  const [state, setState] = useState<Stored>(() => {
    const stored = typeof window === "undefined" ? null : readStored(storeId);
    if (stored) return stored;
    const answers: Answers = {};
    const fromProfile: Record<string, number> = {};
    if (profile) prefill(answers, fromProfile, profile);
    return { started: false, step: 0, answers, fromProfile, guest: guest ? { name: "", email: "" } : undefined };
  });
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<ResultsState | null>(null);
  const advancing = useRef(false);
  const { started, step, answers: a } = state;

  useEffect(() => writeStored(storeId, state), [storeId, state]);

  // Pick up profile edits (only the fields that changed).
  const prevProfile = useRef(profile);
  useEffect(() => {
    const old = prevProfile.current;
    prevProfile.current = profile;
    if (old === profile || !profile) return;
    setState((s) => {
      const answers = { ...s.answers };
      const fromProfile = { ...s.fromProfile };
      prefill(answers, fromProfile, profile, old ?? undefined);
      return { ...s, answers, fromProfile };
    });
  }, [profile]);

  const last = useLoad(guest ? noProgress : loadProgress);
  const lastCheck = last.data ? lastEntry(last.data) : null;

  const visible = visibleQuestions(a);
  const setAnswer = (k: string, v: unknown) => setState((s) => ({ ...s, answers: { ...s.answers, [k]: v } }));

  useEffect(() => { window.scrollTo({ top: 0 }); }, [step, started, results]);

  const start = () => {
    setState((s) => {
      // Keep earlier lifestyle answers for a quick re-check, but always ask
      // about the blood report again. Body stats come fresh from the profile.
      const answers = { ...s.answers };
      const fromProfile = { ...s.fromProfile };
      if (profile) prefill(answers, fromProfile, profile);
      delete answers.hasReport;
      delete answers.labs;
      return { ...s, started: true, step: 0, answers, fromProfile };
    });
  };

  const back = useCallback(() => {
    setState((s) => (s.step === 0 ? { ...s, started: false } : { ...s, step: s.step - 1 }));
  }, []);

  const finish = async (answers: Answers = a) => {
    if (saving) return;
    const input: Answers = { ...answers };
    if (input.hasReport !== "yes") delete input.labs;
    const result = assess(input);
    // Body stats left at the pre-filled value aren't written back, so the
    // profile's real value (e.g. 200 kg, beyond the slider) is kept.
    const skip = new Set(
      Object.entries(state.fromProfile).filter(([k, v]) => input[k] === v).map(([k]) => k),
    );
    const unknownError = t("sv_unknownError");
    setSaving(true);
    if (guest) {
      // Best effort: the result is shown either way.
      try {
        await saveGuestResult(result, input, state.guest ?? { name: "", email: "" }, getLang());
      } catch (e) {
        console.warn("Could not save guest check", e);
      }
      setSaving(false);
      setState((s) => ({ ...s, started: false, step: 0 }));
      setResults({ result, fresh: true, saveError: null });
      return;
    }
    // Shared by the first try and every retry, so rows aren't inserted twice.
    const progress = newSaveProgress();
    const save = async (): Promise<string | null> => {
      try {
        await saveResult(result, input, { progress, skipProfileStats: skip });
        await reloadProfile();
        return null;
      } catch (e) {
        return describeError(e, unknownError);
      }
    };
    const error = await save();
    setSaving(false);
    setState((s) => ({ ...s, started: false, step: 0 }));
    setResults({ result, fresh: true, saveError: error, retry: save });
  };

  const next = () => {
    if (step >= visible.length - 1) void finish();
    else setState((s) => ({ ...s, step: s.step + 1 }));
  };

  const releaseGuard = useBackGuard((started && !saving) || results !== null, () => {
    if (results) setResults(null);
    else back();
  });

  // Laptop/desktop: number keys pick an option, Enter presses the main button.
  useEffect(() => {
    if (!started || results || saving) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select")) return;
      if (/^[1-9]$/.test(e.key)) {
        const btn = document.querySelector<HTMLButtonElement>(`[data-option-key="${e.key}"]`);
        if (btn) { e.preventDefault(); btn.click(); }
      } else if (e.key === "Enter" && !el?.closest("button, a")) {
        const main = document.querySelector<HTMLButtonElement>("[data-check-main]:not(:disabled)");
        if (main) { e.preventDefault(); main.click(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, results, saving]);

  if (saving) {
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-4" role="status">
        <span className="size-10 animate-spin rounded-full border-4 border-mint border-t-teal-dark" />
        <span>{t("sv_savingResults")}</span>
      </div>
    );
  }

  if (results) {
    return (
      <ResultsView
        result={results.result}
        takenAt={results.takenAt}
        saveError={results.saveError}
        onRetrySave={results.fresh ? results.retry : undefined}
        guestName={guest ? state.guest?.name.trim() : undefined}
        onTrackHabits={guest ? () => {
          releaseGuard();
          setResults(null);
          router.push("/signup");
        } : results.fresh ? () => {
          // Replace the guard entry with Profile, so Back returns to Check.
          releaseGuard();
          setResults(null);
          router.replace("/profile");
        } : undefined}
        onClose={() => setResults(null)}
      />
    );
  }

  if (!started) {
    return (
      <Intro
        last={lastCheck}
        guest={state.guest}
        onGuestChange={(g) => setState((s) => ({ ...s, guest: g }))}
        onStart={start}
        onOpenLast={(e) => e.result && setResults({ result: e.result, takenAt: e.date, fresh: false, saveError: null })}
      />
    );
  }

  const idx = Math.min(step, visible.length - 1);
  const q = visible[idx];

  let body: React.ReactNode;
  if (q.type === "choice") {
    const opts = q.options!(a);
    body = (
      <div className={cx("grid gap-2.5", opts.length > 2 && "sm:grid-cols-2")}>
        {opts.map((o, i) => (
          <OptionCard
            key={o.v}
            n={i + 1}
            opt={o}
            selected={a[q.id] === o.v}
            onTap={async () => {
              if (advancing.current) return;
              haptic();
              const updated = { ...a, [q.id]: o.v };
              setAnswer(q.id, o.v);
              advancing.current = true;
              await new Promise((r) => setTimeout(r, 220)); // let the tick show
              advancing.current = false;
              // The answer may change which questions follow (e.g. "labs").
              if (idx >= visibleQuestions(updated).length - 1) void finish(updated);
              else setState((s) => ({ ...s, step: idx + 1 }));
            }}
          />
        ))}
      </div>
    );
  } else if (q.type === "multi") {
    const opts = q.options!(a);
    // Drop earlier picks no longer offered (e.g. PCOS after changing sex).
    const cur = (Array.isArray(a[q.id]) ? (a[q.id] as string[]) : []).filter((x) => opts.some((o) => o.v === x));
    body = (
      <div className="flex flex-col gap-2.5">
        <div className={cx("grid gap-2.5", opts.length > 2 && "sm:grid-cols-2")}>
          {opts.map((o, i) => (
            <OptionCard key={o.v} n={i + 1} opt={o} selected={cur.includes(o.v)} onTap={() => { haptic(); setAnswer(q.id, toggleMulti(cur, o, opts)); }} />
          ))}
        </div>
        <BigButton data-check-main className="mt-2" disabled={cur.length === 0} onClick={() => { setAnswer(q.id, cur); next(); }}>
          {t("continueButton")}
        </BigButton>
      </div>
    );
  } else if (q.type === "slider") {
    body = <SliderStep key={q.id} q={q} answers={a} setAnswer={setAnswer} onNext={next} />;
  } else {
    const labs: Labs = (a.labs as Labs | undefined) ?? { ast: null, alt: null, plt: null, unit: "lakh", skip: {} };
    body = <LabsStep labs={labs} onChange={(l) => setAnswer("labs", l)} onDone={() => void finish()} />;
  }

  return (
    <div className="mx-auto w-full max-w-[760px] pb-10">
      <div className="flex items-center gap-3">
        <button
          onClick={back}
          aria-label={t("sv_back")}
          title={t("sv_back")}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-mint text-xl text-teal-dark hover:bg-[#d6ece6]"
        >
          ‹
        </button>
        <ProgressBar value={idx / visible.length} className="h-2" />
        <span className="shrink-0 text-xs text-muted">{tf("sv_stepOf", { n: idx + 1, total: visible.length })}</span>
      </div>
      <SurfaceCard key={q.id} className="mt-4 animate-fade-up !p-5 sm:!p-8">
        <h2 className="text-2xl font-bold sm:text-3xl">{t(q.title)}</h2>
        {q.why && <div className="mt-3 rounded-[14px] bg-mint p-3.5 text-teal-dark">{t(q.why)}</div>}
        <div className="mt-[18px] sm:mt-6">{body}</div>
      </SurfaceCard>
      {(q.type === "choice" || q.type === "multi") && (
        <p className="mt-3 hidden text-center text-sm text-muted lg:block">{t("web_keyHint")}</p>
      )}
    </div>
  );
}

function Intro({ last, guest, onGuestChange, onStart, onOpenLast }: {
  last: ScoreEntry | null;
  /** Guest mode: name/email form. */
  guest?: GuestInfo;
  onGuestChange: (g: GuestInfo) => void;
  onStart: () => void;
  onOpenLast: (e: ScoreEntry) => void;
}) {
  const { t } = useT();
  const points = ["sv_introPoint1", "sv_introPoint2", "sv_introPoint3"];
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const nameOk = !guest || guest.name.trim().length > 0;
  const emailOk = !guest || guest.email.trim() === "" || isValidEmail(guest.email);
  const startGuest = () => {
    setTried(true);
    if (nameOk && emailOk && agreed) onStart();
  };
  return (
    <div className="mx-auto w-full max-w-[1040px] pb-10 animate-fade-up">
      <div className="grid gap-5 lg:grid-cols-2 lg:items-stretch lg:gap-8">
        {/* What the check is: a banner on phones, a full panel on wide screens. */}
        <section className="flex flex-col rounded-[24px] bg-gradient-to-br from-teal-dark to-teal-light p-6 text-white sm:p-8">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-[28px] leading-tight font-extrabold sm:text-4xl">{t("sv_introTitle")}</h1>
              <p className="mt-2 text-lg text-white/85">{t("sv_introSubtitle")}</p>
            </div>
            <BodyMap className="w-[84px] shrink-0 rounded-2xl bg-white/90 p-1.5 lg:hidden" />
          </div>
          <ul className="mt-6 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-lg">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm" aria-hidden>✓</span>
                <span>{t(p)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden flex-1 items-end justify-center lg:flex">
            <BodyMap className="w-[190px] rounded-[28px] bg-white/90 p-3 shadow-xl" />
          </div>
        </section>

        <div className="flex flex-col gap-4">
          {last && <LastCheckCard entry={last} onOpen={() => onOpenLast(last)} />}
          <SurfaceCard className="!p-6 sm:!p-8">
            <h2 className="text-xl font-extrabold">{t(guest ? "web_guestFormTitle" : "sv_startCheck")}</h2>
            {guest ? (
              <GuestForm guest={guest} onChange={onGuestChange} agreed={agreed} onAgreed={setAgreed}
                showErrors={tried} nameOk={nameOk} emailOk={emailOk} onSubmit={startGuest} />
            ) : (
              <BigButton className="mt-5" onClick={onStart}>{t("sv_startCheck")}</BigButton>
            )}
          </SurfaceCard>
          {guest && (
            <p className="text-center text-sm text-muted">
              {t("web_guestHaveAccount")}{" "}
              <Link href="/login?next=%2Fcheck" className="font-semibold text-teal-dark hover:underline">{t("web_login")}</Link>
            </p>
          )}
          <p className="text-xs text-muted">{t(kDisclaimer)}</p>
        </div>
      </div>
    </div>
  );
}

/** Name (required), email (optional) and privacy consent before a guest check. */
function GuestForm({ guest, onChange, agreed, onAgreed, showErrors, nameOk, emailOk, onSubmit }: {
  guest: GuestInfo; onChange: (g: GuestInfo) => void;
  agreed: boolean; onAgreed: (v: boolean) => void;
  showErrors: boolean; nameOk: boolean; emailOk: boolean; onSubmit: () => void;
}) {
  const { t } = useT();
  const input = "mt-1 w-full rounded-xl border bg-white px-3 py-3 text-base text-ink outline-none focus:border-teal-dark";
  const err = (show: boolean, key: string, id: string) =>
    show ? <span id={id} className="mt-1 block text-sm" style={{ color: kHigh }}>{t(key)}</span> : null;
  return (
    <form className="mt-5 flex flex-col gap-4" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <label className="block text-[15px] font-semibold">
        {t("web_guestName")}
        <input
          value={guest.name} maxLength={100} autoComplete="name"
          onChange={(e) => onChange({ ...guest, name: e.target.value })}
          placeholder={t("web_guestNameHint")}
          aria-invalid={showErrors && !nameOk} aria-describedby="guest-name-err"
          className={cx(input, showErrors && !nameOk ? "border-[#C4513A]" : "border-line")}
        />
        {err(showErrors && !nameOk, "web_guestNameError", "guest-name-err")}
      </label>
      <label className="block text-[15px] font-semibold">
        {t("web_guestEmail")} <span className="font-normal text-muted">({t("web_optional")})</span>
        <input
          type="email" inputMode="email" value={guest.email} maxLength={254} autoComplete="email"
          onChange={(e) => onChange({ ...guest, email: e.target.value })}
          placeholder="name@example.com"
          aria-invalid={showErrors && !emailOk} aria-describedby="guest-email-err"
          className={cx(input, showErrors && !emailOk ? "border-[#C4513A]" : "border-line")}
        />
        {err(showErrors && !emailOk, "web_guestEmailError", "guest-email-err")}
      </label>
      <p className="text-sm text-muted">{t("web_guestForSomeone")}</p>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={agreed} onChange={(e) => onAgreed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-dark" />
        <span>
          {t("web_guestConsent")}{" "}
          <Link href="/privacy" target="_blank" className="font-semibold text-teal-dark underline">{t("web_footerPrivacy")}</Link>
        </span>
      </label>
      {err(showErrors && !agreed, "web_guestConsentError", "guest-consent-err")}
      <BigButton className="mt-1" type="submit">{t("sv_startCheck")}</BigButton>
    </form>
  );
}

/** "Your last check": score, date, when the next one is due, and a link to the results. */
function LastCheckCard({ entry, onOpen }: { entry: ScoreEntry; onOpen: () => void }) {
  const { t, tf } = useT();
  const [now] = useState(() => Date.now());
  const daysSince = Math.floor((now - entry.date.getTime()) / 86400000);
  const daysLeft = RECHECK_DAYS - daysSince;
  return (
    <SurfaceCard className="flex items-center gap-3.5">
      <ScoreRing value={entry.score} size={64} stroke={7} color={scoreColor(entry.score)} track="#dbe5e2">
        <span className="text-xl font-extrabold">{entry.score}</span>
      </ScoreRing>
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">{t("lastCheckTitle")}</div>
        <div className="text-[15px] font-bold">
          {entry.tier ? `${tierText(t, entry.tier)} · ` : ""}{shortDate(t, entry.date)}
        </div>
        <div className="mt-0.5 text-xs" style={{ color: daysLeft <= 0 ? kModDark : undefined }}>
          <span className={daysLeft <= 0 ? "" : "text-muted"}>
            {daysLeft <= 0 ? `⏰ ${t("lastCheckDueNow")}` : tf("sv_nextCheckInDays", { n: daysLeft })}
          </span>
        </div>
      </div>
      {entry.result && (
        <button onClick={onOpen} className="shrink-0 rounded-full px-3 py-2 text-sm font-semibold text-teal-dark hover:bg-mint">
          {t("lastCheckSeeResults")}
        </button>
      )}
    </SurfaceCard>
  );
}

function OptionCard({ opt, selected, onTap, n }: { opt: Opt; selected: boolean; onTap: () => void; n: number }) {
  const { t } = useT();
  return (
    <button
      onClick={onTap}
      aria-pressed={selected}
      aria-keyshortcuts={n <= 9 ? String(n) : undefined}
      data-option-key={n <= 9 ? n : undefined}
      className={cx(
        "flex w-full items-center gap-3.5 rounded-[18px] border-2 px-4 py-3.5 text-left transition active:scale-[0.99]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-dark",
        selected ? "border-teal-dark bg-mint" : "border-line bg-[#f7faf9] hover:bg-mint/50",
      )}
    >
      <span className="w-10 text-center text-[28px] leading-none">{opt.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-bold">{t(opt.label)}</span>
        {opt.sub && <span className="block text-sm text-muted">{t(opt.sub)}</span>}
      </span>
      {selected ? (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-dark text-sm text-white">✓</span>
      ) : n <= 9 && (
        <kbd className="hidden size-6 shrink-0 items-center justify-center rounded-md border border-line bg-white font-sans text-xs text-muted lg:flex" aria-hidden>{n}</kbd>
      )}
    </button>
  );
}

function SliderStep({ q, answers, setAnswer, onNext }: {
  q: Question; answers: Answers; setAnswer: (k: string, v: unknown) => void; onNext: () => void;
}) {
  const { t } = useT();
  const has = q.id in answers;
  useEffect(() => {
    if (!has) setAnswer(q.id, q.def);
  }, [has, q.id, q.def, setAnswer]);
  const raw = has ? (answers[q.id] as number | null) : q.def;
  const unknown = raw === null;
  const v = raw ?? q.def;
  const fmt = (x: number) => (q.step < 1 ? x.toFixed(1) : String(Math.round(x)));
  const update = (x: number) => setAnswer(q.id, clamp(Math.round(x / q.step) * q.step, q.min, q.max));

  return (
    <div className="flex flex-col items-center">
      <div className="mt-3" aria-live="polite">
        <span className="text-[60px] leading-none font-extrabold">{unknown ? "?" : fmt(v)}</span>
        {!unknown && <span className="text-lg text-muted"> {t(q.unit)}</span>}
      </div>
      <div className="mt-1.5 min-h-6 text-muted">{unknown ? t("sv_waistEstimateNote") : trText(t, q.alt?.(v) ?? "")}</div>
      <div className="mt-4 flex w-full max-w-[560px] items-center gap-2">
        <StepButton label={t("sv_less")} onClick={() => update(v - q.step)}>−</StepButton>
        <input
          type="range"
          min={q.min}
          max={q.max}
          step={q.step}
          value={v}
          aria-label={t(q.title)}
          onChange={(e) => update(Number(e.target.value))}
          className="h-10 min-w-0 flex-1 cursor-pointer accent-teal-dark"
        />
        <StepButton label={t("sv_more")} onClick={() => update(v + q.step)}>+</StepButton>
      </div>
      {/* A "?" (I don't know) stays unknown unless the slider is moved. */}
      <BigButton data-check-main className="mt-5 sm:max-w-[360px]" onClick={onNext}>{t("continueButton")}</BigButton>
      {q.unknownLabel && (
        <BigButton outlined className="mt-2.5 sm:max-w-[360px]" onClick={() => { setAnswer(q.id, null); onNext(); }}>
          {t(q.unknownLabel)}
        </BigButton>
      )}
    </div>
  );
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={() => { haptic(); onClick(); }}
      aria-label={label}
      title={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line text-2xl text-teal-dark hover:bg-mint"
    >
      {children}
    </button>
  );
}

const LAB_KEYS = ["ast", "alt", "plt"] as const;
const WARN_TEXT = "sv_labWarnUnusual";

function LabsStep({ labs, onChange, onDone }: { labs: Labs; onChange: (l: Labs) => void; onDone: () => void }) {
  const { t } = useT();
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(LAB_KEYS.map((k) => [k, labs[k]?.toString() ?? ""])),
  );
  const [warn, setWarn] = useState<Record<string, string | null>>({});
  // Fields filled from an uploaded report (until the user edits them).
  const [fromReport, setFromReport] = useState<Record<string, boolean>>({});

  // Make sure the labs map exists in the answers.
  useEffect(() => {
    onChange(labs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pltWarn = (v: number | null, unit: string) => {
    if (v == null) return null;
    const g = plateletsToG(v, unit);
    return g < 20 || g > 1000 ? WARN_TEXT : null;
  };

  const enzymeWarn = (v: number) => (v < 5 || v > 1000 ? WARN_TEXT : null);

  /** Puts the values found in an uploaded report into the fields. */
  const applyReport = (r: LabReport) => {
    const next: Labs = { ...labs, skip: { ...labs.skip } };
    const txt = { ...text };
    const w = { ...warn };
    const got: Record<string, boolean> = {};
    for (const k of ["ast", "alt"] as const) {
      const found = r[k];
      if (!found) continue;
      next[k] = found.value;
      next.skip[k] = false;
      txt[k] = String(found.value);
      w[k] = enzymeWarn(found.value);
      got[k] = true;
    }
    if (r.plt) {
      next.plt = r.plt.value;
      next.unit = r.plt.unit;
      next.unitPicked = true;
      next.skip.plt = false;
      txt.plt = String(r.plt.value);
      w.plt = pltWarn(r.plt.value, r.plt.unit);
      got.plt = true;
    }
    setText(txt);
    setWarn(w);
    setFromReport(got);
    onChange(next);
  };

  const changed = (k: (typeof LAB_KEYS)[number], s: string) => {
    setText((x) => ({ ...x, [k]: s }));
    setFromReport((x) => ({ ...x, [k]: false }));
    const trimmed = s.trim();
    const v = trimmed === "" ? null : Number(trimmed);
    const valid = v !== null && !Number.isNaN(v);
    const next: Labs = { ...labs, [k]: valid && v > 0 ? v : null };
    let w: string | null = null;
    if (valid && v <= 0) w = "sv_labMustBePositive";
    else if (valid) {
      if (k === "plt") {
        // Guess the unit from the size of the number until the user picks
        // one: 2.5 → lakh, 250 → ×10⁹/L, 15000 or 250000 → per µL.
        if (!labs.unitPicked) next.unit = v < 20 ? "lakh" : v >= 1000 ? "ul" : "g";
        w = pltWarn(v, next.unit);
      } else w = enzymeWarn(v);
    }
    setWarn((x) => ({ ...x, [k]: w }));
    onChange(next);
  };

  const field = (k: (typeof LAB_KEYS)[number], label: string, hint: string, example: string) => {
    const skip = labs.skip?.[k] === true;
    const id = `lab-${k}`;
    return (
      <div key={k} className="rounded-[18px] border-2 border-line bg-[#f7faf9] p-3.5">
        <label htmlFor={id} className="block text-[17px] font-bold">{t(label)}</label>
        <div className="text-sm text-muted">{t(hint)}</div>
        <div className="mt-2.5 flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            step="any"
            disabled={skip}
            value={text[k]}
            placeholder={t(example)}
            onChange={(e) => changed(k, e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-3 text-xl font-bold outline-none focus:border-teal-dark disabled:opacity-50"
          />
          {k === "plt" && (
            <select
              value={labs.unit}
              disabled={skip}
              aria-label={t(label)}
              onChange={(e) => {
                const u = e.target.value;
                setFromReport((x) => ({ ...x, plt: false }));
                onChange({ ...labs, unit: u, unitPicked: true });
                setWarn((x) => ({ ...x, plt: pltWarn(labs.plt, u) }));
              }}
              className="min-h-12 rounded-xl border border-line bg-white px-2 text-sm font-semibold disabled:opacity-50"
            >
              <option value="lakh">lakh/cmm</option>
              <option value="ul">/µL</option>
              <option value="g">×10⁹/L</option>
            </select>
          )}
        </div>
        <button
          onClick={() => {
            const s = !skip;
            const next: Labs = { ...labs, skip: { ...labs.skip, [k]: s } };
            if (s) {
              next[k] = null;
              setText((x) => ({ ...x, [k]: "" }));
              setWarn((x) => ({ ...x, [k]: null }));
            }
            onChange(next);
          }}
          aria-pressed={skip}
          className={cx(
            "mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg border px-3 text-sm font-medium",
            skip ? "border-teal-dark bg-mint text-teal-dark" : "border-line bg-white",
          )}
        >
          {skip && "✓ "}{t("sv_labDontHave")}
        </button>
        {fromReport[k] && !skip && (
          <div className="mt-1.5 text-sm font-semibold text-teal-dark">📄 {t("web_repFromReport")}</div>
        )}
        {warn[k] && <div className="mt-1.5 text-sm" style={{ color: kHigh }}>{t(warn[k]!)}</div>}
      </div>
    );
  };

  // Some values typed but not all three: FIB-4 can't be worked out.
  const filled = LAB_KEYS.filter((k) => labs[k] != null).length;
  const incomplete = filled > 0 && filled < LAB_KEYS.length;

  return (
    <div className="flex flex-col gap-3">
      <ReportUpload onRead={applyReport} />
      <div className="grid gap-3 md:grid-cols-2 md:[&>*:last-child]:col-span-2">
      {field("ast", "sv_labAst", "sv_labAstHint", "sv_labAstExample")}
      {field("alt", "sv_labAlt", "sv_labAltHint", "sv_labAltExample")}
      {field("plt", "sv_labPlt", "sv_labPltHint", "sv_labPltExample")}
      </div>
      {incomplete && (
        <div className="flex items-center gap-1.5 text-muted"><span aria-hidden>ⓘ</span>{t("sv_labNeedAllThree")}</div>
      )}
      <BigButton data-check-main className="mt-2" onClick={onDone}>{t("sv_seeMyResults")}</BigButton>
    </div>
  );
}

type UploadState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "done"; file: string; found: number }
  | { kind: "error"; key: string };

const REPORT_ERRORS: Record<string, string> = {
  notPdf: "web_repErrNotPdf", tooBig: "web_repErrTooBig", password: "web_repErrPassword",
  scanned: "web_repErrScanned", unreadable: "web_repErrUnreadable",
};

/** "Upload your report (PDF)": reads AST, ALT and platelets from the file
 * on the device and fills them in. The file itself is never sent anywhere. */
function ReportUpload({ onRead }: { onRead: (r: LabReport) => void }) {
  const { t, tf } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<UploadState>({ kind: "idle" });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setState({ kind: "reading" });
    try {
      const r = await readLabReport(file);
      onRead(r);
      setState({ kind: "done", file: file.name, found: [r.ast, r.alt, r.plt].filter(Boolean).length });
    } catch (e) {
      if (!(e instanceof ReportError)) console.warn("Could not read report", e);
      setState({ kind: "error", key: REPORT_ERRORS[e instanceof ReportError ? e.code : "unreadable"] });
    } finally {
      if (input.current) input.current.value = ""; // the same file can be picked again
    }
  };

  const reading = state.kind === "reading";
  let message: { text: string; tone: string } | null = null;
  if (state.kind === "done") {
    const key = state.found === 3 ? "web_repFoundAll" : state.found > 0 ? "web_repFoundSome" : "web_repFoundNone";
    message = { text: tf(key, { file: state.file, n: state.found }), tone: state.found === 3 ? "text-teal-dark" : "text-mod-dark" };
  } else if (state.kind === "error") {
    message = { text: t(state.key), tone: "text-high" };
  }

  return (
    <div className="rounded-[18px] border-2 border-dashed border-teal-light bg-mint/60 p-4">
      <div className="flex items-start gap-3">
        <span className="text-3xl" aria-hidden>📄</span>
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-bold">{t("web_repUploadTitle")}</div>
          <div className="text-sm text-muted">{t("web_repUploadBody")}</div>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={reading}
            onClick={() => input.current?.click()}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-teal-dark px-5 font-semibold text-white hover:bg-[#184c45] disabled:opacity-60"
          >
            {reading && <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
            {reading ? t("web_repReading") : state.kind === "done" ? t("web_repUploadAnother") : t("web_repUploadBtn")}
          </button>
          {message && <div role="status" className={cx("mt-2 text-sm font-medium", message.tone)}>{message.text}</div>}
        </div>
      </div>
    </div>
  );
}
