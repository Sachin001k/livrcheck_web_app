"use client";
// Small, dependency-free charts for the admin panel: a daily column chart
// (one series, hover tooltip, table view), ranked bar lists, and stat tiles.
import { useState, type ReactNode } from "react";
import { cx } from "@/components/ui";

const fmt = new Intl.NumberFormat("en-IN");
export const num = (n: number | null | undefined, digits = 0) =>
  n == null || Number.isNaN(n) ? "–" : digits ? n.toFixed(digits) : fmt.format(Math.round(n));

const dayLabel = (iso: string, long = false) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", long ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });

/** Rounds the axis top up to a friendly number (1, 2, 2.5, 5 × 10ⁿ). */
function niceMax(v: number): number {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export interface DayPoint { day: string; value: number; extra?: string }

/** Columns per day for one measure. Hover (or focus) a day for its numbers. */
export function DailyColumns({ data, label, color = "#1f5e55", format = (v: number) => num(v), height = 180 }: {
  data: DayPoint[]; label: string; color?: string; format?: (v: number) => string; height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [max, max / 2, 0];
  const shown = hover ?? data.length - 1;
  const point = data[shown];
  const gap = data.length > 120 ? "gap-0" : data.length > 45 ? "gap-px" : "gap-[2px]";
  const xLabels = data.length > 1 ? [0, Math.floor((data.length - 1) / 2), data.length - 1] : [0];

  return (
    <figure>
      <div className="mb-2 flex min-h-10 items-baseline justify-between gap-3 text-sm">
        <figcaption className="font-semibold text-muted">{label}</figcaption>
        {point && (
          <div className="text-right" aria-live="polite">
            <span className="text-muted">{dayLabel(point.day, true)} · </span>
            <span className="font-bold text-ink">{format(point.value)}</span>
            {point.extra && <span className="text-muted"> · {point.extra}</span>}
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between text-right text-[11px] text-muted tabular-nums" style={{ height }}>
          {ticks.map((t) => <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">{format(t)}</span>)}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height }} onMouseLeave={() => setHover(null)}>
          {/* recessive grid */}
          {ticks.map((t) => (
            <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ top: `${(1 - t / max) * 100}%` }} />
          ))}
          <div className={cx("absolute inset-0 flex items-end", gap)}>
            {data.map((d, i) => (
              <button
                key={d.day}
                type="button"
                aria-label={`${dayLabel(d.day, true)}: ${format(d.value)}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
              >
                <span
                  className="block w-full rounded-t-[4px] transition-opacity"
                  style={{
                    height: d.value > 0 ? `max(2px, ${(d.value / max) * 100}%)` : 0,
                    background: color,
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1 flex justify-between pl-8 text-[11px] text-muted">
        {xLabels.map((i) => <span key={i}>{data[i] ? dayLabel(data[i].day) : ""}</span>)}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Show as table</summary>
        <div className="mt-2 max-h-60 overflow-auto rounded-xl border border-line">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-page"><tr><th className="px-3 py-1.5">Day</th><th className="px-3 py-1.5 text-right">{label}</th></tr></thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.day} className="border-t border-line/60">
                  <td className="px-3 py-1">{dayLabel(d.day, true)}</td>
                  <td className="px-3 py-1 text-right">{format(d.value)}{d.extra && <span className="text-muted"> · {d.extra}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export interface BarRow { name: string; value: number; detail?: string; href?: string }

/** Ranked list with a proportional bar behind each row (top pages, sources…). */
export function BarList({ rows, valueLabel, empty = "No data yet", format = (v: number) => num(v), limit = 10 }: {
  rows: BarRow[]; valueLabel: string; empty?: string; format?: (v: number) => string; limit?: number;
}) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const list = all ? rows : rows.slice(0, limit);
  return (
    <div>
      <div className="mb-1 flex justify-end text-xs font-semibold text-muted">{valueLabel}</div>
      <ul className="flex flex-col gap-[2px]">
        {list.map((r) => (
          <li key={r.name} className="relative flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm" title={r.detail ? `${r.name} — ${r.detail}` : r.name}>
            <span className="absolute inset-y-0 left-0 rounded-lg bg-mint" style={{ width: `${(r.value / max) * 100}%` }} aria-hidden />
            <span className="relative min-w-0 truncate">{r.href ? <a href={r.href} target="_blank" rel="noreferrer" className="hover:underline">{r.name}</a> : r.name}</span>
            <span className="relative shrink-0 font-semibold tabular-nums">
              {format(r.value)}{r.detail && <span className="ml-1.5 font-normal text-muted">{r.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button type="button" onClick={() => setAll((x) => !x)} className="mt-2 text-sm font-semibold text-teal-dark hover:underline">
          {all ? "Show less" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

/** A headline number, with the change from the previous period (arrow + text, not colour alone). */
export function StatTile({ label, value, previous, format = (v: number) => num(v), lowerIsBetter, hint }: {
  label: string; value: number | null; previous?: number | null; format?: (v: number) => string;
  lowerIsBetter?: boolean; hint?: string;
}) {
  let delta: ReactNode = null;
  if (value != null && previous != null) {
    if (previous === 0) delta = value > 0 ? <span className="text-muted">new this period</span> : <span className="text-muted">no change</span>;
    else {
      const pct = ((value - previous) / previous) * 100;
      const up = pct > 0;
      const good = pct === 0 ? null : up !== !!lowerIsBetter;
      delta = (
        <span className={cx(good === null ? "text-muted" : good ? "text-low" : "text-high")}>
          {pct === 0 ? "■" : up ? "▲" : "▼"} {Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%
          <span className="text-muted"> vs previous</span>
        </span>
      );
    }
  }
  return (
    <div className="rounded-[18px] border border-line/70 bg-white p-4 shadow-[0_4px_12px_rgb(0_0_0/0.04)]">
      <div className="text-sm font-semibold text-muted" title={hint}>{label}</div>
      <div className="mt-1 text-[28px] leading-tight font-extrabold tabular-nums">{value == null ? "–" : format(value)}</div>
      <div className="mt-0.5 min-h-5 text-xs font-semibold">{delta}</div>
    </div>
  );
}

export function Panel({ title, children, className, action }: { title: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cx("rounded-[20px] border border-line/70 bg-white p-4 shadow-[0_4px_12px_rgb(0_0_0/0.04)]", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function RangePicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-full border border-line bg-white p-1" role="group" aria-label="Date range">
      {[1, 7, 30, 90, 365].map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={days === d}
          onClick={() => onChange(d)}
          className={cx("rounded-full px-3 py-1.5 text-sm font-semibold", days === d ? "bg-teal-dark text-white" : "text-muted hover:bg-mint")}
        >
          {d === 1 ? "Today" : d === 365 ? "12 months" : `${d} days`}
        </button>
      ))}
    </div>
  );
}
