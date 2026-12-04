// Reads AST (SGOT), ALT (SGPT) and platelet count out of the text of a blood
// report (liver function test + CBC), for the health check's "upload your
// report" option. Pure functions; the PDF reading is in lab-report-pdf.ts.
//
// Lab reports are tables: "SGOT (AST)   32   U/L   5 - 40". We rebuild each
// table row as one line, find the test's name, and take the first number
// after it that isn't part of a unit (10^3/µL), a temperature (37°C) or a
// reference range (5 - 40, < 40).

export type PlateletUnit = "lakh" | "ul" | "g";

export interface LabValue { value: number; line: string }
export interface LabReport {
  ast: LabValue | null;
  alt: LabValue | null;
  plt: (LabValue & { unit: PlateletUnit }) | null;
}

/** A positioned piece of text on a PDF page (PDF space: y grows upwards). */
export interface TextItem { str: string; x: number; y: number; width: number; height: number; fontSize?: number }

/** Groups a page's text items into lines (top to bottom, left to right). */
export function itemsToLines(items: TextItem[]): string[] {
  const parts = items.filter((i) => i.str.trim() !== "");
  parts.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: { y: number; size: number; items: TextItem[] }[] = [];
  for (const it of parts) {
    const size = it.fontSize || it.height || 10;
    const row = rows.find((r) => Math.abs(r.y - it.y) <= Math.max(2, Math.min(r.size, size) * 0.5));
    if (row) row.items.push(it);
    else rows.push({ y: it.y, size, items: [it] });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x);
    let out = "";
    let end: number | null = null;
    for (const it of r.items) {
      const gap = end === null ? 0 : it.x - end;
      const size = it.fontSize || it.height || 10;
      out += end === null ? it.str : gap > size * 0.2 ? ` ${it.str}` : it.str;
      end = it.x + it.width;
    }
    return out.replace(/\s+/g, " ").trim();
  });
}

const AST_RE = /(?<![a-z])(?:s\.?\s?g\.?\s?o\.?\s?t|a\.?s\.?t|aspartate\s*(?:amino\s*)?trans(?:aminase|ferase))(?![a-z])/i;
const ALT_RE = /(?<![a-z])(?:s\.?\s?g\.?\s?p\.?\s?t|a\.?l\.?t|alanine\s*(?:amino\s*)?trans(?:aminase|ferase))(?![a-z])/i;
const PLT_RE = /(?<![a-z])(?:platelets?(?:\s*count)?|plt|thrombocytes?(?:\s*count)?)(?![a-z])/i;

/** Lines that mention the test but don't hold its value. */
const AST_ALT_SKIP = /ratio|(?:sgot|ast)\s*\/\s*(?:sgpt|alt)|(?:sgpt|alt)\s*\/\s*(?:sgot|ast)|de\s*ritis/i;
const PLT_SKIP = /mean\s*platelet|\bmpv\b|\bpdw\b|plateletcrit|\bpct\b|p\s*-?\s*lcr|large\s*cell|distribution|aggregat|clump|smear|adequate/i;

/** The first number in `text` that is a measured value. */
export function firstValue(text: string): number | null {
  const re = /(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    // Glued to a letter or ^ ("B12", "x10", "10^3"): part of a name or unit.
    if (/[a-zµμ^*×]$/i.test(before)) continue;
    if (/^\s*(?:\^|³|⁹|\*\*|°)/.test(after)) continue; // 10^3, 10³, 37°C
    if (/^\s*[-–]\s*\d/.test(after)) continue; // start of a range "5 - 40"
    if (/(?:[<>≤≥]|up\s*to|upto|\d\s*[-–])\s*$/i.test(before)) continue; // "< 40", end of a range
    const value = Number(m[0].replace(/,/g, ""));
    if (Number.isFinite(value)) return value;
  }
  return null;
}

/** The platelet unit written on the line, or a guess from the number's size. */
export function plateletUnit(line: string, value: number): PlateletUnit {
  if (/lakh|lac\b|lacs/i.test(line)) return "lakh";
  if (/10\s*(?:\^|\*\*|e)?\s*(?:3|³)\s*\/\s*(?:µ|μ|u|micro|mc|c)?\s*(?:l|mm)|10\s*(?:\^|\*\*|e)?\s*(?:9|⁹)\s*\/\s*l|thou|k\s*\/\s*(?:µ|μ|u)l|\/\s*nl\b|x\s*10\s*3\b/i.test(line)) return "g";
  if (/\/\s*(?:cu\.?\s*mm|cmm|mm3|mm³|cumm|(?:µ|μ|u|mc)l)\b|cells\s*\/\s*(?:cu|mm|µl|ul)/i.test(line)) return "ul";
  return value < 20 ? "lakh" : value >= 1000 ? "ul" : "g";
}

const toG = (v: number, u: PlateletUnit) => (u === "lakh" ? v * 100 : u === "ul" ? v / 1000 : v);

function find(
  lines: string[], label: RegExp, skip: RegExp, ok: (v: number, line: string) => boolean,
): LabValue | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = label.exec(line);
    if (!m || skip.test(line)) continue;
    const rest = line.slice(m.index + m[0].length);
    let value = firstValue(rest);
    let used = line;
    // Value printed on the next line, under the name.
    if (value === null && i + 1 < lines.length && /^\s*[<>]?\s*\d/.test(lines[i + 1]) && !label.test(lines[i + 1])) {
      value = firstValue(lines[i + 1]);
      used = `${line} ${lines[i + 1]}`;
    }
    if (value !== null && ok(value, used)) return { value, line: used };
  }
  return null;
}

/** Finds AST, ALT and platelets in a report's lines of text. */
export function parseLabReport(lines: string[]): LabReport {
  const enzyme = (v: number) => v > 0 && v <= 5000;
  const ast = find(lines, AST_RE, AST_ALT_SKIP, enzyme);
  const alt = find(lines, ALT_RE, AST_ALT_SKIP, enzyme);
  const pltRaw = find(lines, PLT_RE, PLT_SKIP, (v, line) => {
    const g = toG(v, plateletUnit(line, v));
    return g >= 5 && g <= 2000;
  });
  const plt = pltRaw ? { ...pltRaw, unit: plateletUnit(pltRaw.line, pltRaw.value) } : null;
  return { ast, alt, plt };
}

export const foundCount = (r: LabReport) => [r.ast, r.alt, r.plt].filter(Boolean).length;
