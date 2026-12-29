import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { loadFinds, loadGrades, loadIndexCloses, loadIndexMap, loadLines, loadMakeups, loadPerformance, loadPriceWeeks, loadSignals, loadTrends } from "./load";
import { largeUsShares, sp500Members, sp500Sectors, stockholmShares } from "./providers/indexMembers";
import * as yahoo from "./providers/yahoo";
import { EMPTY_LIST } from "./ruleSignals";
import type { LoggedTrade } from "./signalTrades";
import type { Quote } from "./types";

vi.mock("./providers/yahoo");
vi.mock("./providers/indexMembers");

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadIndexMap", () => {
  it("puts each stock's sector beside its quote, and counts the ones Yahoo has no quote for", async () => {
    vi.mocked(sp500Sectors).mockResolvedValue([{ symbol: "KO", sector: "Consumer Staples" }, { symbol: "JPM", sector: "Financials" }, { symbol: "NEW" }]);
    const quote = (symbol: string) => ({ symbol, name: symbol, price: 10, changePercent: 1, value: 100 });
    vi.mocked(yahoo.memberQuotes).mockResolvedValue([quote("JPM"), quote("KO")]);

    expect(await loadIndexMap()).toEqual({ members: 3, stocks: [{ ...quote("JPM"), sector: "Financials" }, { ...quote("KO"), sector: "Consumer Staples" }] });
    expect(yahoo.memberQuotes).toHaveBeenCalledWith(["KO", "JPM", "NEW"]);
  });
});

describe("loadSignals", () => {
  const days = (count: number) => Array.from({ length: count }, (_, i) => ({ date: new Date(Date.UTC(2026, 11, 24 - count + 1 + i)).toISOString().slice(0, 10), close: 100 + (i % 2), adjClose: 100 + (i % 2) }));
  const histories: Record<string, number> = { KO: 400, "VOLV-B.ST": 300, NEW: 100 };
  const load = (symbols: string[], trades: LoggedTrade[] = []) => loadSignals({ ...EMPTY_LIST, symbols }, trades, new Date(2026, 11, 28));

  beforeEach(() => {
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => {
      if (symbol === "DOWN") throw new Error("down");
      if (!histories[symbol]) throw new ApiError(404, "Unknown symbol");
      return { symbol, type: "EQUITY", days: days(histories[symbol]), dividends: [] };
    });
    vi.mocked(yahoo.quote).mockResolvedValue([{ symbol: "KO", name: "The Coca-Cola Company" } as Quote]);
  });

  it("reads the rule on each stock, by name, and lists the ones it can't", async () => {
    const { stocks, ...missing } = await load(["KO", "NEW", "DOWN", "GONE", "VOLV-B.ST"]);
    expect(stocks).toEqual([expect.objectContaining({ symbol: "KO", name: "The Coca-Cola Company", date: "2026-12-24", close: 101 }), expect.not.objectContaining({ name: expect.anything() })]);
    expect(stocks[1].symbol).toBe("VOLV-B.ST");
    // A price that swings between two closes gives no trades.
    expect(missing).toEqual({ record: undefined, short: ["NEW"], unknown: ["GONE"], failed: ["DOWN"] });
  });

  it("checks what you've logged and still own by your own trade, on the list or not", async () => {
    const own = { symbol: "VOLV-B.ST", bought: "2026-12-23", price: 80, cost: 0 };
    const { stocks } = await load(["KO"], [own, { ...own, symbol: "PEP", sold: "2026-12-24", soldFor: 90 }]);
    expect(stocks.map(({ symbol, mine }) => [symbol, mine])).toEqual([
      ["VOLV-B.ST", { bought: "2026-12-23", price: 80, gain: expect.closeTo(101 / 80 - 1, 12), sells: "2026-12-24" }],
      ["KO", undefined],
    ]);
    expect((await load([], [own])).stocks).toHaveLength(1);
  });

  it("still answers without the names, and asks nothing for an empty list", async () => {
    vi.mocked(yahoo.quote).mockRejectedValue(new Error("down"));
    expect((await load(["KO"])).stocks).toHaveLength(1);
    vi.mocked(yahoo.quote).mockClear();
    expect(await load([])).toEqual({ stocks: [], short: [], unknown: [], failed: [] });
    expect(yahoo.quote).not.toHaveBeenCalled();
  });
});

