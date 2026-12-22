import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { dcaOut, TOOLS, thesisOut, watchlistReport } from "./mcpTools";
import type { Bar, DailyClose, History, Quote, Thesis } from "./types";

vi.mock("./providers/quotes", () => ({ quotes: vi.fn() }));
vi.mock("./load", () => ({ loadThesis: vi.fn(), loadValuation: vi.fn() }));
vi.mock("./providers/yahoo", () => ({ history: vi.fn(), upcomingEarnings: vi.fn() }));
vi.mock("./providers/sec", () => ({ filings: vi.fn() }));
vi.mock("./filingIndex", async (original) => ({ ...(await original<typeof import("./filingIndex")>()), updateIndex: vi.fn(), searchFilings: vi.fn() }));
vi.mock("./watchlistFile", () => ({ readWatchlist: vi.fn() }));
vi.mock("./portfolioReport", () => ({ portfolioReport: vi.fn() }));
const { quotes } = await import("./providers/quotes");
const { loadThesis, loadValuation } = await import("./load");
const { history, upcomingEarnings } = await import("./providers/yahoo");
const { filings } = await import("./providers/sec");
const { searchFilings, updateIndex } = await import("./filingIndex");
const { readWatchlist } = await import("./watchlistFile");
const { portfolioReport } = await import("./portfolioReport");

const tool = (name: string) => TOOLS.find((each) => each.name === name)!;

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

describe("portfolio_report", () => {
  it("leaves out amounts unless they're asked for, and refuses what isn't an amount", async () => {
    const run = tool("portfolio_report").run;
    await run({});
    expect(portfolioReport).toHaveBeenLastCalledWith({ amounts: undefined, newMoney: undefined });
    await run({ amounts: true, newMoney: 5000 });
    expect(portfolioReport).toHaveBeenLastCalledWith({ amounts: true, newMoney: 5000 });
    for (const args of [{ amounts: "yes" }, { newMoney: 0 }, { newMoney: "5000" }]) await expect(run(args)).rejects.toThrow(/^Give (amounts|newMoney) as/);
  });
});

