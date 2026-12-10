import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { dcaOut, TOOLS, thesisOut } from "./mcpTools";
import type { Bar, DailyClose, History, Quote, Thesis } from "./types";

vi.mock("./providers/quotes", () => ({ quotes: vi.fn() }));
vi.mock("./load", () => ({ loadThesis: vi.fn(), loadValuation: vi.fn() }));
const { quotes } = await import("./providers/quotes");
const { loadThesis, loadValuation } = await import("./load");

const tool = (name: string) => TOOLS.find((each) => each.name === name)!;

beforeEach(() => vi.mocked(quotes).mockReset());

describe("quote", () => {
  const aapl: Quote = { symbol: "AAPL", name: "Apple Inc.", type: "EQUITY", currency: "USD", price: 190.5, change: -1.23456, changePercent: -0.64321, time: 1_765_000_000 };

  it("asks once per symbol, in capitals, and lists the ones with no data", async () => {
    vi.mocked(quotes).mockResolvedValue([aapl]);
    const answer = await tool("quote").run({ symbols: ["aapl", "AAPL", "zzqxw"] });
    expect(quotes).toHaveBeenCalledWith(["AAPL", "ZZQXW"]);
    expect(answer).toMatchObject({ quotes: [{ symbol: "AAPL", price: 190.5, change: -1.2346, changePercent: -0.64 }], notFound: ["ZZQXW"] });
  });

  it("gives the price's time as a date and time", async () => {
    vi.mocked(quotes).mockResolvedValue([aapl]);
    const answer = (await tool("quote").run({ symbols: ["AAPL"] })) as { quotes: { time: string }[] };
    expect(answer.quotes[0].time).toBe("2025-12-06T05:46:40.000Z");
  });

  it("turns away a missing list or a bad symbol before asking Yahoo", async () => {
    await expect(tool("quote").run({})).rejects.toBeInstanceOf(ApiError);
    await expect(tool("quote").run({ symbols: ["AAPL", "no spaces"] })).rejects.toThrow("Invalid symbol");
    expect(quotes).not.toHaveBeenCalled();
  });
});

describe("thesis_check", () => {
  const WEEK = 7 * 86_400;
  // Monday 6 January 2025, 00:00 UTC.
  const MONDAY = Date.UTC(2025, 0, 6) / 1000;
  const bar = (i: number, close: number): Bar => ({ time: MONDAY + i * WEEK, open: close, high: close + 0.5, low: close - 0.5, close, volume: 1000 });
  /** A stock climbing 1 a week from 100, against a flat market. */
  const climbing = (weeks: number): Thesis => ({
    symbol: "UP",
    currency: "USD",
    timeZone: "UTC",
    weeks: Array.from({ length: weeks }, (_, i) => bar(i, 100 + i)),
    benchmark: { symbol: "^GSPC", name: "S&P", weeks: Array.from({ length: weeks }, (_, i) => ({ time: MONDAY + i * WEEK, close: 5000 })) },
    earnings: [],
  });

  it("gives THS's table for the latest week, without Market mood", () => {
    const answer = thesisOut(climbing(60));
    expect(answer).toMatchObject({ symbol: "UP", market: "S&P", week: "2026-02-23", close: 159 });
    expect(answer.summary).toEqual({
      Trend: "Uptrend",
      "vs 40w line": "+14%",
      "12m return": "+49% (S&P +0%)",
      "Rel. strength": "Beating market",
      "From 52w high": "-0%",
      "Earnings weeks vs mkt": "n/a",
    });
    expect(answer.line40wRising).toBe(true);
    expect(answer.line40w).toBe(139.5);
  });

  it("says there's no data rather than answering with nothing", () => {
    expect(() => thesisOut({ ...climbing(0) })).toThrow("No data for UP");
  });

  it("loads the symbol in capitals", async () => {
    vi.mocked(loadThesis).mockResolvedValue(climbing(60));
    await tool("thesis_check").run({ symbol: "up" });
    expect(loadThesis).toHaveBeenCalledWith("UP");
  });
});

