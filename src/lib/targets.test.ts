import { describe, expect, it } from "vitest";
import { exposure } from "./exposure";
import { type Portfolio, valuePortfolio } from "./portfolio";
import { driftOf, putRules, typedRules } from "./targets";
import type { Makeup, Quote } from "./types";

// A made-up portfolio worth 100,000 kr: KO 20%, a technology fund 50%, VOLV-B.ST 25%, cash 5%.
const quote = (symbol: string, currency: string, price: number): [string, Quote] => [symbol, { symbol, name: symbol, type: "EQUITY", currency, price }];
const QUOTES = new Map([quote("KO", "USD", 50), quote("TECH.ST", "SEK", 100), quote("VOLV-B.ST", "SEK", 250)]);
const RATES = new Map([quote("USDSEK=X", "SEK", 10)]);
const MAKEUPS = new Map<string, Makeup>([
  ["KO", { symbol: "KO", fund: false, country: "United States", parts: { "Consumer Defensive": 1 } }],
  ["TECH.ST", { symbol: "TECH.ST", fund: true, parts: { Technology: 0.8, Industrials: 0.2 } }],
  ["VOLV-B.ST", { symbol: "VOLV-B.ST", fund: false, country: "Sweden", parts: { Industrials: 1 } }],
]);
const MINE: Portfolio = {
  base: "SEK",
  holdings: [{ symbol: "KO", shares: 40 }, { symbol: "TECH.ST", shares: 500 }, { symbol: "VOLV-B.ST", shares: 100 }],
  cash: [{ currency: "SEK", amount: 5000 }],
};
const withTargets = (targets: Record<string, number>, rules?: Portfolio["rules"]): Portfolio => ({ ...MINE, rules, holdings: MINE.holdings.map((each) => ({ ...each, ...(each.symbol in targets && { target: targets[each.symbol] }) })) });
const drift = (portfolio: Portfolio) => {
  const valued = valuePortfolio(portfolio, QUOTES, RATES, new Date());
  return driftOf(valued, exposure(valued, MAKEUPS), portfolio.rules);
};

describe("driftOf", () => {
  it("marks a holding off its target by more than the margin, and says what would close the gap", () => {
    const { holdings } = drift(withTargets({ KO: 0.3, "TECH.ST": 0.4, "VOLV-B.ST": 0.27 }));
    expect(holdings).toEqual([
      { symbol: "TECH.ST", weight: 0.5, target: 0.4, gap: expect.closeTo(-0.1), amount: expect.closeTo(-10_000), mark: "above" },
      { symbol: "VOLV-B.ST", weight: 0.25, target: 0.27, gap: expect.closeTo(0.02), amount: expect.closeTo(2000) },
      { symbol: "KO", weight: 0.2, target: 0.3, gap: expect.closeTo(0.1), amount: expect.closeTo(10_000), mark: "below" },
    ]);
  });

  it("uses the margin chosen", () => {
    const marks = (margin: number) => drift(withTargets({ KO: 0.21 }, { margin, sectors: {}, currencies: {} })).holdings.map(({ mark }) => mark);
    expect(marks(0.005)).toEqual([undefined, undefined, "below"]);
    expect(marks(0.01)).toEqual([undefined, undefined, undefined]);
  });

  it("marks a sector or currency past its limit, funds counted by what they hold, and not one right at it", () => {
    const { sectors, currencies } = drift({ ...MINE, rules: { margin: 0.02, sectors: { Industrials: 0.3, Technology: 0.4, Energy: 0.1 }, currencies: { USD: 0.2, SEK: 0.5 } } });
    expect(sectors).toEqual([
      { name: "Technology", weight: 0.4, limit: 0.4 },
      { name: "Industrials", weight: 0.35, limit: 0.3, over: expect.closeTo(0.05), amount: expect.closeTo(5000) },
      { name: "Consumer Defensive", weight: 0.2 },
      { name: "Energy", weight: 0, limit: 0.1 },
    ]);
    expect(currencies).toEqual([{ name: "SEK", weight: 0.8, limit: 0.5, over: expect.closeTo(0.3), amount: expect.closeTo(30_000) }, { name: "USD", weight: 0.2, limit: 0.2 }]);
  });

  it("marks nothing without targets, and can't judge a holding without a price", () => {
    const { holdings, sectors, currencies } = drift(MINE);
    expect([...holdings.map(({ mark }) => mark), ...sectors.map(({ over }) => over), ...currencies.map(({ over }) => over)].every((each) => each === undefined)).toBe(true);
    const gone = drift({ ...MINE, holdings: [{ symbol: "GONE", shares: 1, target: 0.5 }] });
    expect(gone.holdings).toEqual([{ symbol: "GONE", target: 0.5 }]);
  });
});

describe("putRules", () => {
  const typed = { margin: "", holdings: {}, sectors: {}, currencies: {} };

  it("reads percentages as typed, and gives them back the same", () => {
    const put = putRules(MINE, { margin: "1,5", holdings: { KO: "10", "TECH.ST": "33.3 %", "VOLV-B.ST": " " }, sectors: { Technology: "35%", Energy: "" }, currencies: { USD: "0" } });
    if (!put.ok) throw new Error(put.error);
    expect(put.portfolio.holdings.map(({ target }) => target)).toEqual([0.1, 0.333, undefined]);
    expect(put.portfolio.rules).toEqual({ margin: 0.015, sectors: { Technology: 0.35 }, currencies: { USD: 0 } });
    expect(typedRules(put.portfolio)).toEqual({ margin: "1.5", holdings: { KO: "10", "TECH.ST": "33.3" }, sectors: { Technology: "35" }, currencies: { USD: "0" } });
  });

  it("clears a target left empty, and falls back to a margin of two points", () => {
    expect(putRules(withTargets({ KO: 0.3 }), typed)).toEqual({ ok: true, portfolio: { ...MINE, rules: { margin: 0.02, sectors: {}, currencies: {} } } });
  });

  it("refuses targets above 100% in total, but not 100% itself", () => {
    const thirds = { KO: "33.4", "TECH.ST": "33.3", "VOLV-B.ST": "33.3" };
    expect(putRules(MINE, { ...typed, holdings: thirds }).ok).toBe(true);
    expect(putRules(MINE, { ...typed, holdings: { ...thirds, KO: "40" } })).toEqual({ ok: false, error: "Your targets add up to 106.6%. They can be at most 100%." });
  });

  it("names what isn't a percentage", () => {
    const errorOf = (part: Partial<typeof typed>) => {
      const put = putRules(MINE, { ...typed, ...part });
      return put.ok ? undefined : put.error;
    };
    expect(errorOf({ holdings: { KO: "ten" } })).toBe("Type the target for KO as a percentage from 0 to 100, or leave it empty.");
    expect(errorOf({ sectors: { Technology: "101" } })).toContain("the limit for Technology");
    expect(errorOf({ currencies: { USD: "-5" } })).toContain("the limit for the currency USD");
    expect(errorOf({ margin: "x" })).toContain("the margin");
  });
});
