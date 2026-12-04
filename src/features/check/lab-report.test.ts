import { describe, expect, it } from "vitest";
import { firstValue, itemsToLines, parseLabReport, plateletUnit } from "./lab-report";
import { plateletsToG } from "./assess";

describe("firstValue", () => {
  it("takes the result, not the range or unit", () => {
    expect(firstValue(" (AST) 32 U/L 5 - 40")).toBe(32);
    expect(firstValue(" : 45.6 IU/L < 41")).toBe(45.6);
    expect(firstValue(" (10^3/µL) 250 150 - 410")).toBe(250);
    expect(firstValue(" (10³/µL) 250")).toBe(250);
    expect(firstValue(" IFCC 37°C 28 U/L")).toBe(28);
    expect(firstValue(" 2,50,000 /cumm")).toBe(250000);
    expect(firstValue(" 5 - 40")).toBe(null);
    expect(firstValue(" - 32 U/L")).toBe(32);
  });
});

describe("plateletUnit", () => {
  it("reads the unit on the line", () => {
    expect(plateletUnit("Platelet Count 2.5 lakhs/cumm", 2.5)).toBe("lakh");
    expect(plateletUnit("Platelet Count 250 10^3/µL", 250)).toBe("g");
    expect(plateletUnit("PLT 250 x10^9/L", 250)).toBe("g");
    expect(plateletUnit("Platelets 250000 /cumm", 250000)).toBe("ul");
    expect(plateletUnit("Platelets 250000 cells/µL", 250000)).toBe("ul");
  });
  it("guesses from the size when there is no unit", () => {
    expect(plateletUnit("Platelets 2.1", 2.1)).toBe("lakh");
    expect(plateletUnit("Platelets 210", 210)).toBe("g");
    expect(plateletUnit("Platelets 210000", 210000)).toBe("ul");
  });
});

describe("parseLabReport", () => {
  it("reads a typical Indian LFT + CBC", () => {
    const r = parseLabReport([
      "LIVER FUNCTION TEST",
      "Test Name Result Unit Bio. Ref. Interval",
      "Bilirubin Total 0.8 mg/dL 0.3 - 1.2",
      "SGOT (AST) 48 U/L 5 - 40",
      "SGPT (ALT) 62 H U/L 0 - 41",
      "SGOT/SGPT Ratio 0.77",
      "Alkaline Phosphatase 98 U/L 40 - 129",
      "COMPLETE BLOOD COUNT",
      "Mean Platelet Volume (MPV) 10.2 fL 7.5 - 11.5",
      "Platelet Count 1.8 lakhs/cumm 1.5 - 4.1",
    ]);
    expect(r.ast?.value).toBe(48);
    expect(r.alt?.value).toBe(62);
    expect(r.plt?.value).toBe(1.8);
    expect(r.plt?.unit).toBe("lakh");
    expect(plateletsToG(r.plt!.value, r.plt!.unit)).toBeCloseTo(180);
  });

  it("reads long names and ×10³/µL platelets", () => {
    const r = parseLabReport([
      "Aspartate Aminotransferase 30 U/L",
      "Alanine Aminotransferase 25 U/L",
      "PLT 245 10^3/uL 150-450",
    ]);
    expect([r.ast?.value, r.alt?.value, r.plt?.value, r.plt?.unit]).toEqual([30, 25, 245, "g"]);
  });

  it("takes a value printed on the next line", () => {
    const r = parseLabReport(["S.G.O.T.", "34 U/L", "S.G.P.T.", "29 U/L", "Platelets", "2,10,000 /cumm"]);
    expect([r.ast?.value, r.alt?.value, r.plt?.value, r.plt?.unit]).toEqual([34, 29, 210000, "ul"]);
  });

  it("returns nulls when the tests aren't there", () => {
    const r = parseLabReport(["Haemoglobin 13.5 g/dL", "Total Cholesterol 190 mg/dL", "Platelets: adequate on smear"]);
    expect(r).toEqual({ ast: null, alt: null, plt: null });
  });

  it("does not read words that merely contain the letters", () => {
    const r = parseLabReport(["Last meal: 10 hours", "Fasting 12 hrs", "Salt intake 5 g"]);
    expect(r.ast).toBeNull();
    expect(r.alt).toBeNull();
  });
});

describe("itemsToLines", () => {
  it("rebuilds table rows from positioned text", () => {
    const items = [
      { str: "SGOT (AST)", x: 50, y: 700, width: 60, height: 10, fontSize: 10 },
      { str: "U/L", x: 300, y: 700, width: 20, height: 10, fontSize: 10 },
      { str: "48", x: 200, y: 701, width: 12, height: 10, fontSize: 10 },
      { str: "SGPT (ALT)", x: 50, y: 685, width: 60, height: 10, fontSize: 10 },
      { str: "6", x: 200, y: 685, width: 6, height: 10, fontSize: 10 },
      { str: "2", x: 206, y: 685, width: 6, height: 10, fontSize: 10 },
    ];
    expect(itemsToLines(items)).toEqual(["SGOT (AST) 48 U/L", "SGPT (ALT) 62"]);
  });
});
