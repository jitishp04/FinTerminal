import { beforeEach, describe, expect, it, vi } from "vitest";
import { exposure } from "./exposure";
import { type Portfolio, valuePortfolio } from "./portfolio";
import { portfolioReport } from "./portfolioReport";
import { heldIn, riskOf, weekEnds } from "./risk";
import type { Makeup, PriceWeeks, Quote } from "./types";

vi.mock("./providers/quotes", () => ({ quotes: vi.fn() }));
vi.mock("./load", () => ({ loadGrades: vi.fn(), loadMakeups: vi.fn(), loadPerformance: vi.fn(), loadPriceWeeks: vi.fn() }));
vi.mock("./portfolioFile", () => ({ readPortfolio: vi.fn(), readSavedDays: vi.fn() }));
const { quotes } = await import("./providers/quotes");
const { loadGrades, loadMakeups, loadPerformance, loadPriceWeeks } = await import("./load");
const { readPortfolio, readSavedDays } = await import("./portfolioFile");

const NOW = new Date(2026, 11, 22, 16);
// Made up, worth 100,000 kr: KO 21%, VOLV-B.ST 61.2%, a fund with its own price 7.8%, and 10% cash.
const MINE: Portfolio = {
  base: "SEK",
  holdings: [
    { symbol: "KO", shares: 42, cost: 40, paid: { currency: "SEK", cost: 437.5 }, target: 0.3 },
    { symbol: "VOLV-B.ST", shares: 204, cost: 240, target: 0.5 },
    { symbol: "SE0001234567", shares: 78, own: { name: "Påhittad fond", price: 100, currency: "SEK", date: "2026-12-01" } },
  ],
  cash: [{ currency: "SEK", amount: 10_000 }],
  rules: { margin: 0.02, sectors: { Industrials: 0.6 }, currencies: { USD: 0.45 } },
};
const TIME = NOW.getTime() / 1000;
const QUOTES: Quote[] = [
  { symbol: "KO", name: "Coca-Cola", type: "EQUITY", currency: "USD", price: 50, previousClose: 49, time: TIME },
  { symbol: "VOLV-B.ST", name: "Volvo B", type: "EQUITY", currency: "SEK", price: 300, previousClose: 303, time: TIME },
  { symbol: "USDSEK=X", name: "USD/SEK", type: "CURRENCY", currency: "SEK", price: 10, previousClose: 10, time: TIME },
];
const MAKEUPS: Makeup[] = [
  { symbol: "KO", fund: false, country: "United States", parts: { "Consumer Defensive": 1 } },
  { symbol: "VOLV-B.ST", fund: false, country: "Sweden", parts: { Industrials: 1 } },
];
const weeks = weekEnds(NOW);
/** Weekly prices that swing with the market by `beta`. */
const swinging = (beta: number) => weeks.map((_, i) => 100 * (1 + beta * 0.02 * Math.sin(i)) * (1 + i / 500));
const WEEKS: PriceWeeks = { weeks, closes: { KO: swinging(0.5), "VOLV-B.ST": swinging(1.5), SE0001234567: weeks.map(() => null) }, market: swinging(1), marketInBase: swinging(1.1), failed: [], jumped: {} };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readPortfolio).mockResolvedValue(MINE);
  vi.mocked(readSavedDays).mockResolvedValue([]);
  vi.mocked(quotes).mockImplementation(async (symbols) => QUOTES.filter(({ symbol }) => symbols.includes(symbol)));
  vi.mocked(loadMakeups).mockResolvedValue({ makeups: MAKEUPS, failed: [] });
  vi.mocked(loadPriceWeeks).mockResolvedValue(WEEKS);
  vi.mocked(loadPerformance).mockResolvedValue({ base: "SEK", dates: ["2026-12-01", "2026-12-21"], portfolio: [0, 0.0412], markets: [{ name: "S&P 500", returns: [0, -0.01] }], leftOut: [], jumped: {}, failed: [] });
  vi.mocked(loadGrades).mockResolvedValue({ grades: [{ symbol: "KO", zone: "2X", graded: true }], failed: [] });
});

/** Every key and every number anywhere in `value`. */
function walk(value: unknown, found = { keys: new Set<string>(), numbers: new Set<number>() }) {
  if (typeof value === "number") found.numbers.add(value);
  else if (typeof value === "object" && value !== null) {
    for (const [key, each] of Object.entries(value)) {
      if (!Array.isArray(value)) found.keys.add(key);
      walk(each, found);
    }
  }
  return found;
}

