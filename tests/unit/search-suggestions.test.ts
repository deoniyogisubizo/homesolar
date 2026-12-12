import { describe, expect, it } from "vitest";
import { correctTerm, editDistance, suggestCorrections, tokenizeQuery } from "@/lib/search-suggestions";

const vocabulary = new Map<string, number>([
  ["resistor", 260],
  ["capacitor", 250],
  ["transistor", 120],
  ["mosfet", 30],
  ["sensor", 200],
  ["arduino", 40],
  ["solar", 300],
  ["panel", 90],
  ["inverter", 25],
  ["battery", 60],
]);

describe("editDistance", () => {
  it("measures classic substitutions", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("abc", "abc")).toBe(0);
  });

  it("counts a transposition as one edit (Damerau)", () => {
    expect(editDistance("resisotr", "resistor")).toBe(1);
    expect(editDistance("capcitor", "capacitor")).toBe(1);
  });

  it("honours an early-exit cap", () => {
    expect(editDistance("aaaaaa", "bbbbbb", 1)).toBeGreaterThan(1);
  });
});

describe("tokenizeQuery", () => {
  it("keeps words of three characters or more", () => {
    expect(tokenizeQuery("5V 470µF cap 12v")).toEqual(["470", "cap", "12v"]);
  });

  it("returns an empty list for an empty query", () => {
    expect(tokenizeQuery("  ")).toEqual([]);
  });
});

describe("correctTerm", () => {
  it("leaves known terms alone", () => {
    expect(correctTerm("resistor", vocabulary)).toBeNull();
  });

  it("fixes a single typo to the closest real term", () => {
    const correction = correctTerm("resistro", vocabulary);
    expect(correction?.to).toBe("resistor");
    expect(correction?.distance).toBe(1);
  });

  it("prefers the more common term on a tie", () => {
    // "panal" is one edit from both "panel" and "panal"-adjacent terms; the
    // catalogue decides.
    const correction = correctTerm("panal", vocabulary);
    expect(correction?.to).toBe("panel");
  });

  it("allows two edits for longer words", () => {
    // "capcetor" drops a letter and mistypes another.
    const correction = correctTerm("capcetor", vocabulary);
    expect(correction?.to).toBe("capacitor");
    expect(correction?.distance).toBe(2);
  });

  it("single-typo corrections stay at distance one", () => {
    const correction = correctTerm("transisstor", vocabulary);
    expect(correction?.to).toBe("transistor");
    expect(correction?.distance).toBe(1);
  });

  it("gives up on words with no close match", () => {
    expect(correctTerm("zzzzzzzz", vocabulary)).toBeNull();
  });

  it("ignores very short tokens", () => {
    expect(correctTerm("ab", vocabulary)).toBeNull();
  });
});

describe("suggestCorrections", () => {
  it("rewrites only the misspelled terms", () => {
    const result = suggestCorrections("resistor capcitor", vocabulary);
    expect(result.correctedQuery).toBe("resistor capacitor");
    expect(result.corrections.map((correction) => correction.to)).toEqual(["capacitor"]);
  });

  it("leaves numeric model numbers untouched", () => {
    const result = suggestCorrections("capcetor 470", vocabulary);
    expect(result.correctedQuery).toBe("capacitor 470");
  });

  it("reports a corrected query for a single typo", () => {
    const result = suggestCorrections("solar panal", vocabulary);
    expect(result.correctedQuery).toBe("solar panel");
  });

  it("returns no corrected query when everything is known", () => {
    const result = suggestCorrections("solar panel", vocabulary);
    expect(result.correctedQuery).toBeNull();
    expect(result.corrections).toHaveLength(0);
    expect(result.unknownTerms).toHaveLength(0);
  });

  it("keeps unknown fragments without a match as unknown terms", () => {
    const result = suggestCorrections("resistor qwertyui", vocabulary);
    expect(result.correctedQuery).toBeNull();
    expect(result.unknownTerms).toEqual(["qwertyui"]);
  });

  it("preserves the rest of the query, including case", () => {
    const result = suggestCorrections("Arduino resistro", vocabulary);
    expect(result.correctedQuery).toBe("Arduino resistor");
  });
});