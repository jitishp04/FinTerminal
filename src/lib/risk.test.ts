import { describe, expect, it } from "vitest";
import { valuePortfolio } from "./portfolio";
import { closesAt, heldIn, recentReturns, riskOf, steady, weekEnds, worstFall } from "./risk";
import type { PriceWeeks } from "./types";

const WEEKS = weekEnds(new Date(2026, 11, 22));

/** Prices from 100, moved by `returns` in turn over and over. Null for the first `missing` weeks. */
function prices(returns: number[], missing = 0): (number | null)[] {
  let price = 100;
  return WEEKS.map((_, i) => {
    if (i < missing) return null;
    if (i > missing) price *= 1 + returns[(i - 1) % returns.length];
    return price;
  });
}
const MARKET = [0.02, -0.01, 0.01, -0.02];
const times = (factor: number) => MARKET.map((each) => each * factor);
const data = (closes: PriceWeeks["closes"]): PriceWeeks => ({ weeks: WEEKS, closes, market: prices(MARKET), marketInBase: prices(MARKET), failed: [], jumped: {} });
/** A year's swing of `returns` over and over, by the textbook formula. */
const yearly = (returns: number[]) => {
  const all = Array.from({ length: WEEKS.length - 1 }, (_, i) => returns[i % returns.length]);
  const mean = all.reduce((a, b) => a + b) / all.length;
  return Math.sqrt((all.reduce((a, b) => a + (b - mean) ** 2, 0) / (all.length - 1)) * 52);
};

describe("weekEnds", () => {
  it("gives five years of Fridays, up to the last one before today", () => {
    expect(WEEKS).toHaveLength(261);
    expect(WEEKS.at(-1)).toBe("2026-12-18");
    expect(WEEKS[0]).toBe("2021-12-24");
    const last = (day: number) => weekEnds(new Date(2026, 11, day)).at(-1);
    expect([18, 19, 20, 21, 24, 25].map(last)).toEqual(["2026-12-11", "2026-12-18", "2026-12-18", "2026-12-18", "2026-12-18", "2026-12-18"]);
  });
});

describe("closesAt", () => {
  it("takes each week's last close, dividends counted, and carries it over a closed week", () => {
    const day = (date: string, adjClose: number) => ({ date, close: adjClose + 1, adjClose });
    const days = [day("2026-11-25", 10), day("2026-11-27", 11), day("2026-12-03", 12), day("2026-12-14", 13), day("2026-12-21", 14)];
    expect(closesAt(["2026-11-20", "2026-11-27", "2026-12-04", "2026-12-11", "2026-12-18"], days)).toEqual([null, 11, 12, 12, 13]);
  });
});

describe("steady", () => {
  const days = (...closes: number[]) => closes.map((close, i) => ({ date: `2026-12-0${i + 1}`, close, adjClose: close }));

  it("counts a jump that can't be right as no move, and keeps the other days' moves", () => {
    const { days: found, jumps } = steady(days(50, 55, 520, 530, 58, 540, 550));
    expect(jumps).toEqual(["2026-12-03", "2026-12-05", "2026-12-06"]);
    const moves = found.slice(1).map(({ close }, i) => Number((close / found[i].close).toFixed(6)));
    expect(moves).toEqual([1.1, 1, 1.019231, 1, 1, 1.018519]);
    // The latest prices are the ones to trust, so they stay as they are.
    expect(found.slice(-2)).toEqual(days(50, 55, 520, 530, 58, 540, 550).slice(-2));
  });

  it("keeps a share that really halved, or doubled", () => {
    expect(steady(days(100, 45, 95, 200))).toEqual({ days: days(100, 45, 95, 200), jumps: [] });
    expect(steady([])).toEqual({ days: [], jumps: [] });
  });
});

describe("worstFall", () => {
  const weeks = ["w0", "w1", "w2", "w3", "w4", "w5", "w6"];

  it("finds the largest fall from a high, and when it was made up", () => {
    // 100, 110, 99, 110, 66, 88, 121
    expect(worstFall(weeks, [0.1, -0.1, 1 / 9, -0.4, 1 / 3, 0.375])).toEqual({ size: expect.closeTo(0.4), from: "w3", to: "w4", back: "w6" });
  });

  it("gives no date back while it's still down, and nothing for one that never fell", () => {
    expect(worstFall(weeks, [0.1, -0.5, 0.2])).toEqual({ size: expect.closeTo(0.5), from: "w1", to: "w2" });
    expect(worstFall(weeks, [0.1, 0, 0.2])).toBeUndefined();
  });
});

