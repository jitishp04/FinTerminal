import { describe, expect, it } from "vitest";
import type { Change } from "./changes";
import { exposure } from "./exposure";
import { type Portfolio, valuePortfolio } from "./portfolio";
import type { StockSignal } from "./ruleSignals";
import { driftOf } from "./targets";
import type { Makeup, NextReport } from "./types";
import { type Grades, notChecked, readTrend, shortList, worthALook } from "./worthALook";

const NOW = new Date(2026, 11, 23, 17);

/** Worth 100 kr each, so what's held of each is its share in percent. GONE has no price. */
const NAMES: Record<string, string> = { KO: "The Coca-Cola Company", PEP: "PepsiCo, Inc.", "VOLV-B.ST": "AB Volvo (publ)" };
const quotes = new Map(Object.entries(NAMES).map(([symbol, name]) => [symbol, { symbol, name, type: "EQUITY", currency: "SEK", price: 1, previousClose: 1, time: NOW.getTime() / 1000 }]));
const value = (holdings: Portfolio["holdings"], cash: Portfolio["cash"] = []) => valuePortfolio({ base: "SEK", holdings, cash }, quotes, new Map(), NOW);
const HELD = value([{ symbol: "KO", shares: 60, target: 0.5 }, { symbol: "PEP", shares: 25, target: 0.4 }, { symbol: "VOLV-B.ST", shares: 15, target: 0.14 }, { symbol: "GONE", shares: 5, target: 0.1 }]);

const NO_DRIFT = { holdings: [], sectors: [], currencies: [] };
const look = (given: Partial<Parameters<typeof worthALook>[0]>) => worthALook({ valued: HELD, drift: NO_DRIFT, trends: [], grades: [], reports: [], signals: [], ...given }, NOW);
const facts = (given: Parameters<typeof look>[0]) => look(given).map(({ name, fact, tab }) => `${name} | ${fact} | ${tab}`);

