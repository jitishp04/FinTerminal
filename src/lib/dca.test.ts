import { describe, expect, it } from "vitest";
import { backtest, buyLevels, gradeMonths, type MonthVerdict, rankAmong, verdictReason, windowStats, type ZoneId, zoneFor, zoneStats, xirr } from "./dca";
import type { DailyClose, Dividend } from "./types";

/** Months of 21 trading days each, every day at that month's close. Dates run from 2000-01. */
function monthly(closes: number[]): DailyClose[] {
  return closes.flatMap((close, m) => {
    const month = `${2000 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
    return Array.from({ length: 21 }, (_, d) => ({ date: `${month}-${String(d + 1).padStart(2, "0")}`, close, adjClose: close }));
  });
}

/** Days from closes, one a day from 2024-01-01, with no dividends. */
const daily = (closes: number[]): DailyClose[] =>
  closes.map((close, i) => ({ date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), close, adjClose: close }));

/** A graded verdict for the day at `index`, as the backtest reads one. */
const verdict = (index: number, zone: ZoneId, days: DailyClose[]): MonthVerdict => ({
  month: days[index].date.slice(0, 7),
  date: days[index].date,
  index,
  close: days[index].close,
  drawdown: 0,
  zone,
  graded: true,
  falling: false,
});

describe("verdictReason", () => {
  /** A month-end with the given zone and readings, as gradeMonths makes one. */
  const month = (zone: ZoneId, readings: Partial<MonthVerdict>): MonthVerdict => ({ month: "2026-11", date: "2026-11-27", index: 0, close: 100, drawdown: 0, zone, graded: true, falling: false, ...readings });

  it("explains a buy zone by how deep the drawdown is", () => {
    expect(verdictReason(month("2X", { drawdown: 0.44, drawdownRank: 0.84, premium: -0.2, premiumRank: 0.1 }), "1999")).toBe(
      "44% below its 52-week high: deeper than 84% of its month-ends since 1999.",
    );
  });

  it("explains a trim by how far above its average it is, and that the backtest buys nothing", () => {
    expect(verdictReason(month("LIGHT_TRIM", { drawdown: 0.01, drawdownRank: 0.1, premium: 0.25, premiumRank: 0.9 }), "2000")).toBe(
      "25% above its 10-month average: higher than 90% of its month-ends since 2000. The backtest buys nothing in a trim month.",
    );
  });

  it("explains a 1X month as nothing unusual, with whole percents", () => {
    expect(verdictReason(month("1X", { drawdown: 0.123, drawdownRank: 0.3, premium: -0.0234, premiumRank: 0.4 }), "2000")).toBe(
      "12% below its 52-week high and -2% against its 10-month average: neither unusual for it.",
    );
  });

  it("says how much history an ungraded month needs", () => {
    const reason = verdictReason(month("1X", { graded: false, drawdown: 0.1 }), undefined);
    expect(reason).toContain("46 months of closes");
    expect(reason).not.toContain("undefined");
  });
});

describe("buyLevels", () => {
  /** Up and down by a few percent a month, and by more now and then, for `months` months. */
  const wander = (months: number) => monthly(Array.from({ length: months }, (_, m) => 100 + m / 2 + 9 * Math.sin(m) + 14 * Math.sin(m / 5)));
  /** The zone the last month would have, had it closed at `close`. */
  const zoneAt = (days: DailyClose[], close: number) => gradeMonths([...days.slice(0, -1), { ...days[days.length - 1], close }]).at(-1)!.zone;

  it.each([47, 50, 60, 77, 110, 240])("are where the rule turns, with %i months of history", (months) => {
    const days = wander(months);
    const levels = buyLevels(gradeMonths(days));
    expect(levels.map(({ zone }) => zone)).toEqual(["2X", "3X", "4X"]);
    for (const [i, { zone, under }] of levels.entries()) {
      expect(zoneAt(days, under * (1 - 1e-9))).toBe(zone);
      // A hair over it, the month is in the zone before.
      expect(["1X", "LIGHT_TRIM", "STRONG_TRIM", "2X", "3X"].indexOf(zoneAt(days, under * (1 + 1e-9)))).toBe(i === 0 ? 0 : i + 2);
    }
  });

  it("has none before a month can be graded", () => {
    expect(buyLevels(gradeMonths(wander(45)))).toEqual([]);
    expect(buyLevels([])).toEqual([]);
  });
});

describe("rankAmong", () => {
  it("is the share of past values below this one", () => {
    expect(rankAmong(5, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(0.4);
  });

  it("doesn't count an equal value as below", () => {
    expect(rankAmong(0, [0, 0, 0])).toBe(0);
  });

  it("is 0 with nothing to compare against", () => {
    expect(rankAmong(3, [])).toBe(0);
  });
});

describe("zoneFor", () => {
  it.each([
    [0.95, 0, "4X"],
    [0.949, 0, "3X"],
    [0.85, 0, "3X"],
    [0.849, 0, "2X"],
    [0.7, 0, "2X"],
    [0.699, 0.95, "STRONG_TRIM"],
    [0.5, 0.949, "LIGHT_TRIM"],
    [0.5, 0.85, "LIGHT_TRIM"],
    [0.5, 0.849, "1X"],
  ] as const)("a drawdown rank of %d and a premium rank of %d is %s", (drawdownRank, premiumRank, zone) => {
    expect(zoneFor(drawdownRank, premiumRank)).toBe(zone);
  });

  it("puts a buy zone before a trim, as a deep drawdown can't be stretched", () => {
    expect(zoneFor(0.9, 0.99)).toBe("3X");
  });
});

describe("gradeMonths", () => {
  it("gives one verdict a month, at its last trading day", () => {
    const verdicts = gradeMonths(monthly([100, 110, 120]));
    expect(verdicts.map(({ month, date, index, close }) => ({ month, date, index, close }))).toEqual([
      { month: "2000-01", date: "2000-01-21", index: 20, close: 100 },
      { month: "2000-02", date: "2000-02-21", index: 41, close: 110 },
      { month: "2000-03", date: "2000-03-21", index: 62, close: 120 },
    ]);
  });

  it("measures the drawdown from the highest close of the last 252 trading days", () => {
    expect(gradeMonths(monthly([100, 120, 90]))[2].drawdown).toBeCloseTo(0.25, 9);
  });

  it("lets a high older than 252 trading days drop out", () => {
    const verdicts = gradeMonths(monthly([200, ...Array(12).fill(100)]));
    // Month 11 ends on day 251, so month 0's high is still in its window; month 12's window starts after it.
    expect(verdicts[11].drawdown).toBeCloseTo(0.5, 9);
    expect(verdicts[12].drawdown).toBe(0);
  });

  it("measures the premium over the 10-month average from the 10th month", () => {
    const verdicts = gradeMonths(monthly([...Array(9).fill(100), 110]));
    expect(verdicts[8].premium).toBeUndefined();
    expect(verdicts[9].premium).toBeCloseTo(110 / 101 - 1, 9);
  });

  it("grades a month once 36 earlier months have both measures", () => {
    const verdicts = gradeMonths(monthly(Array(50).fill(100)));
    expect(verdicts[44].graded).toBe(false);
    expect(verdicts[45].graded).toBe(true);
  });

  it("calls a month 1X until it can be graded, whatever the price did", () => {
    const verdicts = gradeMonths(monthly([...Array(20).fill(100), 40]));
    expect(verdicts[20]).toMatchObject({ zone: "1X", graded: false });
  });

  it("makes a drop deeper than any before it 4X", () => {
    const rising = Array.from({ length: 60 }, (_, m) => 100 + m);
    const verdicts = gradeMonths(monthly([...rising, 110]));
    expect(verdicts[60]).toMatchObject({ zone: "4X", graded: true, drawdownRank: 1 });
  });

  it("makes a stretch further above the 10-month average than any before it a strong trim", () => {
    const verdicts = gradeMonths(monthly([...Array(60).fill(100), 150]));
    expect(verdicts[60]).toMatchObject({ zone: "STRONG_TRIM", premiumRank: 1 });
  });

  it("never changes an earlier verdict for what happened later", () => {
    const base = Array.from({ length: 80 }, (_, m) => 100 + 20 * Math.sin(m / 4) + m / 2);
    const changed = [...base.slice(0, 70), 10, 500, 30, 400, 20, 300, 50, 250, 80, 200];
    const before = gradeMonths(monthly(base)).slice(0, 70);
    const after = gradeMonths(monthly(changed)).slice(0, 70);
    expect(after).toEqual(before);
  });

  it("flags still falling below a falling 10-month average", () => {
    const falling = gradeMonths(monthly(Array.from({ length: 20 }, (_, m) => 200 - 5 * m)));
    const rising = gradeMonths(monthly(Array.from({ length: 20 }, (_, m) => 100 + 5 * m)));
    expect(falling[9].falling).toBe(false);
    expect(falling[10].falling).toBe(true);
    expect(rising[15].falling).toBe(false);
  });
});

describe("backtest", () => {
  // Buys come the day after each verdict: at 20 and 40.
  const days = daily([10, 20, 40, 40]);

  it("buys the zone's multiple of the baseline on the next trading day, against the same money spread evenly", () => {
    const result = backtest(days, [], [verdict(0, "4X", days), verdict(1, "1X", days)], 100, true)!;
    // Zones: 400 at 20 and 100 at 40, 22.5 shares. Plain: 250 at each, 18.75 shares.
    expect(result.zoned).toMatchObject({ invested: 500, buys: 2, shares: 22.5, value: 900 });
    expect(result.zoned.averageCost).toBeCloseTo(500 / 22.5, 9);
    expect(result.plain).toMatchObject({ invested: 500, buys: 2, shares: 18.75, value: 750 });
    expect(result).toMatchObject({ from: days[1].date, end: days[3].date });
  });

  it("buys nothing in a trim month, and spreads the same money for plain DCA", () => {
    const result = backtest(days, [], [verdict(0, "STRONG_TRIM", days), verdict(1, "2X", days)], 100, true)!;
    expect(result.zoned).toMatchObject({ invested: 200, buys: 1, shares: 5 });
    expect(result.plain).toMatchObject({ invested: 200, buys: 2, shares: 100 / 20 + 100 / 40 });
  });

  it("works out a yearly return for each", () => {
    // A month apart, so the returns have a year to be spread over.
    const months = monthly([10, 20, 40, 40]);
    const result = backtest(months, [], [verdict(20, "4X", months), verdict(41, "1X", months)], 100, true)!;
    expect(result.plain.xirr).toBeGreaterThan(0);
    expect(result.zoned.xirr).toBeGreaterThan(result.plain.xirr!);
  });

  it("keeps dividends as cash, without reinvesting, for shares held before the ex-date", () => {
    const dividends: Dividend[] = [{ date: days[2].date, amount: 1 }];
    const result = backtest(days, dividends, [verdict(0, "4X", days), verdict(1, "1X", days)], 100, false)!;
    // The 20 shares bought on day 1 get it; the 2.5 bought on day 2, its ex-date, don't.
    expect(result.zoned.value).toBeCloseTo(22.5 * 40 + 20, 9);
  });

  it("buys at the adjusted close when reinvesting dividends", () => {
    const adjusted = days.map((day, i) => ({ ...day, adjClose: day.close * (i < 3 ? 0.5 : 1) }));
    const result = backtest(adjusted, [], [verdict(1, "1X", adjusted)], 100, true)!;
    expect(result.zoned.shares).toBe(100 / 20);
  });

  it("starts from the first graded month", () => {
    const result = backtest(days, [], [{ ...verdict(0, "1X", days), graded: false }, verdict(1, "1X", days)], 100, true)!;
    expect(result.zoned).toMatchObject({ buys: 1, invested: 100 });
  });

  it("leaves out a verdict with no trading day after it", () => {
    const result = backtest(days, [], [verdict(2, "1X", days), verdict(3, "4X", days)], 100, true)!;
    expect(result.zoned).toMatchObject({ buys: 1, invested: 100 });
  });

  it("is undefined when the zones buy nothing", () => {
    expect(backtest(days, [], [verdict(0, "LIGHT_TRIM", days)], 100, true)).toBeUndefined();
    expect(backtest(days, [], [], 100, true)).toBeUndefined();
  });
});

describe("windowStats", () => {
  /** Monthly days, and a graded verdict at each month's end, 1X unless `zones` says otherwise. */
  function setup(closes: number[], zones: Record<number, ZoneId> = {}) {
    const days = monthly(closes);
    const verdicts = closes.map((_, m) => verdict(m * 21 + 20, zones[m] ?? "1X", days));
    return { days, verdicts };
  }

  it("compares every window of that many years that has a month after it to value on", () => {
    const { days, verdicts } = setup(Array(24).fill(100));
    expect(windowStats(days, [], verdicts, true, [1])).toEqual([{ years: 1, windows: 12, ahead: 0 }]);
  });

  it("counts a window as ahead only when following the zones ended with more", () => {
    // A two-month dip: the 4X verdict in month 5 buys in month 6, still at 50.
    const closes = Array.from({ length: 24 }, (_, m) => (m === 5 || m === 6 ? 50 : 100));
    const { days, verdicts } = setup(closes, { 5: "4X" });
    expect(windowStats(days, [], verdicts, true, [1])).toEqual([{ years: 1, windows: 12, ahead: 6 }]);
  });

  it("has no windows longer than the graded history", () => {
    const { days, verdicts } = setup(Array(24).fill(100));
    expect(windowStats(days, [], verdicts, true, [3])).toEqual([{ years: 3, windows: 0, ahead: 0 }]);
  });

  it("leaves out months that weren't graded", () => {
    const { days, verdicts } = setup(Array(24).fill(100));
    const partly = verdicts.map((v, m) => (m < 6 ? { ...v, graded: false } : v));
    expect(windowStats(days, [], partly, true, [1])[0].windows).toBe(6);
  });
});

describe("zoneStats", () => {
  const days = daily(Array(10).fill(100));
  const zones: ZoneId[] = ["1X", "2X", "3X", "1X", "4X", "4X", "4X", "1X", "LIGHT_TRIM", "STRONG_TRIM"];

  it("counts graded months in each zone, and the average run of 2X to 4X months", () => {
    const verdicts = [{ ...verdict(0, "4X", days), graded: false }, ...zones.map((zone, i) => verdict(i, zone, days))];
    expect(zoneStats(verdicts)).toEqual({
      graded: 10,
      counts: { "4X": 3, "3X": 1, "2X": 1, "1X": 3, LIGHT_TRIM: 1, STRONG_TRIM: 1 },
      averageBuyRun: 2.5,
    });
  });

  it("has no average run without buy zones", () => {
    expect(zoneStats([verdict(0, "1X", days)]).averageBuyRun).toBeUndefined();
  });
});

describe("xirr", () => {
  it("finds the yearly rate that makes the buys grow into the end value", () => {
    // 100 a year apart, worth 231 a year after the second: 100 × 1.1² + 100 × 1.1 = 231, so 10% a year.
    const flows = [
      { date: "2023-01-02", amount: -100 },
      { date: "2024-01-02", amount: -100 },
      { date: "2025-01-01", amount: 231 },
    ];
    expect(xirr(flows)).toBeCloseTo(10, 9);
  });

  it("goes negative for a loss", () => {
    // 81 two years after 100: 0.9² = 0.81.
    expect(xirr([{ date: "2023-01-02", amount: -100 }, { date: "2025-01-01", amount: 81 }])).toBeCloseTo(-10, 9);
  });

  it("finds the rate over decades of steep growth, where Newton's method creeps", () => {
    // 100 a year for 40 years, each growing at 25% a year to the end, as a long-held winner does.
    const start = Date.UTC(1985, 0, 1);
    const end = start + 40 * 365 * 864e5;
    const buys = Array.from({ length: 40 }, (_, i) => start + i * 365 * 864e5);
    const value = buys.reduce((sum, time) => sum + 100 * 1.25 ** ((end - time) / 864e5 / 365), 0);
    const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
    const flows = [...buys.map((time) => ({ date: iso(time), amount: -100 })), { date: iso(end), amount: value }];
    expect(xirr(flows)).toBeCloseTo(25, 6);
  });

  it("is undefined when everything happens on one day", () => {
    expect(xirr([{ date: "2024-01-02", amount: -100 }, { date: "2024-01-02", amount: 100 }])).toBeUndefined();
  });
});
