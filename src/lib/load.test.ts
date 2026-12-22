import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { loadGrades, loadMakeups, loadPriceWeeks } from "./load";
import * as yahoo from "./providers/yahoo";

vi.mock("./providers/yahoo");

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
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

  it("counts a fund's prices from after a day in the wrong currency, and says from when", async () => {
    const odd = { ...history("ODD.ST", "SEK", 54, 520), days: [{ date: "2026-12-04", close: 510, adjClose: 510 }, { date: "2026-12-10", close: 54, adjClose: 54 }, { date: "2026-12-11", close: 520, adjClose: 520 }] };
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => [...HISTORIES, odd].find((each) => each.symbol === symbol)!);
    const { closes, jumped } = await load(["ODD.ST", "KO"]);
    expect(closes["ODD.ST"].slice(-3)).toEqual([null, 520, 520]);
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

describe("loadGrades", () => {
  it("gives each symbol's zone this month, and leaves out what DCA doesn't grade", async () => {
    // Five years that end in a crash: the deepest drop so far.
    const days = Array.from({ length: 1826 }, (_, i) => ({ date: new Date(Date.UTC(2021, 11, 20 + i)).toISOString().slice(0, 10), close: i > 1800 ? 50 : 100 + (i % 40), adjClose: 100 }));
    vi.mocked(yahoo.history).mockImplementation(async (symbol) => {
      if (symbol === "SE0001234567") throw new ApiError(404, "Unknown symbol");
      if (symbol === "KO") throw new Error("down");
      return { symbol, type: symbol === "GC=F" ? "FUTURE" : "EQUITY", days: symbol === "NEW" ? days.slice(-30) : days, dividends: [] };
    });
    expect(await loadGrades(["PEP", "NEW", "GC=F", "SE0001234567", "KO"])).toEqual({ grades: [{ symbol: "PEP", zone: "4X", graded: true }, { symbol: "NEW", zone: "1X", graded: false }], failed: ["KO"] });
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
