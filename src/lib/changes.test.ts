import { describe, expect, it } from "vitest";
import { type Change, type DayRow, earningsChange, filingChanges, latestResults, localDate, rowChanges, weekdayBefore } from "./changes";
import type { Filing } from "./types";

/** A report row as the comparison reads it. */
const row = (symbol: string, { trend = "Uptrend", gap = "+5%", signal = null as { label: string; week: string } | null, zone = "1X Add" } = {}): DayRow => ({
  symbol,
  thesis: { summary: { Trend: trend, "vs 40w line": gap }, latestSignal: signal },
  dca: { zone },
});
const failed = { error: "The data source failed. Try again shortly." };

describe("weekdayBefore", () => {
  it("is the day before, or Friday from a Monday or a weekend", () => {
    expect(weekdayBefore("2026-12-15")).toBe("2026-12-14");
    for (const date of ["2026-12-12", "2026-12-13", "2026-12-14"]) expect(weekdayBefore(date), date).toBe("2026-12-11");
    expect(weekdayBefore("2027-01-01")).toBe("2026-12-31");
  });
});

describe("rowChanges", () => {
  it("reports nothing for an unchanged day", () => {
    const day = [row("AAPL", { signal: { label: "BUY", week: "2026-11-02" } }), row("KO")];
    expect(rowChanges(day, structuredClone(day))).toEqual([]);
  });

  it("reports a zone move, a trend change, a crossing of the 40-week line and a new signal", () => {
    const before = [row("AAPL", { zone: "1X Add", trend: "Uptrend", gap: "+2%", signal: { label: "BUY", week: "2026-10-05" } })];
    const after = [row("AAPL", { zone: "2X Buy", trend: "Mixed", gap: "-1%", signal: { label: "VOL", week: "2026-12-07" } })];
    expect(rowChanges(before, after)).toEqual([
      { symbol: "AAPL", kind: "zone", from: "1X Add", to: "2X Buy" },
      { symbol: "AAPL", kind: "trend", from: "Uptrend", to: "Mixed" },
      { symbol: "AAPL", kind: "line", to: "below" },
      { symbol: "AAPL", kind: "signal", signal: "VOL", week: "2026-12-07" },
    ]);
  });

  it("reads the line's side from the gap's sign: -0% is just below, +0% on or above, n/a neither", () => {
    expect(rowChanges([row("A", { gap: "+0%" })], [row("A", { gap: "-0%" })])).toEqual([{ symbol: "A", kind: "line", to: "below" }]);
    expect(rowChanges([row("A", { gap: "-3%" })], [row("A", { gap: "+0%" })])).toEqual([{ symbol: "A", kind: "line", to: "above" }]);
    expect(rowChanges([row("A", { gap: "n/a" })], [row("A", { gap: "+4%" })])).toEqual([]);
  });

  it("reports a first signal, or another the same week, but not an older one coming back", () => {
    expect(rowChanges([row("A")], [row("A", { signal: { label: "BUY", week: "2026-12-07" } })])).toEqual([
      { symbol: "A", kind: "signal", signal: "BUY", week: "2026-12-07" },
    ]);
    const thisWeek = row("A", { signal: { label: "BUY", week: "2026-12-07" } });
    expect(rowChanges([thisWeek], [row("A", { signal: { label: "VOL", week: "2026-12-07" } })])).toEqual([
      { symbol: "A", kind: "signal", signal: "VOL", week: "2026-12-07" },
    ]);
    // This week's BUY went as the week traded on, which brings back November's.
    expect(rowChanges([thisWeek], [row("A", { signal: { label: "BUY", week: "2026-11-02" } })])).toEqual([]);
  });

  it("calls a symbol new to the list new, not a change, and says nothing of one taken off", () => {
    expect(rowChanges([row("AAPL"), row("OLD")], [row("AAPL"), row("NEW", { zone: "4X Extreme buy" })])).toEqual([{ symbol: "NEW", kind: "new" }]);
  });

  it("never reads a failure as a change, on either day", () => {
    const today = [{ ...row("A", { zone: "3X Strong buy", trend: "Mixed" }), dca: failed }];
    expect(rowChanges([row("A", { zone: "1X Add", trend: "Mixed" })], today)).toEqual([]);
    expect(rowChanges([{ ...row("A"), thesis: failed }], [row("A", { trend: "Mixed", gap: "-2%" })])).toEqual([]);
    expect(rowChanges([{ symbol: "A", thesis: failed, dca: failed }], [row("A", { zone: "2X Buy" })])).toEqual([]);
  });
});