describe("watchlist_report", () => {
  type Row = { symbol: string; thesis: Record<string, unknown>; dca: Record<string, unknown> };
  type Report = { from: string; rows: Row[] };
  const report = async (args: Record<string, unknown>) => (await tool("watchlist_report").run(args)) as Report;

  let folder: string;

  beforeEach(async () => {
    // The watchlist's report saves each day's table: never in the real data folder.
    folder = await mkdtemp(join(tmpdir(), "finterminal-report-"));
    vi.stubEnv("FINTERMINAL_DATA", folder);
    vi.mocked(loadThesis).mockReset().mockImplementation(async (symbol) => ({ ...climbing(60), symbol }));
    vi.mocked(history).mockReset().mockImplementation(async (symbol) => ({ ...dropped, symbol }));
    vi.mocked(upcomingEarnings).mockReset().mockResolvedValue([]);
    vi.mocked(filings).mockReset().mockRejectedValue(new ApiError(404, "No SEC filings"));
    vi.mocked(readWatchlist).mockReset();
    vi.mocked(updateIndex).mockReset();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(folder, { recursive: true, force: true });
  });

  it("gives each row's figures as thesis_check and dca_optimizer give them", async () => {
    const [row] = (await report({ symbols: ["up"] })).rows;
    const thesis = (await tool("thesis_check").run({ symbol: "UP" })) as Record<string, unknown>;
    const dca = (await tool("dca_optimizer").run({ symbol: "UP" })) as { asOf: string; thisMonth: Record<string, unknown> };
    expect(row.symbol).toBe("UP");
    expect(Object.keys(row.thesis)).toEqual(["week", "close", "currency", "summary", "line40wRising", "latestSignal"]);
    for (const [field, value] of Object.entries(row.thesis)) expect(value, field).toEqual(thesis[field]);
    expect(row.dca.asOf).toBe(dca.asOf);
    for (const [field, value] of Object.entries(dca.thisMonth)) expect(row.dca[field], field).toEqual(value);
    expect(row.dca).toMatchObject({ zone: "4X Extreme buy", multiple: 4, stillFalling: true });
  });

  it("keeps what fails to its own row: a currency, an unknown ticker, a young listing, a source that breaks", async () => {
    vi.mocked(history).mockImplementation(async (symbol) => {
      if (symbol === "EURUSD=X") return { ...dropped, symbol, type: "CURRENCY" };
      if (symbol === "ZZQXW") throw new ApiError(404, "No data for ZZQXW");
      if (symbol === "YOUNG") return { ...dropped, symbol, days: monthly(Array.from({ length: 30 }, (_, m) => 100 + m)) };
      if (symbol === "FLAKY") throw new Error("socket hang up");
      return { ...dropped, symbol };
    });
    vi.mocked(loadThesis).mockImplementation(async (symbol) => {
      if (symbol === "ZZQXW") throw new ApiError(404, "No data for ZZQXW");
      return { ...climbing(60), symbol };
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rows } = await report({ symbols: ["UP", "EURUSD=X", "ZZQXW", "YOUNG", "FLAKY"] });
    expect(rows.map(({ symbol }) => symbol)).toEqual(["UP", "EURUSD=X", "ZZQXW", "YOUNG", "FLAKY"]);
    expect(rows[0].dca).toMatchObject({ zone: "4X Extreme buy" });
    expect(rows[1]).toMatchObject({ thesis: { summary: { Trend: "Uptrend" } }, dca: { error: expect.stringContaining("EURUSD=X is a currency") } });
    expect(rows[2]).toEqual({ symbol: "ZZQXW", thesis: { error: "No data for ZZQXW" }, dca: { error: "No data for ZZQXW" } });
    expect(rows[3].dca).toMatchObject({ graded: false, reason: expect.stringContaining("Not enough history") });
    expect(rows[4].dca).toEqual({ error: "The data source failed. Try again shortly." });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("works on four symbols at a time, and keeps the list's order", async () => {
    let busy = 0;
    let most = 0;
    vi.mocked(loadThesis).mockImplementation(async (symbol) => {
      most = Math.max(most, ++busy);
      await new Promise((resolve) => setTimeout(resolve, 5));
      busy--;
      return { ...climbing(60), symbol };
    });
    const symbols = Array.from({ length: 10 }, (_, i) => `S${i}`);
    const { rows } = await report({ symbols });
    expect(most).toBe(4);
    expect(rows.map(({ symbol }) => symbol)).toEqual(symbols);
  });

  it("reports on the saved watchlist when given no symbols, and says whose list it is", async () => {
    vi.mocked(readWatchlist).mockResolvedValue({ symbols: ["UP", "KO"], saved: true });
    const saved = await report({});
    expect(saved.from).toBe("the user's watchlist");
    expect(saved.rows.map(({ symbol }) => symbol)).toEqual(["UP", "KO"]);

    vi.mocked(readWatchlist).mockResolvedValue({ symbols: ["AAPL"], saved: false });
    expect((await report({})).from).toBe("FinTerminal's default list: the user hasn't saved a watchlist yet");

    vi.mocked(readWatchlist).mockClear();
    expect((await report({ symbols: ["KO", "ko"] })).from).toBe("the symbols asked for");
    expect(readWatchlist).not.toHaveBeenCalled();
    expect(loadThesis).toHaveBeenLastCalledWith("KO", undefined);
  });

  it("turns away an empty list, too many symbols, or a bad one before asking Yahoo", async () => {
    await expect(report({ symbols: [] })).rejects.toThrow("or none for the watchlist");
    await expect(report({ symbols: Array.from({ length: 51 }, (_, i) => `S${i}`) })).rejects.toThrow("At most 50");
    await expect(report({ symbols: ["AAPL", "no spaces"] })).rejects.toThrow("Invalid symbol");
    expect(loadThesis).not.toHaveBeenCalled();
  });

  describe("on the watchlist, day to day", () => {
    type Daily = Report & { date: string; comparedWith: string | null; changes: Record<string, unknown>[]; latestResults: unknown[]; notChecked?: string[] };
    const run = async (now: Date) => (await watchlistReport(undefined, now)) as unknown as Daily;
    // Friday 4 and Monday 7 December 2026, at 9 in the morning on the PC's clock.
    const FRIDAY = new Date(2026, 11, 4, 9);
    const MONDAY = new Date(2026, 11, 7, 9);
    const at = (date: Date) => date.getTime() / 1000;

    beforeEach(() => vi.mocked(readWatchlist).mockResolvedValue({ symbols: ["KO", "PEP"], saved: true }));

    it("saves the first day's rows, with nothing to compare yet", async () => {
      const friday = await run(FRIDAY);
      expect(friday).toMatchObject({ date: "2026-12-04", comparedWith: null, changes: [] });
      expect(await readdir(join(folder, "briefs"))).toEqual(["2026-12-04.json"]);
      const saved = JSON.parse(await readFile(join(folder, "briefs", "2026-12-04.json"), "utf8"));
      expect(saved).toEqual({ date: "2026-12-04", rows: friday.rows });
      expect(filings).not.toHaveBeenCalled();
    });

    it("starts bringing the filing index up to date for the list, without waiting for it", async () => {
      vi.mocked(updateIndex).mockReturnValue(new Promise(() => {}));
      await run(FRIDAY);
      expect(updateIndex).toHaveBeenCalledExactlyOnceWith(["KO", "PEP"], FRIDAY);
    });

    it("compares Monday with Friday: what moved, what's new, what was filed and who reports soon", async () => {
      await run(FRIDAY);
      vi.mocked(readWatchlist).mockResolvedValue({ symbols: ["KO", "PEP", "ORCL"], saved: true });
      // KO is as it was on Friday, but filed an 8-K today. PEP's month is now a plain 1X. ORCL is new, and reports on Thursday.
      vi.mocked(history).mockImplementation(async (symbol) =>
        symbol === "PEP" ? { ...dropped, symbol, days: monthly(Array.from({ length: 70 }, (_, m) => 100 + m)) } : { ...dropped, symbol },
      );
      vi.mocked(filings).mockImplementation(async (symbol) => {
        if (symbol !== "KO") throw new ApiError(404, "No SEC filings");
        const filing = (form: string, filed: string) => ({ form, filed, reportDate: null, url: `https://www.sec.gov/ko-${filed}.htm` });
        return { symbol, name: "Coca-Cola", filesAsHolder: false, filings: [filing("8-K", "2026-12-07"), filing("10-Q", "2026-10-23")] };
      });
      vi.mocked(upcomingEarnings).mockResolvedValue([
        { symbol: "ORCL", time: at(new Date(2026, 11, 10, 22)), estimate: false },
        { symbol: "KO", time: at(new Date(2027, 1, 9, 14)), estimate: true },
      ]);
      const monday = await run(MONDAY);
      expect(monday).toMatchObject({ date: "2026-12-07", comparedWith: "2026-12-04" });
      expect(monday.changes).toEqual([
        { symbol: "KO", kind: "filing", form: "8-K", filed: "2026-12-07", url: "https://www.sec.gov/ko-2026-12-07.htm" },
        { symbol: "PEP", kind: "zone", from: "4X Extreme buy", to: "1X Add" },
        { symbol: "ORCL", kind: "new" },
        { symbol: "ORCL", kind: "earnings", date: "2026-12-10", estimate: false },
      ]);
      expect(filings).toHaveBeenCalledWith("KO", ["10-K", "10-Q", "8-K"]);
      expect(monday.notChecked).toBeUndefined();
      // KO filed something new, and EDGAR has nothing on PEP.
      expect(monday.latestResults).toEqual([]);
    });

    it("links the latest results of a company that moved with nothing new filed", async () => {
      await run(FRIDAY);
      vi.mocked(history).mockImplementation(async (symbol) => ({ ...dropped, symbol, days: monthly(Array.from({ length: 70 }, (_, m) => 100 + m)) }));
      const results = { form: "8-K", filed: "2026-10-27", reportDate: null, url: "https://www.sec.gov/ko-q3.htm", items: ["2.02", "9.01"] };
      vi.mocked(filings).mockImplementation(async (symbol) => ({ symbol, name: symbol, filesAsHolder: false, filings: symbol === "KO" ? [results] : [] }));
      const monday = await run(MONDAY);
      expect(monday.changes?.map(({ symbol, kind }) => `${symbol} ${kind}`)).toEqual(["KO zone", "PEP zone"]);
      expect(monday.latestResults).toEqual([{ symbol: "KO", form: "8-K", filed: "2026-10-27", url: "https://www.sec.gov/ko-q3.htm" }]);
    });

    it("replaces the day's file on a second run, still comparing with the day before", async () => {
      await run(FRIDAY);
      await run(MONDAY);
      vi.mocked(history).mockImplementation(async (symbol) => ({ ...dropped, symbol, days: monthly(Array.from({ length: 70 }, (_, m) => 100 + m)) }));
      const again = await run(new Date(2026, 11, 7, 15));
      expect(again.comparedWith).toBe("2026-12-04");
      expect(again.changes.map(({ symbol, kind }) => `${symbol} ${kind}`)).toEqual(["KO zone", "PEP zone"]);
      expect(await readdir(join(folder, "briefs"))).toEqual(["2026-12-04.json", "2026-12-07.json"]);
      expect(JSON.parse(await readFile(join(folder, "briefs", "2026-12-07.json"), "utf8")).rows[0].dca.zone).toBe("1X Add");
    });

    it("reads a failed row as no change, and names a source that failed instead of reporting nothing new", async () => {
      await run(FRIDAY);
      vi.mocked(history).mockRejectedValue(new ApiError(502, "Yahoo didn't answer"));
      vi.mocked(filings).mockRejectedValue(new ApiError(502, "SEC EDGAR didn't answer"));
      vi.mocked(upcomingEarnings).mockRejectedValue(new ApiError(502, "Yahoo didn't answer"));
      const monday = await run(MONDAY);
      expect(monday.changes).toEqual([]);
      expect(monday.notChecked).toEqual(["earnings dates, from Yahoo Finance", "KO's filings, from SEC EDGAR", "PEP's filings, from SEC EDGAR"]);
    });

    describe("with REBUILD_LAST_DAY, where no day is kept", () => {
      // By Friday morning's closes KO was a 4X, and by Monday's a plain 1X.
      const steady = { ...dropped, days: monthly(Array.from({ length: 70 }, (_, m) => 100 + m)) };
      beforeEach(() => {
        vi.stubEnv("REBUILD_LAST_DAY", "true");
        vi.mocked(history).mockImplementation(async (symbol, before) => ({ ...(symbol === "KO" && before ? dropped : steady), symbol }));
      });

      it("works the last weekday's rows out again from the prices before it, and saves only today's", async () => {
        const monday = await run(MONDAY);
        expect(monday).toMatchObject({ date: "2026-12-07", comparedWith: "2026-12-04" });
        expect(monday.changes).toEqual([{ symbol: "KO", kind: "zone", from: "4X Extreme buy", to: "1X Add" }]);
        expect(monday.notChecked).toBeUndefined();
        expect(loadThesis).toHaveBeenCalledWith("KO", "2026-12-04");
        expect(history).toHaveBeenCalledWith("PEP", "2026-12-04");
        expect(filings).toHaveBeenCalledWith("KO", ["10-K", "10-Q", "8-K"]);
        expect(await readdir(join(folder, "briefs"))).toEqual(["2026-12-07.json"]);
      });

      it("uses a day that was saved, if there is one", async () => {
        await run(FRIDAY);
        vi.mocked(history).mockClear();
        expect(await run(MONDAY)).toMatchObject({ comparedWith: "2026-12-04", changes: [] });
        expect(history).not.toHaveBeenCalledWith("KO", "2026-12-04");
      });

      it("names a symbol whose last day couldn't be worked out, rather than reporting no change", async () => {
        vi.mocked(history).mockImplementation(async (symbol, before) => {
          if (symbol === "KO" && before) throw new ApiError(502, "Yahoo didn't answer");
          // DCA works on neither day for a currency, so nothing is missing.
          return { ...steady, symbol, ...(symbol === "PEP" && { type: "CURRENCY" }) };
        });
        const monday = await run(MONDAY);
        expect(monday.changes).toEqual([]);
        expect(monday.notChecked).toEqual(["KO's table on 2026-12-04, from Yahoo Finance"]);
      });
    });

    it("saves nothing, and compares nothing, for a report on symbols asked for", async () => {
      const asked = await watchlistReport(["KO"], MONDAY);
      expect(asked).not.toHaveProperty("changes");
      expect(await readdir(folder)).toEqual([]);
      expect(updateIndex).not.toHaveBeenCalled();
    });
  });
});

describe("search_filings", () => {
  const passage = { symbol: "KO", name: "COCA COLA CO", form: "10-K", filed: "2026-02-20", section: "Part I, Item 1A: Risk Factors", text: "Water scarcity.", url: "https://www.sec.gov/ko.htm" };

  beforeEach(() => {
    vi.mocked(readWatchlist).mockReset().mockResolvedValue({ symbols: ["KO", "SPY"], saved: true });
    vi.mocked(searchFilings).mockReset().mockResolvedValue({ searched: 14, notIndexed: [], passages: [passage] });
  });

  it("searches the symbols and forms asked for, in capitals and once each", async () => {
    const answer = await tool("search_filings").run({ query: "water scarcity", symbols: ["ko", "KO"], forms: ["10-K"] });
    expect(searchFilings).toHaveBeenCalledWith("water scarcity", ["KO"], { forms: ["10-K"] });
    expect(answer).toEqual({ filingsSearched: 14, passages: [passage], source: "SEC EDGAR" });
  });

  it("searches the whole watchlist when given no symbols, and names the ones with no filings", async () => {
    vi.mocked(searchFilings).mockResolvedValue({ searched: 14, notIndexed: ["SPY"], passages: [passage] });
    expect(await tool("search_filings").run({ query: "water scarcity" })).toMatchObject({ notIndexed: ["SPY"] });
    expect(searchFilings).toHaveBeenCalledWith("water scarcity", ["KO", "SPY"], {});
  });

  it("reads one filing by its link, with a query or without, and says when it isn't indexed", async () => {
    const filing = "https://www.sec.gov/ko-8k.htm";
    vi.mocked(searchFilings).mockResolvedValue({ searched: 1, notIndexed: [], passages: [passage] });
    expect(await tool("search_filings").run({ symbols: ["KO"], filing })).toMatchObject({ filingsSearched: 1, passages: [passage] });
    expect(searchFilings).toHaveBeenLastCalledWith(undefined, ["KO"], { filing });
    await tool("search_filings").run({ query: "revenue", symbols: ["KO"], filing });
    expect(searchFilings).toHaveBeenLastCalledWith("revenue", ["KO"], { filing });
    vi.mocked(searchFilings).mockResolvedValue({ searched: 0, notIndexed: [], passages: [] });
    await expect(tool("search_filings").run({ symbols: ["KO"], filing })).rejects.toThrow(`No filing indexed at ${filing}.`);
  });

  it("says so when none of the symbols is indexed, and how they get to be", async () => {
    vi.mocked(searchFilings).mockResolvedValue({ searched: 0, notIndexed: ["ZZQXW"], passages: [] });
    await expect(tool("search_filings").run({ query: "water", symbols: ["ZZQXW"] })).rejects.toThrow("No filings indexed for ZZQXW. Only US companies on the user's watchlist are, when watchlist_report runs without symbols. The user adds a company in FinTerminal's watchlist (W); no tool can.");
    vi.mocked(searchFilings).mockResolvedValue({ searched: 0, notIndexed: ["KO", "SPY"], passages: [] });
    await expect(tool("search_filings").run({ query: "water" })).rejects.toThrow("No filings indexed for the watchlist.");
  });

  it("turns away a query with nothing to look for, a bad symbol, and a form it doesn't keep", async () => {
    for (const query of [undefined, "", "what is it?"]) await expect(tool("search_filings").run({ query })).rejects.toThrow("Give query as the words to look for");
    await expect(tool("search_filings").run({ query: "water", symbols: ["no spaces"] })).rejects.toThrow("Invalid symbol");
    await expect(tool("search_filings").run({ query: "water", symbols: [] })).rejects.toThrow("or none for the whole watchlist");
    await expect(tool("search_filings").run({ query: "what is it?", filing: "https://www.sec.gov/ko.htm" })).rejects.toThrow("Give query as the words to look for");
    await expect(tool("search_filings").run({ query: "water", filing: 7 })).rejects.toThrow("Give filing as its link");
    await expect(tool("search_filings").run({ query: "water", forms: ["4"] })).rejects.toThrow("Give forms as a list from 10-K, 10-Q, 8-K");
    expect(searchFilings).not.toHaveBeenCalled();
  });
});
