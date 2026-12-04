// Reads a blood-report PDF in the browser. The file never leaves the
// device: only the three numbers found are put into the health check.
import { itemsToLines, parseLabReport, type LabReport } from "./lab-report";

export const MAX_REPORT_BYTES = 15 * 1024 * 1024;

export type ReportReadError = "notPdf" | "tooBig" | "password" | "scanned" | "unreadable";

export class ReportError extends Error {
  constructor(public code: ReportReadError) {
    super(code);
    this.name = "ReportError";
  }
}

export async function readLabReport(file: File): Promise<LabReport> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) throw new ReportError("notPdf");
  if (file.size > MAX_REPORT_BYTES) throw new ReportError("tooBig");
  const data = new Uint8Array(await file.arrayBuffer());
  // Loaded only when someone uploads a report (it's a large library).
  const { extractTextItems } = await import("unpdf");
  let pages: { items: Parameters<typeof itemsToLines>[0][] };
  try {
    pages = await extractTextItems(data);
  } catch (e) {
    const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
    throw new ReportError(name === "PasswordException" ? "password" : "unreadable");
  }
  const lines = pages.items.flatMap((items) => itemsToLines(items));
  // A photo/scan has no text layer: nothing to read without OCR.
  if (lines.join("").replace(/\s/g, "").length < 20) throw new ReportError("scanned");
  return parseLabReport(lines);
}