describe("worthALook", () => {
  it("has the sectors, currencies and holdings that are off, the furthest first, as Targets marks them", () => {
    const makeup = (symbol: string, sector: string): [string, Makeup] => [symbol, { symbol, fund: false, parts: { [sector]: 1 } }];
    const makeups = new Map([makeup("KO", "Consumer staples"), makeup("PEP", "Consumer staples"), makeup("VOLV-B.ST", "Industrials")]);
    const drift = driftOf(HELD, exposure(HELD, makeups), { margin: 0.02, sectors: { "Consumer staples": 0.7, Industrials: 0.2 }, currencies: { SEK: 0.5 } });
    // Volvo is one point over, within the margin, and GONE can't be told.
    expect(facts({ drift })).toEqual([
      "SEK | 100.00%, over your limit of 50% | Targets",
      "Consumer staples | 85.00%, over your limit of 70% | Targets",
      "PepsiCo | 25.00%, below your target of 40% | Targets",
      "Coca-Cola | 60.00%, above your target of 50% | Targets",
    ]);
    expect(look({ drift })[0].command).toEqual({ fn: "PORT", args: ["TARGETS"] });
    expect(look({ drift }).map(({ mark }) => mark)).toEqual(["+50.0", "+15.0", "-15.0", "+10.0"]);
  });

  it("has a symbol's trend and its 40-week line in one line, the largest holding first, without the table's advice", () => {
    const trends: Change[] = [
      { symbol: "VOLV-B.ST", kind: "trend", from: "Mixed", to: "Downtrend: re-check" },
      { symbol: "PEP", kind: "line", to: "above" },
      { symbol: "KO", kind: "trend", from: "Uptrend", to: "Mixed" },
      { symbol: "KO", kind: "line", to: "below" },
    ];
    expect(facts({ trends })).toEqual([
      "Coca-Cola | From Uptrend to Mixed in a week, and now below its 40-week line | Trend",
      "PepsiCo | Now above its 40-week line, unlike a week ago | Trend",
      "Volvo | From Mixed to Downtrend in a week | Trend",
    ]);
    expect(look({ trends })[0].command).toEqual({ symbol: "KO", fn: "THS", args: [] });
    expect(look({ trends }).map(({ mark }) => mark)).toEqual(["\u2192", "\u2197", "\u2198"]);
  });

  it("has a buy zone that isn't the month before's", () => {
    const grades: Grades["grades"] = [
      { symbol: "KO", zone: "2X", graded: true, before: "1X" },
      { symbol: "PEP", zone: "1X", graded: true, before: "1X" },
      { symbol: "VOLV-B.ST", zone: "1X", graded: false },
    ];
    expect(facts({ grades })).toEqual(["Coca-Cola | From 1X Add to 2X Buy in a month | Buy zone"]);
    expect(look({ grades })[0].zone).toBe("2X");
  });

  it("has the reports of the next 14 days, the soonest first", () => {
    const report = (symbol: string, month: number, day: number, estimate = false): NextReport => ({ symbol, time: new Date(2026, month - 1, day, 14).getTime() / 1000, estimate });
    expect(facts({ reports: [report("KO", 13, 6, true), report("PEP", 12, 23), report("VOLV-B.ST", 12, 24), report("GONE", 13, 7), report("GONE", 12, 22)] })).toEqual([
      "PepsiCo | Reports on Wed 23 Dec, today | Overview",
      "Volvo | Reports on Thu 24 Dec, tomorrow | Overview",
      "Coca-Cola | Reports around Wed 6 Jan, in 14 days | Overview",
    ]);
  });

  it("has the stocks your rule says to buy, and those you've logged to sell, and no others", () => {
    const signal = (symbol: string, stands: StockSignal["stands"], more: Partial<StockSignal> = {}): StockSignal => ({ symbol, date: "2026-12-22", close: 1, stands, ...more });
    const mine = { bought: "2026-12-01", price: 1, gain: 0.0464 };
    const signals = [
      signal("KO", "sells", { name: "The Coca-Cola Company", swings: 0.1, mine: { ...mine, sells: "2026-12-22" } }),
      signal("PEP", "owns", { mine: { ...mine, sellsAt: 2 } }),
      signal("JNJ", "sells", { trade: { bought: "2026-12-01", gain: 0.1 } }),
      signal("NKE", "buys", { name: "NIKE, Inc.", swings: -2.14 }),
      signal("DIS", "waits", { swings: -1.9 }),
    ];
    expect(facts({ signals })).toEqual([expect.stringMatching(/^NIKE \| Your rule says buy, at the close .* \| Signals$/), expect.stringMatching(/^Coca-Cola \| Your rule says sell, at the close .* \| Signals$/)]);
    expect(look({ signals }).map(({ mark }) => mark)).toEqual(["-2.1\u00d7", "+4.6%"]);
    expect(look({ signals })[0].command).toEqual({ fn: "W", args: ["SIGNALS"] });
  });

  it("goes from new signals and your own limits to what happened, to what's coming", () => {
    const all = look({
      signals: [{ symbol: "NKE", date: "2026-12-22", close: 1, stands: "buys", swings: -2.1 }],
      drift: driftOf(HELD, exposure(HELD, new Map())),
      trends: [{ symbol: "KO", kind: "line", to: "below" }],
      grades: [{ symbol: "KO", zone: "2X", graded: true, before: "1X" }],
      reports: [{ symbol: "KO", time: NOW.getTime() / 1000, estimate: false }],
    });
    expect(all.map(({ tab }) => tab)).toEqual(["Signals", "Targets", "Targets", "Trend", "Buy zone", "Overview"]);
  });
});

describe("shortList", () => {
  const looks = (...tabs: string[]) => tabs.map((tab, i) => ({ name: `${i}`, fact: "", mark: "", tab, command: { fn: "PORT", args: [] } }));
  const kept = (most: number, ...tabs: string[]) => shortList(looks(...tabs), most).map(({ name, tab }) => `${tab}${name}`);

  it("takes turns between the kinds, and keeps their order", () => {
    expect(kept(5, "T", "T", "T", "T", "Z", "Z", "R")).toEqual(["T0", "T1", "Z4", "Z5", "R6"]);
    expect(kept(3, "T", "T", "T", "Z")).toEqual(["T0", "T1", "Z3"]);
  });

  it("has them all when they fit", () => {
    expect(kept(6, "T", "T", "Z")).toEqual(["T0", "T1", "Z2"]);
  });
});

