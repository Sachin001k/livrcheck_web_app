// End to end: a real (generated) PDF with a lab-report table → the three values.
import { describe, expect, it } from "vitest";
import { readLabReport, ReportError } from "./lab-report-pdf";

/** A minimal one-page PDF that draws each [x, y, text] with Helvetica 10pt. */
function makePdf(cells: [number, number, string][]): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = cells.map(([x, y, s]) => `BT /F1 10 Tf ${x} ${y} Td (${esc(s)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const asFile = (bytes: Uint8Array, name = "report.pdf", type = "application/pdf") =>
  new File([bytes as BlobPart], name, { type });

describe("readLabReport (PDF)", () => {
  it("reads AST, ALT and platelets from a table-layout report", async () => {
    const row = (y: number, name: string, result: string, unit: string, range: string): [number, number, string][] =>
      [[50, y, name], [230, y, result], [300, y, unit], [400, y, range]];
    const pdf = makePdf([
      [50, 800, "ABC Diagnostics - Liver Function Test"],
      [50, 780, "Patient: Test Person   Age/Sex: 45 Y / M"],
      ...row(750, "Test Name", "Result", "Unit", "Bio. Ref. Interval"),
      ...row(730, "SGOT (AST)", "52", "U/L", "5 - 40"),
      ...row(715, "SGPT (ALT)", "68", "U/L", "0 - 41"),
      ...row(700, "SGOT/SGPT Ratio", "0.76", "", ""),
      ...row(660, "Mean Platelet Volume", "10.1", "fL", "7.5 - 11.5"),
      ...row(645, "Platelet Count", "1.6", "lakhs/cumm", "1.5 - 4.1"),
    ]);
    const r = await readLabReport(asFile(pdf));
    expect(r.ast?.value).toBe(52);
    expect(r.alt?.value).toBe(68);
    expect(r.plt).toMatchObject({ value: 1.6, unit: "lakh" });
  });

  it("explains a PDF with no text (a scan)", async () => {
    await expect(readLabReport(asFile(makePdf([])))).rejects.toMatchObject({ code: "scanned" });
  });

  it("refuses non-PDF files and broken PDFs", async () => {
    await expect(readLabReport(asFile(new Uint8Array([1, 2, 3]), "photo.jpg", "image/jpeg"))).rejects.toBeInstanceOf(ReportError);
    await expect(readLabReport(asFile(new TextEncoder().encode("not a pdf")))).rejects.toMatchObject({ code: "unreadable" });
  });
});
