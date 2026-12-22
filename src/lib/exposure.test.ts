import { describe, expect, it } from "vitest";
import { exposure, FUNDS, type Slice, UNKNOWN } from "./exposure";
import { type Portfolio, valuePortfolio } from "./portfolio";
import type { Makeup, Quote } from "./types";

// A made-up portfolio worth 100,000 kr: KO 20%, VOD.L 10%, a world fund 50%, a listing Yahoo says nothing about 15%, cash 5%.
const quote = (symbol: string, currency: string, price: number): [string, Quote] => [symbol, { symbol, name: symbol, type: "EQUITY", currency, price }];
const QUOTES = new Map([quote("KO", "USD", 50), quote("VOD.L", "GBp", 100), quote("WORLD.ST", "SEK", 100), quote("ODD.ST", "SEK", 10)]);
const RATES = new Map([quote("USDSEK=X", "SEK", 10), quote("GBPSEK=X", "SEK", 12.5)]);
const MINE: Portfolio = {
  base: "SEK",
  holdings: [{ symbol: "KO", shares: 40 }, { symbol: "VOD.L", shares: 800 }, { symbol: "WORLD.ST", shares: 500 }, { symbol: "ODD.ST", shares: 1500 }],
  cash: [{ currency: "SEK", amount: 5000 }],
};
const MAKEUPS = new Map<string, Makeup>([
  ["KO", { symbol: "KO", fund: false, country: "United States", parts: { "Consumer Defensive": 1 } }],
  ["VOD.L", { symbol: "VOD.L", fund: false, country: "United Kingdom", parts: { "Communication Services": 1 } }],
  ["WORLD.ST", { symbol: "WORLD.ST", fund: true, parts: { Technology: 0.3, "Consumer Defensive": 0.1, "Communication Services": 0.58, Cash: 0.02 } }],
  ["ODD.ST", { symbol: "ODD.ST", fund: false, parts: {} }],
]);
const of = (portfolio: Portfolio, makeups = MAKEUPS) => exposure(valuePortfolio(portfolio, QUOTES, RATES, new Date()), makeups);
const table = (slices: Slice[]) => Object.fromEntries(slices.map(({ name, weight }) => [name, Number(weight.toFixed(6))]));
const sum = (slices: Slice[]) => slices.reduce((all, { weight }) => all + weight, 0);

describe("exposure", () => {
  it("spreads a fund over its sectors, and names what isn't known, last", () => {
    const { sectors } = of(MINE);
    expect(table(sectors)).toEqual({ "Communication Services": 0.39, "Consumer Defensive": 0.25, Technology: 0.15, Cash: 0.06, [UNKNOWN]: 0.15 });
    expect(sectors.map(({ name }) => name)).toEqual(["Communication Services", "Consumer Defensive", "Technology", "Cash", UNKNOWN]);
    expect(sectors[0].from).toEqual([{ symbol: "WORLD.ST", weight: expect.closeTo(0.29) }, { symbol: "VOD.L", weight: expect.closeTo(0.1) }]);
    expect(sectors.at(-1)?.from).toEqual([{ symbol: "ODD.ST", weight: expect.closeTo(0.15) }]);
  });

  it("counts the currency a holding trades in, pence as pounds, and cash with its own", () => {
    expect(table(of(MINE).currencies)).toEqual({ SEK: 0.7, USD: 0.2, GBP: 0.1 });
  });

  it("counts a company's country, and a fund's as not known", () => {
    expect(table(of(MINE).countries)).toEqual({ [FUNDS]: 0.5, "United States": 0.2, "United Kingdom": 0.1, Cash: 0.05, [UNKNOWN]: 0.15 });
  });

  it("adds up to 1 each way, whatever is missing", () => {
    for (const makeups of [MAKEUPS, new Map<string, Makeup>()]) {
      const { sectors, currencies, countries } = of(MINE, makeups);
      for (const split of [sectors, currencies, countries]) expect(sum(split)).toBeCloseTo(1, 12);
    }
    expect(table(of(MINE, new Map()).sectors)).toEqual({ Cash: 0.05, [UNKNOWN]: 0.95 });
  });

  it("takes a sliver missing from a fund's sectors as rounding, and still adds up", () => {
    const { sectors } = of(MINE, new Map(MAKEUPS).set("WORLD.ST", { symbol: "WORLD.ST", fund: true, parts: { Technology: 0.998 } }));
    expect(sectors.at(-1)).toMatchObject({ name: UNKNOWN, weight: expect.closeTo(0.15) });
    expect(sum(sectors)).toBeCloseTo(1, 12);
  });

  it("says how concentrated it is: the largest, the five largest, and as many equal holdings", () => {
    expect(of(MINE).concentration).toEqual({ largest: { symbol: "WORLD.ST", weight: 0.5 }, five: expect.closeTo(0.95), equal: expect.closeTo(1 / ((20 / 95) ** 2 + (10 / 95) ** 2 + (50 / 95) ** 2 + (15 / 95) ** 2)) });
    const four = { ...MINE, holdings: ["KO", "VOD.L", "WORLD.ST", "ODD.ST"].map((symbol, i) => ({ symbol, shares: [2, 80, 10, 100][i] })), cash: [] };
    expect(of(four).concentration).toEqual({ largest: { symbol: "KO", weight: 0.25 }, five: 1, equal: 4 });
  });

  it("is empty for an empty portfolio, and leaves out a holding with no value", () => {
    expect(of({ base: "SEK", holdings: [], cash: [] })).toEqual({ sectors: [], currencies: [], countries: [] });
    expect(table(of({ ...MINE, holdings: [...MINE.holdings, { symbol: "GONE", shares: 9 }] }).currencies)).toEqual({ SEK: 0.7, USD: 0.2, GBP: 0.1 });
  });
});
