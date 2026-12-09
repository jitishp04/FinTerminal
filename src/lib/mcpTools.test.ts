import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { TOOLS, thesisOut } from "./mcpTools";
import type { Bar, Quote, Thesis } from "./types";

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