describe("notChecked", () => {
  const none = { valued: HELD, sectors: [], trends: { short: [], failed: [] }, grades: { grades: [], failed: [] } };

  it("says nothing when everything was", () => {
    expect(notChecked({ ...none, valued: value([{ symbol: "KO", shares: 1, target: 1 }]) })).toEqual([]);
  });

  it("names each symbol once for a reason, with all it's missing", () => {
    expect(
      notChecked({
        ...none,
        sectors: ["KO"],
        trends: { failed: ["KO"], short: ["GONE"] },
        grades: { failed: ["KO", "PEP"], grades: [{ symbol: "VOLV-B.ST", zone: "1X", graded: false }] },
        // NKE isn't held.
        signals: { failed: ["PEP", "NKE"], short: ["GONE"], unknown: ["NKX"] },
      }),
    ).toEqual([
      "Not checked, as there's no price: the target of GONE.",
      "Not checked, as Yahoo didn't answer: the sector, trend and buy zone of Coca-Cola.",
      "Not checked, as Yahoo didn't answer: the buy zone and signal of PepsiCo.",
      "Not checked, as Yahoo didn't answer: the signal of NKE.",
      "Not checked, as Yahoo has too few prices: the trend and signal of GONE.",
      "Not checked, as Yahoo has too few prices: the buy zone of Volvo.",
      "Not checked, as Yahoo has too few prices: the signal of NKX.",
    ]);
  });
});

describe("readTrend", () => {
  const now = new Date(Date.UTC(2026, 11, 23, 16));
  /** A close at 15:00 UTC every weekday for `weeks` weeks to 23 December 2026, by how many days ago it was. */
  const chart = (closeOf: (daysAgo: number) => number, weeks = 60) => ({
    timeZone: "UTC",
    bars: Array.from({ length: 7 * weeks }, (_, i) => 7 * weeks - 1 - i).flatMap((daysAgo) => {
      const time = Date.UTC(2026, 11, 23 - daysAgo, 15) / 1000;
      const close = closeOf(daysAgo);
      return [0, 6].includes(new Date(time * 1000).getUTCDay()) ? [] : [{ time, open: close, high: close, low: close, close, volume: 1 }];
    }),
  });
  /** Up a little every day, to 100. */
  const climb = (daysAgo: number) => 100 - daysAgo / 10;

  it("tells a fall below a rising line", () => {
    expect(readTrend("KO", chart((daysAgo) => (daysAgo < 5 ? 60 : climb(daysAgo))), now)).toEqual({
      trend: "Mixed",
      changes: [
        { symbol: "KO", kind: "trend", from: "Uptrend", to: "Mixed" },
        { symbol: "KO", kind: "line", to: "below" },
      ],
    });
  });

  it("compares with the same weekday a week ago, that day's close included", () => {
    const fell = (since: number) => readTrend("KO", chart((daysAgo) => (daysAgo <= since ? 60 : climb(daysAgo))), now).changes;
    expect(fell(6)).toHaveLength(2);
    // It had already fallen by then.
    expect(fell(7)).toEqual([]);
  });

  it("has nothing for a trend that goes on, and can't tell from too few prices", () => {
    expect(readTrend("KO", chart(climb), now)).toEqual({ trend: "Uptrend", changes: [] });
    // 44 weeks for the line and its slope, and one to compare with. From a Wednesday, 44 times 7 days reach into 45.
    expect(readTrend("KO", chart(climb, 44), now)).toEqual({ trend: "Uptrend", changes: [] });
    expect(readTrend("KO", chart(climb, 43), now)).toEqual({ trend: "Uptrend" });
    expect(readTrend("KO", chart(climb, 42), now)).toEqual({});
    expect(readTrend("KO", chart(climb, 0), now)).toEqual({});
  });

  it("names a downtrend without its advice", () => {
    expect(readTrend("KO", chart((daysAgo) => 100 + daysAgo / 10), now)).toEqual({ trend: "Downtrend", changes: [] });
  });
});