describe("filingChanges", () => {
  const filing = (form: string, filed: string): Filing => ({ form, filed, reportDate: null, url: `https://www.sec.gov/${form}-${filed}.htm` });

  it("lists filings on or after the last day, with their links", () => {
    const filings = [filing("8-K", "2026-12-10"), filing("10-Q", "2026-12-07"), filing("10-K/A", "2026-12-05"), filing("8-K", "2026-12-04")];
    expect(filingChanges("KO", filings, "2026-12-05")).toEqual([
      { symbol: "KO", kind: "filing", form: "8-K", filed: "2026-12-10", url: "https://www.sec.gov/8-K-2026-12-10.htm" },
      { symbol: "KO", kind: "filing", form: "10-Q", filed: "2026-12-07", url: "https://www.sec.gov/10-Q-2026-12-07.htm" },
      { symbol: "KO", kind: "filing", form: "10-K/A", filed: "2026-12-05", url: "https://www.sec.gov/10-K/A-2026-12-05.htm" },
    ]);
    expect(filingChanges("KO", filings, "2026-12-11")).toEqual([]);
  });
});

describe("latestResults", () => {
  const filing = (form: string, filed: string, items?: string[]): Filing => ({ form, filed, reportDate: null, url: `https://www.sec.gov/${filed}.htm`, items });
  const filings = new Map([
    ["KO", [filing("10-Q", "2026-10-28"), filing("8-K", "2026-10-27", ["2.02", "9.01"]), filing("8-K", "2026-07-28", ["2.02", "9.01"])]],
    ["PEP", [filing("8-K/A", "2026-11-02", ["2.02"]), filing("8-K", "2026-11-01", ["5.02"])]],
  ]);
  const zone = (symbol: string): Change => ({ symbol, kind: "zone", from: "1X Add", to: "2X Buy" });
  const links = (changes: Change[]) => latestResults(changes, filings).map(({ symbol, filed }) => `${symbol} ${filed}`);

  it("gives the 8-K with the latest results of a company that moved, once", () => {
    expect(latestResults([zone("KO"), { symbol: "KO", kind: "line", to: "above" }], filings)).toEqual([{ symbol: "KO", form: "8-K", filed: "2026-10-27", url: "https://www.sec.gov/2026-10-27.htm" }]);
  });

  it("leaves out a company with something new filed, one that's only new or reporting, and one with no results", () => {
    expect(links([zone("KO"), { symbol: "KO", kind: "filing", form: "8-K", filed: "2026-12-07", url: "https://www.sec.gov/x.htm" }])).toEqual([]);
    expect(links([{ symbol: "KO", kind: "new" }, { symbol: "KO", kind: "earnings", date: "2026-12-10", estimate: false }])).toEqual([]);
    // PEP's only results are an amendment, and SPY files nothing.
    expect(links([zone("PEP"), zone("SPY")])).toEqual([]);
  });
});

describe("earningsChange", () => {
  const at = (year: number, month: number, day: number, hour = 21) => new Date(year, month - 1, day, hour).getTime() / 1000;

  it("lists a report date from today to 7 days ahead, as the PC's calendar dates it", () => {
    expect(earningsChange("ORCL", at(2026, 12, 14), false, "2026-12-11")).toEqual([{ symbol: "ORCL", kind: "earnings", date: "2026-12-14", estimate: false }]);
    expect(earningsChange("ORCL", at(2026, 12, 11, 8), true, "2026-12-11")).toEqual([{ symbol: "ORCL", kind: "earnings", date: "2026-12-11", estimate: true }]);
    expect(earningsChange("ORCL", at(2026, 12, 18), false, "2026-12-11")).toHaveLength(1);
  });

  it("leaves out one further off, or already past", () => {
    expect(earningsChange("AAPL", at(2026, 12, 19), true, "2026-12-11")).toEqual([]);
    expect(earningsChange("AAPL", at(2026, 12, 10), false, "2026-12-11")).toEqual([]);
  });

  it("counts across a month's and a year's end", () => {
    expect(earningsChange("NVDA", at(2027, 1, 4), false, "2026-12-29")).toHaveLength(1);
  });
});

describe("localDate", () => {
  it("is the PC's calendar date, not UTC's", () => {
    expect(localDate(new Date(2026, 11, 11, 0, 30))).toBe("2026-12-11");
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
