import { describe, expect, it } from "vitest";
import { performanceOf, type SavedDay, weekdays } from "./performance";
import type { Portfolio } from "./portfolio";
import type { History } from "./types";

// 2026-12-07 is a Monday.
const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
/** Closes by day of December 2026, dividends counted in the second of a pair. */
const history = (symbol: string, currency: string, closes: Record<number, number | [number, number]>, more: Partial<History> = {}): [string, History] => [
  symbol,
  {
    symbol,
    type: "EQUITY",
    currency,
    days: Object.entries(closes).map(([n, close]) => ({ date: day(Number(n)), close: Array.isArray(close) ? close[0] : close, adjClose: Array.isArray(close) ? close[1] : close })),
    dividends: [],
    ...more,
  },
];
const portfolio = (shares: Record<string, number>, cash: Record<string, number> = {}): Portfolio => ({
  base: "SEK",
  holdings: Object.entries(shares).map(([symbol, count]) => ({ symbol, shares: count })),
  cash: Object.entries(cash).map(([currency, amount]) => ({ currency, amount })),
});
const saved = (days: Record<number, Portfolio>): SavedDay[] => Object.entries(days).map(([n, each]) => ({ date: day(Number(n)), portfolio: each }));
const percents = (returns: number[]) => returns.map((each) => Number((100 * each).toFixed(4)));

const VOLV = history("VOLV-B.ST", "SEK", { 7: 100, 8: 110, 9: 121, 10: 121 });
const KO = history("KO", "USD", { 7: 50, 8: 50, 9: 50, 10: 55 });
const RATE = history("USDSEK=X", "SEK", { 7: 10, 8: 10, 9: 10, 10: 10 });
const HISTORIES = new Map([VOLV, KO, RATE]);

describe("weekdays", () => {
  it("starts on the day itself, and leaves out weekends after it", () => {
    expect(weekdays("2026-12-05", "2026-12-08")).toEqual(["2026-12-05", "2026-12-07", "2026-12-08"]);
    expect(weekdays("2026-12-08", "2026-12-07")).toEqual(["2026-12-08"]);
  });
});

describe("performanceOf", () => {
  it("doesn't count a purchase, a sale or cash put in as a gain or a loss", () => {
    const alone = performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 10 }) }), HISTORIES, day(10));
    expect(percents(alone.portfolio)).toEqual([0, 10, 21, 21]);
    // On the 9th: KO and a lot of cash come in, and half of VOLV-B.ST goes. The return to then is what it was.
    const traded = performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 10 }), 9: portfolio({ "VOLV-B.ST": 5, KO: 1 }, { SEK: 895 }) }), HISTORIES, day(10));
    expect(percents(traded.portfolio).slice(0, 3)).toEqual([0, 10, 21]);
    // From then: 605 + 500 + 895 = 2,000, of which KO gains 50, so 2.5% on top of 21%.
    expect(percents(traded.portfolio)[3]).toBe(24.025);
  });

  it("weighs each holding by what it was worth, in the base currency", () => {
    // 1,000 in VOLV-B.ST up 10%, 3,000 in KO unmoved: 2.5%.
    expect(percents(performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 10, KO: 6 }) }), HISTORIES, day(8)).portfolio)).toEqual([0, 2.5]);
  });

  it("carries a closed market's price, and counts its exchange rate all the same", () => {
    const histories = new Map([history("KO", "USD", { 7: 50, 9: 55 }), history("USDSEK=X", "SEK", { 7: 10, 8: 11, 9: 11 }), VOLV]);
    expect(percents(performanceOf(saved({ 7: portfolio({ KO: 1 }) }), histories, day(9)).portfolio)).toEqual([0, 10, 21]);
  });

  it("counts dividends, pence, and cash in another currency", () => {
    const histories = new Map([history("VOD.L", "GBp", { 7: [100, 96], 8: [96, 96] }), history("GBPSEK=X", "SEK", { 7: 12, 8: 12 }), history("USDSEK=X", "SEK", { 7: 10, 8: 11 })]);
    // The share fell by its dividend, so nothing was lost.
    expect(percents(performanceOf(saved({ 7: portfolio({ "VOD.L": 100 }) }), histories, day(8)).portfolio)).toEqual([0, 0]);
    // 1,200 kr of VOD.L and 1,200 kr of dollars, which gain 10%.
    expect(percents(performanceOf(saved({ 7: portfolio({ "VOD.L": 100 }, { USD: 120 }) }), histories, day(8)).portfolio)).toEqual([0, 5]);
  });

  it("weighs shares saved before a split as the new ones they became", () => {
    // Ten for one on the 9th. Yahoo's closes are as if it had always been so.
    const split = history("PEP", "SEK", { 7: 10, 8: 11, 9: 11, 10: 12.1 }, { splits: [{ date: day(9), ratio: 10 }] });
    const flat = history("JNJ", "SEK", { 7: 100, 8: 100, 9: 100, 10: 100 });
    const { portfolio: returns } = performanceOf(saved({ 7: portfolio({ PEP: 10, JNJ: 10 }), 9: portfolio({ PEP: 100, JNJ: 10 }) }), new Map([split, flat]), day(10));
    // 1,000 and 1,000: half of 10%. Then 1,100 and 1,000: 110 of 2,100.
    expect(percents(returns)).toEqual([0, 5, 5, Number((100 * (1.05 * (1 + 110 / 2100) - 1)).toFixed(4))]);
  });

  it("moves a holding Yahoo has no price for when you give it a new one", () => {
    const fund = (price: number): Portfolio => ({ base: "SEK", holdings: [{ symbol: "SE0001234567", shares: 10, own: { price, currency: "SEK", date: day(7) } }], cash: [] });
    expect(percents(performanceOf(saved({ 7: fund(100), 9: fund(103) }), HISTORIES, day(10)).portfolio)).toEqual([0, 0, 3, 3]);
  });

  it("names what has no price, and measures the rest", () => {
    const { portfolio: returns, leftOut } = performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 10, GONE: 5 }) }), HISTORIES, day(8));
    expect([percents(returns), leftOut]).toEqual([[0, 10], ["GONE"]]);
  });

  it("sets the markets beside it in the base currency, from the same day", () => {
    const markets = [history("^SP500TR", "USD", { 4: 1000, 7: 1000, 8: 1000, 9: 1050 }), history("XACT-OMXS30.ST", "SEK", { 7: 400, 8: 404, 9: 404 })];
    const histories = new Map([VOLV, history("USDSEK=X", "SEK", { 7: 10, 8: 9.9, 9: 9.9 }), ...markets]);
    const result = performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 1 }) }), histories, day(9));
    expect(result.markets.map(({ name, returns }) => [name, percents(returns)])).toEqual([["S&P 500", [0, -1, 3.95]], ["OMXS30", [0, 1, 1]]]);
    // Without its closes, a market is left out, not drawn flat.
    expect(performanceOf(saved({ 7: portfolio({ "VOLV-B.ST": 1 }) }), HISTORIES, day(9)).markets).toEqual([]);
  });

  it("has a single point on the first day", () => {
    expect(performanceOf(saved({ 10: portfolio({ KO: 1 }) }), HISTORIES, day(9))).toMatchObject({ dates: [day(10)], portfolio: [0] });
  });
});
