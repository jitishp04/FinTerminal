import { describe, expect, it } from "vitest";
import { RULE_START, type StockSignal } from "./ruleSignals";
import { fits, hasToFall, makesMoney, mightFit, together, yours } from "./signalFinder";
import type { MemberTrend } from "./types";

const member = (more: Partial<MemberTrend> = {}): MemberTrend => ({ symbol: "KO", name: "The Coca-Cola Company", price: 100, yearPercent: 40, longAverage: 90, trailingEps: 3, nextYearEps: 3.2, ...more });
const find = (symbol: string, stands: StockSignal["stands"], more: Partial<StockSignal> = {}): StockSignal => ({ symbol, date: "2026-12-24", close: 100, swings: -1, stands, ...more });
const waits = (symbol: string, buysUnder: number) => find(symbol, "waits", { buysUnder });

describe("which stocks it looks at", () => {
  it("keeps to those that made money and are expected to", () => {
    expect(makesMoney(member())).toBe(true);
    expect(makesMoney(member({ trailingEps: -1 }))).toBe(false);
    expect(makesMoney(member({ nextYearEps: 0 }))).toBe(false);
    expect(makesMoney(member({ trailingEps: undefined }))).toBe(false);
  });

  it("skips those far from what the rule asks, by a margin, as Yahoo's figures leave out dividends", () => {
    expect(mightFit(member(), RULE_START)).toBe(true);
    expect(mightFit(member({ yearPercent: 16 }), RULE_START)).toBe(true);
    expect(mightFit(member({ yearPercent: 14 }), RULE_START)).toBe(false);
    expect(mightFit(member({ longAverage: 110 }), RULE_START)).toBe(true);
    expect(mightFit(member({ longAverage: 112 }), RULE_START)).toBe(false);
  });

  it("looks at one that Yahoo has no figure for, and at all of them with neither setting on", () => {
    expect(mightFit(member({ yearPercent: undefined, longAverage: undefined }), RULE_START)).toBe(true);
    expect(mightFit(member({ yearPercent: -60, longAverage: 300 }), { ...RULE_START, above: 0, year: 0 })).toBe(true);
  });
});

describe("the stocks it finds", () => {
  it("fit while they're over what the rule asks, though a buy may be far off", () => {
    const kept = (["buys", "sells", "owns", "waits", "spent", "near", "fades", "under", "weak", "old"] as const).filter((stands) => fits(find("KO", stands)));
    expect(kept).toEqual(["buys", "sells", "owns", "waits", "spent", "near", "fades"]);
  });

  it("have to fall to the price where the rule buys, and not up to it", () => {
    expect(hasToFall(waits("KO", 96))).toBeCloseTo(-0.04, 12);
    expect(hasToFall(waits("KO", 101))).toBe(0);
    expect(hasToFall(find("KO", "near"))).toBeUndefined();
  });

});

describe("together", () => {
  const bought = { symbol: "PEP", bought: "2026-12-04", price: 95, cost: 0 };
  const sold = { ...bought, symbol: "MCD", sold: "2026-12-10", soldFor: 99 };
  const mine = { mine: { bought: "2026-12-04", price: 95 } };
  const list = { symbols: ["KO", "PEP"] };
  const names = (stocks: StockSignal[]) => stocks.map(({ symbol, mine }) => symbol + (mine ? "*" : ""));

  it("has each stock once, yours as they were checked", () => {
    expect(yours(list, [bought, sold])).toEqual(["PEP", "KO"]);
    expect(names(together(list, [bought, sold], [find("PEP", "buys", mine), find("KO", "under")], [find("PEP", "buys"), find("KO", "waits"), find("MCD", "buys"), find("JPM", "waits")]))).toEqual(["PEP*", "KO", "MCD", "JPM"]);
  });

  it("leaves yours out until they're checked, so one you own is never a buy", () => {
    expect(names(together(list, [bought], undefined, [find("PEP", "buys"), find("JPM", "waits")]))).toEqual(["JPM"]);
    // Checked before the buy was logged, and before the sale was.
    expect(names(together(list, [bought], [find("PEP", "buys")]))).toEqual([]);
    expect(names(together(list, [], [find("PEP", "buys", mine)]))).toEqual([]);
    // No longer followed.
    expect(names(together({ symbols: [] }, [], [find("KO", "under")]))).toEqual([]);
  });
});