describe("loadIndexCloses", () => {
  it("gives the S&P 500 on the days of the trades you finished, and asks for nothing without any", async () => {
    const day = (date: string, close: number) => ({ date, close, adjClose: close });
    vi.mocked(yahoo.history).mockResolvedValue({ symbol: "^GSPC", type: "INDEX", days: [day("2026-12-23", 7000), day("2026-12-24", 7070)], dividends: [] });
    const open = { symbol: "KO", bought: "2026-12-23", price: 80, cost: 0 };
    expect(await loadIndexCloses([open])).toEqual({});
    expect(yahoo.history).not.toHaveBeenCalled();
    expect(await loadIndexCloses([open, { ...open, sold: "2026-12-26", soldFor: 81 }])).toEqual({ "2026-12-23": 7000, "2026-12-26": 7070 });
    expect(yahoo.history).toHaveBeenCalledWith("^GSPC");
  });
});

describe("loadFinds", () => {
  /** Up 40% in a year, in small steps up and down. */
  const rise = (from: number) => Array.from({ length: 700 }, (_, i) => ({ date: new Date(Date.UTC(2026, 11, 24 - 699 + i)).toISOString().slice(0, 10), close: from * 1.4 ** (i / 252) + (i % 3), adjClose: from * 1.4 ** (i / 252) + (i % 3) }));
  const trend = (symbol: string, more = {}) => ({ symbol, name: `${symbol} Inc.`, price: 100, yearPercent: 40, longAverage: 90, trailingEps: 3, nextYearEps: 4, ...more });
  const find = (market: Parameters<typeof loadFinds>[1] = "sp500") => loadFinds({ ...EMPTY_LIST, rule: { ...EMPTY_LIST.rule, year: 20 } }, market, new Date(2026, 11, 28));

  it("asks for the prices of those that make money and could fit only, and counts the ones without an answer", async () => {
    vi.mocked(sp500Members).mockResolvedValue(["KO", "JPM", "LOSS", "WEAK", "DOWN", "GONE", "FLAT"]);
    vi.mocked(yahoo.memberTrends).mockResolvedValue([trend("KO"), trend("JPM"), trend("LOSS", { trailingEps: -1 }), trend("WEAK", { yearPercent: -10 }), trend("DOWN"), trend("FLAT")]);
    vi.mocked(yahoo.recentHistory).mockImplementation(async (symbol) => {
      if (symbol === "DOWN") throw new Error("down");
      const days = rise(symbol === "KO" ? 50 : 500).map((day) => (symbol === "FLAT" ? { ...day, close: 10, adjClose: 10 } : day));
      return { symbol, type: "EQUITY", days, dividends: [] };
    });

    const { members, stocks, failed } = await find();

    expect(vi.mocked(yahoo.recentHistory).mock.calls.map(([symbol]) => symbol)).toEqual(["KO", "JPM", "DOWN", "FLAT"]);
    expect({ members, failed }).toEqual({ members: 7, failed: 2 });
    expect(stocks.map(({ symbol }) => symbol).toSorted()).toEqual(["JPM", "KO"]);
    expect(stocks[0]).toMatchObject({ name: expect.stringContaining("Inc."), date: "2026-12-24", stands: "waits", up: expect.closeTo(0.4, 1) });
  });

  it("looks through Stockholm's and the other large US companies that trade enough, and leaves out what's in the index", async () => {
    vi.mocked(sp500Members).mockResolvedValue(["KO", "BRK-B"]);
    vi.mocked(stockholmShares).mockResolvedValue(["VOLV-A.ST", "VOLV-B.ST", "TINY.ST", "GONE.ST"]);
    vi.mocked(largeUsShares).mockResolvedValue(["KO", "BRK-A", "GRMN", "SLOW"]);
    const traded: Record<string, number> = { "VOLV-A.ST": 15e6, "VOLV-B.ST": 900e6, "TINY.ST": 1e6, GRMN: 200e6, SLOW: 20e6 };
    vi.mocked(yahoo.memberTrends).mockImplementation(async (symbols) => symbols.filter((symbol) => symbol !== "GONE.ST").map((symbol) => trend(symbol, { traded: traded[symbol] })));
    vi.mocked(yahoo.recentHistory).mockImplementation(async (symbol) => ({ symbol, type: "EQUITY", days: rise(50), dividends: [] }));

    expect(await find("stockholm")).toEqual({ members: 1, failed: 0, stocks: [expect.objectContaining({ symbol: "VOLV-B.ST" })] });
    expect(await find("us")).toEqual({ members: 1, failed: 0, stocks: [expect.objectContaining({ symbol: "GRMN" })] });
    expect(vi.mocked(yahoo.memberTrends).mock.calls.at(-1)).toEqual([["GRMN", "SLOW"]]);
  });
});