describe("index_valuation", () => {
  it("rounds the multiples, times the level, keeps an index's error, and dates the Treasury yield", async () => {
    vi.mocked(loadValuation).mockResolvedValue({
      indices: [
        {
          name: "S&P 500",
          symbol: "^GSPC",
          level: 6000,
          time: 1_765_000_000,
          members: 503,
          priced: 500,
          trailing: { pe: 24.123456, eps: 248.7654, coverage: 0.98765 },
          thisYear: { pe: 22.5, eps: 266.66, coverage: 0.97 },
          nextYear: { coverage: 0 },
          medianNextYearPe: 18.04321,
        },
        { name: "Nasdaq-100", symbol: "^NDX", error: "Nasdaq isn't responding" },
      ],
      treasury: { date: "2026-12-04", value: 4.12 },
    });
    expect(await tool("index_valuation").run({})).toMatchObject({
      indices: [
        { name: "S&P 500", level: 6000, levelTime: "2025-12-06T05:46:40.000Z", trailing: { pe: 24.12, eps: 248.77, coverage: 0.988 }, nextYear: { coverage: 0 }, medianNextYearPe: 18.04 },
        { name: "Nasdaq-100", error: "Nasdaq isn't responding" },
      ],
      treasury10y: { percent: 4.12, date: "2026-12-04" },
    });
  });
});

describe("dca_optimizer", () => {
  /** Months of 21 trading days each, every day at that month's close, from 2000-01, as DCA's own tests build them. */
  const monthly = (closes: number[]): DailyClose[] =>
    closes.flatMap((close, m) => {
      const month = `${2000 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
      return Array.from({ length: 21 }, (_, d) => ({ date: `${month}-${String(d + 1).padStart(2, "0")}`, close, adjClose: close }));
    });
  /** A stock climbing 1 a month from 100 to 168, then dropping back to 100: 40.5% below its 52-week high. */
  const dropped: History = {
    symbol: "DIP",
    type: "EQUITY",
    currency: "USD",
    days: monthly([...Array.from({ length: 69 }, (_, m) => 100 + m), 100]),
    dividends: [],
  };

  it("gives this month's zone, its multiple and DCA's own reason", () => {
    const answer = dcaOut(dropped);
    expect(answer).toMatchObject({ symbol: "DIP", asOf: "2005-10-21" });
    expect(answer.thisMonth).toEqual({
      month: "2005-10",
      zone: "4X Extreme buy",
      multiple: 4,
      graded: true,
      reason: "40% below its 52-week high: deeper than 100% of its month-ends since 2000.",
      belowHigh52wPct: 40.5,
      aboveAverage10mPct: expect.any(Number),
      stillFalling: true,
    });
  });

  it("lists the last twelve months' zones, and how many months fell in each", () => {
    const answer = dcaOut(dropped);
    expect(answer.lastTwelveMonths).toHaveLength(12);
    expect(answer.lastTwelveMonths.at(-1)).toEqual({ month: "2005-10", zone: "4X Extreme buy" });
    expect(answer.monthsInEachZone).toMatchObject({ "4X Extreme buy": 1 });
  });

  it("compares following the zones with plain DCA, overall and window by window", () => {
    const answer = dcaOut(dropped);
    expect(answer.backtest).toMatchObject({ monthlyAmount: 100, dividendsReinvested: true, followingTheZones: { invested: expect.any(Number) } });
    expect(answer.windowsWhereZonesBeatPlain.map(({ years }) => years)).toEqual([1, 3, 5, 10]);
  });

  it("backtests an index on price alone, as the panel does, and a fund with its dividends", () => {
    expect(dcaOut({ ...dropped, symbol: "^GSPC", type: "INDEX" }).backtest).toMatchObject({ dividendsReinvested: false });
    expect(dcaOut({ ...dropped, type: "ETF" }).backtest).toMatchObject({ dividendsReinvested: true });
    expect(dcaOut({ ...dropped, type: "MUTUALFUND" }).backtest).toMatchObject({ dividendsReinvested: true });
  });

  it("says when a listing is too young to grade", () => {
    const answer = dcaOut({ ...dropped, days: monthly(Array.from({ length: 30 }, (_, m) => 100 + m)) });
    expect(answer.thisMonth).toMatchObject({ graded: false, reason: expect.stringContaining("Not enough history") });
    expect(new Set(answer.lastTwelveMonths.map(({ zone }) => zone))).toEqual(new Set(["Not graded"]));
  });

  it("says why it can't grade a currency, or a symbol with no closes", () => {
    expect(() => dcaOut({ ...dropped, symbol: "EURUSD=X", type: "CURRENCY" })).toThrow("EURUSD=X is a currency");
    expect(() => dcaOut({ ...dropped, days: [] })).toThrow("no daily closes");
  });

  it("is one of the tools", () => {
    expect(TOOLS.map(({ name }) => name)).toContain("dca_optimizer");
  });
});