describe("heldIn", () => {
  it("counts cash abroad as its exchange rate, and cash at home as still", () => {
    const quote = (symbol: string, currency: string, price: number) => [symbol, { symbol, name: symbol, type: "EQUITY", currency, price }] as const;
    const mine = { base: "SEK", holdings: [{ symbol: "KO", shares: 10 }, { symbol: "GONE", shares: 5 }], cash: [{ currency: "SEK", amount: 2000 }, { currency: "USD", amount: 300 }] };
    const valued = valuePortfolio(mine, new Map([quote("KO", "USD", 50)]), new Map([quote("USDSEK=X", "SEK", 10)]), new Date());
    expect(heldIn(valued, "SEK")).toEqual({ held: [{ symbol: "KO", weight: 0.5 }, { symbol: "USDSEK=X", weight: 0.3 }], cash: 0.2 });
  });
});

describe("recentReturns", () => {
  /** Flat until the last weeks, whose returns are given. */
  const ending = (...returns: number[]) => prices([0]).map((price, i, all) => returns.slice(0, Math.max(0, i - (all.length - 1 - returns.length))).reduce((level, each) => level * (1 + each), price!));
  const recent = (closes: PriceWeeks["closes"], held: { symbol: string; weight: number }[], cash = 0) => recentReturns(held, cash, { ...data(closes), marketInBase: ending(0.1, 0.1) });

  it("is what today's weights did over the last 13 weeks, beside the market", () => {
    const { dates, portfolio, market, leftOut } = recent({ A: ending(0.1, 0), B: ending(-0.1, 0.2) }, [{ symbol: "A", weight: 0.75 }, { symbol: "B", weight: 0.25 }])!;
    expect(dates).toEqual(WEEKS.slice(-14));
    expect(portfolio[0]).toBe(0);
    expect(portfolio.at(-3)).toBeCloseTo(0);
    expect(portfolio.at(-2)).toBeCloseTo(0.05);
    expect(portfolio.at(-1)).toBeCloseTo(1.05 * 1.05 - 1);
    expect(market.at(-1)).toBeCloseTo(0.21);
    expect(leftOut).toEqual([]);
  });

  it("leaves out what moved before those weeks", () => {
    const old = prices([0]).map((price, i) => (i < 200 ? price! / 2 : price));
    expect(recent({ A: old }, [{ symbol: "A", weight: 1 }])!.portfolio.at(-1)).toBeCloseTo(0);
  });

  it("counts cash as not moving, and names what has no price", () => {
    const { portfolio, leftOut } = recent({ A: ending(0.1), GONE: WEEKS.map(() => null) }, [{ symbol: "A", weight: 0.4 }, { symbol: "GONE", weight: 0.2 }], 0.4)!;
    expect(portfolio.at(-1)).toBeCloseTo(0.05);
    expect(leftOut).toEqual(["GONE"]);
  });

  it("starts with the first of them to have a price, and lets the others stand in until the rest do", () => {
    const from = (weeksAgo: number, closes: (number | null)[]) => closes.map((close, i) => (i < WEEKS.length - 1 - weeksAgo ? null : close));
    const { dates, portfolio, market } = recent({ A: from(3, ending(0.1, 0, 0)), B: from(1, ending(0, 0, 0.3)) }, [{ symbol: "A", weight: 0.5 }, { symbol: "B", weight: 0.5 }])!;
    expect(dates).toEqual(WEEKS.slice(-4));
    expect(market).toHaveLength(4);
    expect(portfolio[1]).toBeCloseTo(0.1);
    expect(portfolio.at(-1)).toBeCloseTo(1.1 * 1.15 - 1);
  });

  it("is nothing when nothing held has a price", () => {
    expect(recent({}, [{ symbol: "GONE", weight: 1 }])).toBeUndefined();
    expect(recent({}, [], 1)).toBeUndefined();
  });
});