describe("portfolioReport", () => {
  it("gives each holding's weight, gain and distance from its target, heaviest first", async () => {
    const { baseCurrency, gainPct, holdings, cash, rules } = await portfolioReport({}, NOW);
    expect([baseCurrency, gainPct]).toEqual(["SEK", 22.08]);
    expect(holdings).toEqual([
      { symbol: "VOLV-B.ST", name: "Volvo B", weightPct: 61.2, todayPct: -0.99, gainPct: 25, targetPct: 50, shortOfTargetPct: -11.2, drifted: "above" },
      { symbol: "KO", name: "Coca-Cola", weightPct: 21, todayPct: 2.04, gainPct: 14.29, targetPct: 30, shortOfTargetPct: 9, drifted: "below" },
      { symbol: "SE0001234567", name: "Påhittad fond", weightPct: 7.8, todayPct: 0, pricedByUserOn: "2026-12-01" },
    ]);
    expect(cash).toEqual([{ currency: "SEK", weightPct: 10 }]);
    expect(rules).toEqual({ marginPct: 2, sectorLimits: [{ name: "Industrials", weightPct: 61.2, limitPct: 60, overPct: 1.2 }], currencyLimits: [{ name: "USD", weightPct: 21, limitPct: 45 }] });
  });

  it("gives the panel's exposure, risk and return", async () => {
    const report = await portfolioReport({}, NOW);
    const valued = valuePortfolio(MINE, new Map(QUOTES.map((each) => [each.symbol, each])), new Map(QUOTES.map((each) => [each.symbol, each])), NOW);
    const { concentration } = exposure(valued, new Map(MAKEUPS.map((each) => [each.symbol, each])));
    expect(report.exposure).toEqual({
      largestPct: 61.2,
      fiveLargestPct: 90,
      asConcentratedAsEqualHoldings: Number(concentration!.equal.toFixed(1)),
      sectorsPct: { Industrials: 61.2, "Consumer Defensive": 21, Cash: 10, "Not known": 7.8 },
      currenciesPct: { SEK: 79, USD: 21 },
      countriesPct: { Sweden: 61.2, "United States": 21, Cash: 10, "Not known": 7.8 },
    });
    const { held, cash } = heldIn(valued, "SEK");
    const risk = riskOf(held, cash, WEEKS)!;
    expect(report.risk).toMatchObject({
      yearlySwingPct: Math.round(100 * risk.volatility),
      ifSp500Falls20Pct: Math.round(100 * risk.marketFall),
      worstFall: { pct: Math.round(-100 * risk.worst!.size), from: risk.worst!.from, to: risk.worst!.to },
      coversPct: 92.2,
      leftOut: ["SE0001234567"],
    });
    expect(report.returnSinceStart).toEqual({ currency: "SEK", from: "2026-12-01", to: "2026-12-21", portfolioPct: 4.12, marketsPct: { "S&P 500": -1 } });
  });

  it("holds no amounts, share counts or costs unless asked for", async () => {
    const { keys, numbers } = walk(await portfolioReport({}, NOW));
    for (const key of ["amounts", "amount", "value", "total", "shares", "averageCost", "averagePaid", "gain", "shortOfTarget", "over", "newMoney"]) expect(keys).not.toContain(key);
    // The total, the values, the shares, the costs and the cash.
    for (const number of [100_000, 21_000, 61_200, 7_800, 42, 204, 78, 40, 437.5, 240, 10_000]) expect(numbers).not.toContain(number);
    expect([...numbers].every((number) => Math.abs(number) <= 100)).toBe(true);
  });

  it("adds them when asked", async () => {
    const report = await portfolioReport({ amounts: true }, NOW);
    expect(report.amounts).toEqual({ total: 100_000, today: -192, gain: { total: 14_865, fromSharePrices: 16_834, fromExchangeRates: -1969, notSplit: 0 } });
    expect(report.holdings[1]).toMatchObject({ symbol: "KO", shares: 42, value: 21_000, gain: 2625, averageCost: { amount: 40, currency: "USD" }, averagePaid: { amount: 437.5, currency: "SEK" }, shortOfTarget: 9000 });
    expect(report.cash).toEqual([{ currency: "SEK", weightPct: 10, amount: 10_000, value: 10_000 }]);
    expect(report.rules.sectorLimits[0]).toMatchObject({ overPct: 1.2, over: 1200 });
  });

  it("splits new money by the user's rules, and says why", async () => {
    const { newMoney } = await portfolioReport({ newMoney: 5000 }, NOW);
    expect(loadGrades).toHaveBeenCalledWith(["KO", "VOLV-B.ST"]);
    expect(newMoney).toEqual({
      money: 5000,
      split: [
        { symbol: "KO", amount: 5000, shares: 10, dcaZone: "2X Buy", reason: "by its gap to target times its DCA multiple" },
        { symbol: "VOLV-B.ST", amount: 0, dcaZone: "Not graded, counts as 1X", reason: "at or over its target" },
      ],
      leftAsCash: 0,
    });
  });

  it("says what it couldn't count, and has no return on the first day", async () => {
    vi.mocked(quotes).mockImplementation(async (symbols) => QUOTES.filter(({ symbol }) => symbols.includes(symbol) && symbol !== "USDSEK=X"));
    vi.mocked(loadMakeups).mockResolvedValue({ makeups: [], failed: ["KO"] });
    vi.mocked(loadPerformance).mockResolvedValue({ base: "SEK", dates: ["2026-12-22"], portfolio: [0], markets: [], leftOut: [], jumped: {}, failed: [] });
    const report = await portfolioReport({}, NOW);
    expect(report.notInTotal).toEqual(["KO: no USD/SEK rate"]);
    expect(report.exposure).toMatchObject({ notAnswered: ["KO"] });
    expect(report.returnSinceStart).toBeNull();
  });

  it("says there's no portfolio before one is entered", async () => {
    vi.mocked(readPortfolio).mockResolvedValue({ base: "SEK", holdings: [], cash: [] });
    await expect(portfolioReport()).rejects.toThrow("hasn't entered a portfolio");
  });
});