describe("loadPriceWeeks", () => {
  /** A close on each of the last two Fridays before 22 December 2026. */
  const history = (symbol: string, currency: string, before: number, after: number) => ({
    symbol,
    type: "EQUITY",
    currency,
    days: [{ date: "2026-12-11", close: before, adjClose: before }, { date: "2026-12-18", close: after, adjClose: after }],
    dividends: [],
  });
  const HISTORIES = [history("KO", "USD", 60, 66), history("VOD.L", "GBp", 90, 99), history("VOLV-B.ST", "SEK", 300, 310), history("^GSPC", "USD", 7000, 7100), history("USDSEK=X", "SEK", 10, 11), history("GBPSEK=X", "SEK", 13, 12)];
  const load = (symbols: string[]) => loadPriceWeeks(symbols, "SEK", new Date(2026, 11, 22));

  it("converts each week's price at that week's rate, pence as pounds", async () => {
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => HISTORIES.find((each) => each.symbol === symbol)!);
    const { weeks, closes, market, marketInBase, failed } = await load(["KO", "VOD.L", "VOLV-B.ST", "USDSEK=X"]);
    expect(weeks.slice(-2)).toEqual(["2026-12-11", "2026-12-18"]);
    const last = Object.fromEntries(Object.entries(closes).map(([symbol, list]) => [symbol, list.slice(-3)]));
    expect(last).toEqual({ KO: [null, 600, 726], "VOD.L": [null, expect.closeTo(11.7), expect.closeTo(11.88)], "VOLV-B.ST": [null, 300, 310], "USDSEK=X": [null, 10, 11] });
    expect([market.slice(-2), marketInBase.slice(-2)]).toEqual([[7000, 7100], [70000, 78100]]);
    expect(failed).toEqual([]);
  });

  it("counts a fund's day in the wrong currency as no move, and says when it was", async () => {
    const odd = { ...history("ODD.ST", "SEK", 54, 520), days: [{ date: "2026-12-04", close: 510, adjClose: 510 }, { date: "2026-12-10", close: 54, adjClose: 54 }, { date: "2026-12-11", close: 520, adjClose: 520 }] };
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => [...HISTORIES, odd].find((each) => each.symbol === symbol)!);
    const { closes, jumped } = await load(["ODD.ST", "KO"]);
    expect(closes["ODD.ST"].slice(-3)).toEqual([expect.closeTo(520), 520, 520]);
    expect(jumped).toEqual({ "ODD.ST": "2026-12-11" });
  });

  it("has no prices for a symbol Yahoo doesn't have, and names the ones it didn't answer for", async () => {
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => {
      if (symbol === "SE0001234567") throw new ApiError(404, "Unknown symbol");
      if (symbol === "KO") throw new Error("down");
      return HISTORIES.find((each) => each.symbol === symbol)!;
    });
    const { closes, failed } = await load(["SE0001234567", "KO"]);
    expect(failed).toEqual(["KO"]);
    expect([closes["SE0001234567"], closes.KO].map((list) => list.every((each) => each === null))).toEqual([true, true]);
  });
});

describe("loadLines", () => {
  /** Two days before the six months begin, for the chart's averages, and then `count` days. */
  const chart = (symbol: string, count: number) => ({
    symbol,
    range: "6M" as const,
    interval: "1d",
    timeZone: "UTC",
    from: 2,
    bars: Array.from({ length: count + 2 }, (_, time) => ({ time, open: 1, high: 1, low: 1, close: 100 + time, volume: 0 })),
  });

  it("goes through a close a week to the latest one, from where the chart starts", async () => {
    vi.mocked(yahoo.chart).mockImplementation(async (symbol) => chart(symbol, 12));
    expect(await loadLines(["KO"])).toEqual({ KO: [103, 108, 113] });
    expect(yahoo.chart).toHaveBeenCalledExactlyOnceWith("KO", "6M");
  });

  it("has none for a symbol that fails, and still the others'", async () => {
    vi.mocked(yahoo.chart).mockImplementation(async (symbol) => {
      if (symbol === "GONE") throw new ApiError(404, "Unknown symbol");
      if (symbol === "PEP") throw new Error("down");
      return chart(symbol, 1);
    });
    expect(await loadLines(["GONE", "PEP", "KO"])).toEqual({ GONE: [], PEP: [], KO: [102] });
  });
});

