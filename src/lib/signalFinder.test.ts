import { describe, expect, it } from "vitest";
import { RULE_START } from "./ruleSignals";
import { type Find, findsSay, fits, hasToFall, makesMoney, mightFit, nearestFirst, toAdd } from "./signalFinder";
import type { MemberTrend } from "./types";

const member = (more: Partial<MemberTrend> = {}): MemberTrend => ({ symbol: "KO", name: "The Coca-Cola Company", price: 100, yearPercent: 40, longAverage: 90, trailingEps: 3, nextYearEps: 3.2, ...more });
const find = (symbol: string, stands: Find["stands"], more: Partial<Find> = {}): Find => ({ symbol, date: "2026-12-24", close: 100, swings: -1, stands, up: 0.4, ...more });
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

  it("come with the new buys first, then the nearest to one, then the rest", () => {
    const stocks = [find("A", "fades"), waits("B", 80), find("C", "owns"), waits("D", 97), find("E", "near", { up: 0.5 }), find("F", "near", { up: 0.9 }), find("G", "buys")];
    expect(nearestFirst(stocks).map(({ symbol }) => symbol).join("")).toBe("GDBCFEA");
  });

  it("are worth adding if the rule can buy them next and they aren't on your list", () => {
    const stocks = [find("A", "buys"), waits("B", 97), waits("C", 95), find("D", "owns"), find("E", "near")];
    expect(toAdd(stocks, ["B"]).map(({ symbol }) => symbol)).toEqual(["A", "C"]);
  });
});

describe("findsSay", () => {
  const NOW = new Date("2026-12-28T12:00:00Z");
  const say = (...stocks: Find[]) => findsSay({ members: 502, stocks, failed: 0 }, ["OWN"], NOW);

  it("counts those that fit, and those near a buy", () => {
    expect(say(waits("A", 98), waits("B", 95), waits("C", 94), find("D", "near"))).toBe("4 of 502 stocks fit your rule. 2 are within a 5% fall of a buy.");
    expect(say(waits("A", 98))).toBe("1 of 502 stocks fits your rule. 1 is within a 5% fall of a buy.");
    expect(say(find("D", "near"), waits("C", 50))).toBe("2 of 502 stocks fit your rule. None is within a 5% fall of a buy.");
    expect(say()).toBe("None of the 502 stocks fits your rule.");
    expect(findsSay({ members: 502, stocks: [], failed: 160 }, [], NOW)).toBe("None of the 342 stocks it could check fits your rule.");
  });

  it("names the buys, or counts them if there are many, without what you own or a close that has passed", () => {
    expect(say(find("KO", "buys", { name: "The Coca-Cola Company" }), find("JPM", "buys"))).toBe("2 of 502 stocks fit your rule. 2 are a buy now: Coca-Cola and JPM. None is within a 5% fall of a buy.");
    expect(say(...["A", "B", "C", "D"].map((symbol) => find(symbol, "buys")))).toContain("4 are a buy now.");
    expect(say(find("OWN", "buys"), find("JPM", "buys"), find("A", "buys", { date: "2026-12-23" }))).toContain("1 is a buy now: JPM.");
  });
});