describe("riskOf", () => {
  it("measures identical and opposite holdings", () => {
    const closes = { SAME: prices(MARKET), DOUBLE: prices(times(2)), OPPOSITE: prices(times(-1)) };
    const risk = riskOf([{ symbol: "SAME", weight: 0.5 }, { symbol: "DOUBLE", weight: 0.3 }, { symbol: "OPPOSITE", weight: 0.2 }], 0, data(closes))!;
    expect(risk.pairs[0]).toEqual({ a: "SAME", b: "DOUBLE", correlation: expect.closeTo(1) });
    expect(risk.pairs.at(-1)!.correlation).toBeCloseTo(-1);
    const beta = Object.fromEntries(risk.holdings.map((each) => [each.symbol, each.beta]));
    expect(beta).toMatchObject({ SAME: expect.closeTo(1), DOUBLE: expect.closeTo(2), OPPOSITE: expect.closeTo(-1) });
    expect(risk.holdings[1].volatility).toBeCloseTo(2 * risk.holdings[0].volatility);
    expect(risk.covered).toBeCloseTo(1);
  });

  it("gives an unrelated pair a correlation near 0", () => {
    const risk = riskOf([{ symbol: "A", weight: 0.5 }, { symbol: "B", weight: 0.5 }], 0, data({ A: prices([0.01, -0.01, 0.01, -0.01]), B: prices([0.01, 0.01, -0.01, -0.01]) }))!;
    expect(risk.pairs[0].correlation).toBeCloseTo(0, 2);
    // Two unrelated halves swing less than either: by the square root of two.
    expect(risk.volatility).toBeCloseTo(risk.holdings[0].volatility / Math.SQRT2, 3);
  });

  it("puts today's weights on past weeks, with cash standing still", () => {
    const all = riskOf([{ symbol: "SAME", weight: 1 }], 0, data({ SAME: prices(MARKET) }))!;
    expect(all.volatility).toBeCloseTo(yearly(MARKET), 10);
    expect(all.volatility).toBeCloseTo(all.market.volatility!, 10);
    expect(all.marketFall).toBeCloseTo(-0.2);
    const half = riskOf([{ symbol: "SAME", weight: 0.5 }], 0.5, data({ SAME: prices(MARKET) }))!;
    expect(half.volatility).toBeCloseTo(all.volatility / 2);
    expect(half.marketFall).toBeCloseTo(-0.1);
    expect([half.from, half.to]).toEqual(["2021-12-24", "2026-12-18"]);
  });

  it("leaves out what has under a year of prices, and measures the rest as a whole", () => {
    const closes = { SAME: prices(MARKET), NEW: prices(times(5), 261 - 52), JUST: prices(MARKET, 261 - 53) };
    const held = [{ symbol: "SAME", weight: 0.4 }, { symbol: "NEW", weight: 0.3 }, { symbol: "JUST", weight: 0.1 }, { symbol: "UNKNOWN", weight: 0.2 }];
    const risk = riskOf(held, 0, data(closes))!;
    expect(risk.leftOut).toEqual([{ symbol: "NEW", weight: 0.3 }, { symbol: "UNKNOWN", weight: 0.2 }]);
    expect(risk.covered).toBeCloseTo(0.5);
    expect(risk.holdings.map(({ symbol, weeks }) => [symbol, weeks])).toEqual([["SAME", 260], ["JUST", 52]]);
    // All that's measured moves with the market, so it falls as much.
    expect(risk.marketFall).toBeCloseTo(-0.2);
  });

  it("lets the other holdings stand in for one before it was listed, and cash keep its share", () => {
    const closes = { OLD: prices(MARKET), LATE: prices(MARKET, 100) };
    const risk = riskOf([{ symbol: "OLD", weight: 0.2 }, { symbol: "LATE", weight: 0.6 }], 0.2, data(closes))!;
    expect(risk.volatility).toBeCloseTo(0.8 * yearly(MARKET), 10);
  });

  it("starts where the oldest holding does, and compares the market from there", () => {
    const risk = riskOf([{ symbol: "LATE", weight: 1 }], 0, data({ LATE: prices(MARKET, 100) }))!;
    expect(risk.from).toBe(WEEKS[100]);
    expect(risk.market.volatility).toBeCloseTo(risk.volatility, 10);
    expect(risk.market.worst).toEqual({ ...risk.worst, size: expect.closeTo(risk.worst!.size) });
  });

  it("is undefined when nothing has a year of prices", () => {
    expect(riskOf([{ symbol: "NEW", weight: 1 }], 0, data({ NEW: prices(MARKET, 250) }))).toBeUndefined();
    expect(riskOf([], 1, data({}))).toBeUndefined();
  });
});