describe("loadPerformance", () => {
  const history = (symbol: string, currency: string, ...closes: number[]) => ({ symbol, type: "EQUITY", currency, days: closes.map((close, i) => ({ date: `2026-12-${17 + i}`, close, adjClose: close })), dividends: [] });
  const HISTORIES = [history("KO", "USD", 50, 55), history("^SP500TR", "USD", 1000, 1010), history("USDSEK=X", "SEK", 10, 10), history("EURSEK=X", "SEK", 11, 11)];
  const NOTHING = { base: "USD", holdings: [], cash: [] };
  const MINE = { base: "SEK", holdings: [{ symbol: "KO", shares: 2 }, { symbol: "GONE", shares: 1 }], cash: [{ currency: "EUR", amount: 10 }] };
  // A Tuesday morning: Monday the 21st was the last full day.
  const NOW = new Date(2026, 11, 22, 9);

  it("starts on the first day with something in it, and asks for the exchange rates it needs", async () => {
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => {
      const found = HISTORIES.find((each) => each.symbol === symbol);
      if (found) return found;
      throw symbol === "GONE" ? new ApiError(404, "Unknown symbol") : new Error("down");
    });
    const result = await loadPerformance([{ date: "2026-12-01", portfolio: NOTHING }, { date: "2026-12-17", portfolio: MINE }], NOW);
    // 1,000 kr of KO up 10%, and 110 kr of euros.
    expect(result).toEqual({
      base: "SEK",
      dates: ["2026-12-17", "2026-12-18", "2026-12-21"],
      portfolio: [0, expect.closeTo(100 / 1110), expect.closeTo(100 / 1110)],
      markets: [{ name: "S&P 500", returns: [0, expect.closeTo(0.01), expect.closeTo(0.01)] }],
      leftOut: ["GONE"],
      jumped: {},
      failed: ["XACT-OMXS30.ST"],
    });
  });

  it("has nothing before anything is saved", async () => {
    expect(await loadPerformance([], NOW)).toBeUndefined();
    expect(await loadPerformance([{ date: "2026-12-01", portfolio: NOTHING }], NOW)).toBeUndefined();
  });
});

describe("loadGrades", () => {
  it("gives each symbol's zone this month and the month before's, and leaves out what DCA doesn't grade", async () => {
    // Five years that end in a crash on 5 December: the deepest drop so far.
    const days = Array.from({ length: 1826 }, (_, i) => ({ date: new Date(Date.UTC(2021, 11, 20 + i)).toISOString().slice(0, 10), close: i > 1810 ? 50 : 100 + (i % 40), adjClose: 100 }));
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => {
      if (symbol === "SE0001234567") throw new ApiError(404, "Unknown symbol");
      if (symbol === "KO") throw new Error("down");
      return { symbol, type: symbol === "GC=F" ? "FUTURE" : "EQUITY", days: symbol === "NEW" ? days.slice(-30) : days, dividends: [] };
    });
    expect(await loadGrades(["PEP", "NEW", "GC=F", "SE0001234567", "KO"])).toEqual({ grades: [{ symbol: "PEP", zone: "4X", graded: true, before: "2X" }, { symbol: "NEW", zone: "1X", graded: false }], failed: ["KO"] });
  });
});

describe("loadTrends", () => {
  it("names the ones with too few prices, and the ones Yahoo didn't answer for", async () => {
    vi.mocked(yahoo.chart).mockImplementation(async (symbol) => {
      if (symbol === "GONE") throw new ApiError(404, "Unknown symbol");
      if (symbol === "PEP") throw new Error("down");
      // Flat for 60 weeks, or for one.
      const bars = Array.from({ length: symbol === "NEW" ? 5 : 420 }, (_, i) => ({ time: Date.UTC(2026, 11, 22 - i, 15) / 1000, open: 1, high: 1, low: 1, close: 1, volume: 0 })).reverse();
      return { symbol, range: "6M", interval: "1d", timeZone: "UTC", from: 0, bars };
    });
    expect(await loadTrends(["KO", "NEW", "GONE", "PEP", "KO"], new Date(Date.UTC(2026, 11, 23)))).toEqual({ trends: { KO: "Mixed" }, changes: [], short: expect.toSatisfy((short: string[]) => short.toSorted().join() === "GONE,NEW"), failed: ["PEP"] });
    expect(yahoo.chart).toHaveBeenCalledTimes(4);
  });
});

describe("loadMakeups", () => {
  it("counts an unknown symbol as nothing known, and names the ones Yahoo didn't answer for", async () => {
    vi.mocked(yahoo.makeup).mockImplementation(async (symbol) => {
      if (symbol === "ODD") throw new ApiError(404, "Unknown symbol");
      if (symbol === "KO") throw new Error("down");
      return { symbol, fund: true, parts: { Technology: 1 } };
    });
    expect(await loadMakeups(["SPY", "ODD", "KO", "SPY"])).toEqual({ makeups: [{ symbol: "SPY", fund: true, parts: { Technology: 1 } }, { symbol: "ODD", fund: false, parts: {} }], failed: ["KO"] });
  });
});
