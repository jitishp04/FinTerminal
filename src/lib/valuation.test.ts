import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { IndexValuation, MemberEarnings } from "./types";
import { medianPe, multiple, parseNasdaq100, parseSp500, valuationInShort, valueIndex } from "./valuation";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/members/${name}`, import.meta.url), "utf8");

const member = (symbol: string, price: number, shares: number, eps: Partial<MemberEarnings> = {}): MemberEarnings => ({
  symbol,
  price,
  shares,
  ...eps,
});

describe("parseSp500", () => {
  it("reads each company's ticker, as Yahoo writes it, and sector from Wikipedia's list", () => {
    expect(parseSp500(fixture("sp500-wikipedia.txt"))).toEqual([
      { symbol: "MMM", sector: "Industrials" },
      { symbol: "AOS", sector: "Industrials" },
      { symbol: "ABT", sector: "Health Care" },
      { symbol: "ABBV", sector: "Health Care" },
      { symbol: "ACN", sector: "Information Technology" },
      { symbol: "GOOGL", sector: "Communication Services" },
      { symbol: "GOOG", sector: "Communication Services" },
      { symbol: "BRK-B", sector: "Financials" },
    ]);
  });

  it("lists a ticker once, however often it appears", () => {
    expect(parseSp500("{{NyseSymbol|KO}} {{NyseSymbol|KO}} {{nasdaqsymbol|aapl}}")).toEqual([{ symbol: "KO" }, { symbol: "AAPL" }]);
  });

  it("finds nothing in a page without the symbol templates", () => {
    expect(parseSp500("A page about something else")).toEqual([]);
  });
});

describe("parseNasdaq100", () => {
  it("reads the tickers from Nasdaq's list", () => {
    expect(parseNasdaq100(JSON.parse(fixture("nasdaq100.json")))).toEqual(["AAPL", "AMAT", "AMGN", "CMCSA", "INTC"]);
  });

  it("finds nothing in an answer of another shape", () => {
    expect(parseNasdaq100({ status: { rCode: 400 } })).toEqual([]);
    expect(parseNasdaq100(null)).toEqual([]);
  });
});

describe("multiple", () => {
  const trailing = (m: MemberEarnings) => m.trailingEps;

  it("divides the members' total value by their total earnings", () => {
    // Values 1,000 and 3,000; earnings 50 and 100: 4,000 / 150.
    const members = [member("A", 10, 100, { trailingEps: 0.5 }), member("B", 30, 100, { trailingEps: 1 })];
    expect(multiple(members, trailing, undefined).pe).toBeCloseTo(4000 / 150, 9);
  });

  it("weights by value, not by member: a big company moves it more", () => {
    const giant = member("G", 100, 1000, { trailingEps: 2 });
    const small = member("S", 10, 10, { trailingEps: 2 });
    expect(multiple([giant, small], trailing, undefined).pe).toBeCloseTo((100_000 + 100) / (2000 + 20), 9);
  });

  it("counts each share class by its own shares, so a company with two lines isn't counted twice", () => {
    const classA = member("GOOGL", 285, 5888, { trailingEps: 19.15 });
    const classC = member("GOOG", 282, 5579, { trailingEps: 19.15 });
    const pe = multiple([classA, classC], trailing, undefined).pe!;
    expect(pe).toBeCloseTo((285 * 5888 + 282 * 5579) / (19.15 * (5888 + 5579)), 9);
  });

  it("includes losses, as index providers do", () => {
    const members = [member("A", 10, 100, { trailingEps: 1 }), member("L", 10, 100, { trailingEps: -0.5 })];
    expect(multiple(members, trailing, undefined).pe).toBeCloseTo(2000 / 50, 9);
  });

  it("has no P/E when losses outweigh profits", () => {
    const members = [member("A", 10, 100, { trailingEps: 0.1 }), member("L", 10, 100, { trailingEps: -1 })];
    expect(multiple(members, trailing, undefined)).toEqual({ coverage: 1 });
  });

  it("leaves out members without that EPS, and says how much of the value it covers", () => {
    const members = [member("A", 10, 300, { trailingEps: 1 }), member("N", 10, 100)];
    expect(multiple(members, trailing, undefined)).toEqual({ pe: 10, coverage: 0.75 });
  });

  it("gives EPS in index points as the level over the P/E", () => {
    const members = [member("A", 20, 100, { trailingEps: 1 })];
    expect(multiple(members, trailing, 5000)).toEqual({ pe: 20, eps: 250, coverage: 1 });
  });

  it("has nothing to say with no members", () => {
    expect(multiple([], trailing, 5000)).toEqual({ coverage: 0 });
  });
});

describe("medianPe", () => {
  it("is the middle member's P/E on next year's estimates", () => {
    const members = [member("A", 10, 1, { nextYearEps: 1 }), member("B", 30, 1, { nextYearEps: 1 }), member("C", 20, 1, { nextYearEps: 1 })];
    expect(medianPe(members)).toBe(20);
  });

  it("averages the middle two of an even count", () => {
    const members = [10, 20, 30, 40].map((price, i) => member(`M${i}`, price, 1, { nextYearEps: 1 }));
    expect(medianPe(members)).toBe(25);
  });

  it("leaves out members expected to lose money, and those with no estimate", () => {
    const members = [member("A", 10, 1, { nextYearEps: 1 }), member("L", 10, 1, { nextYearEps: -1 }), member("Z", 10, 1, { nextYearEps: 0 }), member("N", 10, 1)];
    expect(medianPe(members)).toBe(10);
  });

  it("is undefined with no estimates", () => {
    expect(medianPe([member("N", 10, 1)])).toBeUndefined();
  });
});

describe("valueIndex", () => {
  it("counts the members asked for and those priced, and works out each measure", () => {
    const quotes = [member("A", 20, 100, { trailingEps: 1, thisYearEps: 1.25, nextYearEps: 2 })];
    expect(valueIndex({ name: "Test 500", symbol: "^TEST" }, ["A", "B"], quotes, 4000)).toEqual({
      name: "Test 500",
      symbol: "^TEST",
      level: 4000,
      members: 2,
      priced: 1,
      trailing: { pe: 20, eps: 200, coverage: 1 },
      thisYear: { pe: 16, eps: 250, coverage: 1 },
      nextYear: { pe: 10, eps: 400, coverage: 1 },
      medianNextYearPe: 10,
    });
  });

  it("still works out the P/E without the level", () => {
    const quotes = [member("A", 20, 100, { trailingEps: 1 })];
    expect(valueIndex({ name: "Test", symbol: "^T" }, ["A"], quotes, undefined).trailing).toEqual({ pe: 20, coverage: 1 });
  });
});

describe("valuationInShort", () => {
  const index = (name: string, pe?: number) => ({ name, nextYear: { pe, coverage: 1 } }) as IndexValuation;

  it("says what each index costs against next year's earnings, beside what bonds yield", () => {
    expect(valuationInShort([index("S&P 500", 16), index("Nasdaq-100", 20)], 5.02)).toBe(
      "The S&P 500 costs 16.0 times next year's expected earnings, a yield of 6.25%, and the Nasdaq-100 20.0 times, a yield of 5.00%. The 10-year Treasury yields 5.02%.",
    );
  });

  it("leaves out an index without a P/E, and bonds without a yield", () => {
    expect(valuationInShort([index("S&P 500"), index("Nasdaq-100", 20)], undefined)).toBe("The Nasdaq-100 costs 20.0 times next year's expected earnings, a yield of 5.00%.");
    expect(valuationInShort([index("S&P 500")], 5)).toBe("");
  });
});
