import { describe, expect, it } from "vitest";
import { ALGORITHMS, YEAR } from "./algorithms";
import { random } from "./dcf";
import { WARM_UP } from "./playground";

/** What an algorithm wants after each of these closes. */
const wants = (id: string, closes: number[], settings: Record<string, number>) => [...ALGORITHMS.find((each) => each.id === id)!.wants(Float64Array.from(closes), settings)];

describe("mean reversion", () => {
  it("wants the stock from a fall far below its average until it's back there", () => {
    // Over four closes: at 80 the average is 95 and the swing 8.7, so 1.5 swings below is 82. At 90 the average is 90.
    expect(wants("reversion", [100, 100, 100, 100, 80, 85, 90, 100, 100], { days: 4, swings: 1.5 })).toEqual([0, 0, 0, 0, 1, 1, 0, 0, 0]);
  });

  it("leaves a smaller fall alone", () => {
    expect(wants("reversion", [100, 104, 96, 100, 94, 100], { days: 4, swings: 2 })).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("sells after so many days if the price isn't back by then, and leaves the rest of that fall alone", () => {
    // With the close at 80 for good, the average comes down to it on the fourth day: too late for a limit of two.
    const fall = [100, 100, 100, 100, 80, 80, 80, 80];
    expect(wants("reversion", fall, { days: 4, swings: 1, limit: 0 })).toEqual([0, 0, 0, 0, 1, 1, 1, 0]);
    expect(wants("reversion", fall, { days: 4, swings: 1, limit: 2 })).toEqual([0, 0, 0, 0, 1, 1, 0, 0]);
    // Falling on, it stays far below its average. Back up to 58 it isn't, and the next fall is a new one.
    expect(wants("reversion", [100, 100, 100, 100, 80, 70, 60, 50, 58, 40], { days: 4, swings: 1, limit: 2 })).toEqual([0, 0, 0, 0, 1, 1, 0, 0, 0, 1]);
  });

  it("can keep to falls that stay above the 200-day average, looking at that only when it buys", () => {
    const flat = Array<number>(200).fill(100);
    const last = (closes: number[], above: number) => wants("reversion", closes, { days: 5, swings: 1.5, above }).slice(200);
    // From 100 up to 120: 112 is a sharp fall but still above the long average of about 100. 90 isn't.
    expect(last([...flat, 120, 120, 120, 120, 120, 112], 1)).toEqual([0, 0, 0, 0, 0, 1]);
    expect(last([...flat, 120, 120, 120, 120, 120, 90], 0)).toEqual([0, 0, 0, 0, 0, 1]);
    expect(last([...flat, 120, 120, 120, 120, 120, 90], 1)).toEqual([0, 0, 0, 0, 0, 0]);
    // Bought at 112, it's kept at 90.
    expect(last([...flat, 120, 120, 120, 120, 120, 112, 90], 1)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    // There's no 200-day average on the 199th day.
    expect(wants("reversion", [...Array<number>(198).fill(100), 98], { days: 5, swings: 1, above: 1 })[198]).toBe(0);
  });

  it("can keep to stocks that are up enough on a year ago, looking at that only when it buys", () => {
    // At 100 until a year before the fall, then 150: a fall to 132 is up 32%, and one to 128 is up 28%.
    const rise = [...Array<number>(10).fill(100), ...Array<number>(YEAR - 10).fill(150)];
    const last = (closes: number[], year: number) => wants("reversion", [...rise, ...closes], { days: 5, swings: 1.5, year }).slice(rise.length);
    expect(last([132], 30)).toEqual([1]);
    expect(last([128], 30)).toEqual([0]);
    expect(last([128], 0)).toEqual([1]);
    // Bought at 132, it's kept at 128.
    expect(last([132, 128], 30)).toEqual([1, 1]);
    // There's no close a year before.
    expect(wants("reversion", [...rise.slice(0, -1), 132], { days: 5, swings: 1.5, year: 30 }).at(-1)).toBe(0);
  });

  it("does nothing before it has an average, or when the price stands still", () => {
    expect(wants("reversion", [100, 50, 20], { days: 4, swings: 1 })).toEqual([0, 0, 0]);
    expect(wants("reversion", [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { days: 3, swings: 1 })).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("trend following", () => {
  it("wants the stock after a close above its average, that close included", () => {
    // Over three closes, the averages from the third on are 11, 12, 11, 9 and 10.
    expect(wants("trend", [10, 11, 12, 13, 8, 6, 16], { days: 3 })).toEqual([0, 0, 1, 1, 0, 0, 1]);
  });

  it("doesn't want it on the average, or when the price stands still", () => {
    expect(wants("trend", [10, 12, 11, 13, 12], { days: 3 })).toEqual([0, 0, 0, 1, 0]);
    // Three times 0.7 adds up to 2.0999999999999996 here, so their average is a hair under 0.7.
    expect(wants("trend", [0.7, 0.7, 0.7, 0.7, 0.7], { days: 3 })).toEqual([0, 0, 0, 0, 0]);
  });

  it("does nothing before it has an average", () => {
    expect(wants("trend", [10, 20, 30], { days: 4 })).toEqual([0, 0, 0]);
  });
});

describe("momentum", () => {
  /** 21 days at each of these closes: the first day of each month is the 21st after the one before. */
  const months = (...closes: number[]) => closes.flatMap((close) => Array<number>(21).fill(close));

  it("compares with the close so long before every 21st day, and keeps to that until the next", () => {
    // With two months: 12 is above 10, 9 isn't above 11, 13 is above 12.
    expect(wants("momentum", months(10, 11, 12, 9, 13), { days: 42 })).toEqual(months(0, 0, 1, 0, 1));
  });

  it("doesn't look between its checks", () => {
    const closes = months(10, 12, 12);
    closes[30] = 1;
    expect(wants("momentum", closes, { days: 21 })).toEqual(months(0, 1, 0));
  });

  it("doesn't want it at the same price, or before it has a close to compare with", () => {
    expect(wants("momentum", months(10, 10, 20), { days: 21 })).toEqual(months(0, 0, 1));
    expect(wants("momentum", months(10, 20), { days: 42 })).toEqual(months(0, 0));
  });

  it("makes its first check on the first day it can trade, whatever it compares with", () => {
    const closes = Array.from({ length: WARM_UP + 1 }, (_, i) => (i === WARM_UP ? 20 : 10));
    for (const days of [21, 126, 252]) expect(wants("momentum", closes, { days })[WARM_UP]).toBe(1);
  });
});

describe("breakout", () => {
  it("wants the stock from a close above the last ones until one below the last half as many", () => {
    // Over four closes: 14 is above 13, the highest before it. 12 is on the lowest of the two before it, and 11 is below.
    // Then 14 is on the highest of the four before it, and 15 is above.
    expect(wants("breakout", [10, 13, 11, 12, 14, 12, 13, 11, 14, 15], { days: 4 })).toEqual([0, 0, 0, 0, 1, 1, 1, 0, 0, 1]);
  });

  it("forgets a high once it's too long ago", () => {
    expect(wants("breakout", [20, 10, 10, 10, 11, 12], { days: 4 })).toEqual([0, 0, 0, 0, 0, 1]);
  });

  it("does nothing before it has enough closes, or when the price stands still", () => {
    expect(wants("breakout", [10, 11, 12, 13, 14], { days: 4 })).toEqual([0, 0, 0, 0, 1]);
    expect(wants("breakout", [0.1, 0.1, 0.1, 0.1, 0.1, 0.1], { days: 2 })).toEqual([0, 0, 0, 0, 0, 0]);
    // Back at 0.3, give or take rounding: 0.1 + 0.2 is a hair more.
    expect(wants("breakout", [0.3, 0.2, 0.1 + 0.2], { days: 2 })).toEqual([0, 0, 0]);
  });
});

/** The same three written the plain way, searching all of the closes they need each day. */
const PLAIN: Record<string, (closes: number[], days: number) => number[]> = {
  trend: (closes, days) => closes.map((close, i) => (i >= days - 1 && close * days > closes.slice(i - days + 1, i + 1).reduce((sum, each) => sum + each) ? 1 : 0)),
  momentum: (closes, days) =>
    closes.map((_, i) => {
      const check = i - (i % 21);
      return check >= days && closes[check] > closes[check - days] ? 1 : 0;
    }),
  breakout: (closes, days) => {
    let owns = 0;
    return closes.map((close, i) => {
      if (i < days) return 0;
      if (!owns && close > Math.max(...closes.slice(i - days, i))) owns = 1;
      else if (owns && close < Math.min(...closes.slice(i - days / 2, i))) owns = 0;
      return owns;
    });
  },
};

/** Made-up closes: each day's is the one before it, changed by `step`. */
function madeUp(days: number, start: number, step: (close: number, next: () => number) => number): number[] {
  const next = random(7);
  let close = start;
  return Array.from({ length: days }, () => (close = step(close, next)));
}

/** As long as the longest real history, and from 0.02 to about 700. */
const RISE = madeUp(14_400, 0.02, (close, next) => close * 1.00084 * (1 + 0.03 * (next() - 0.5)));

describe.each([
  // In whole numbers, so many closes are the same and the plain sums are exact.
  ["whole steps, many of them 0", madeUp(3000, 100, (close, next) => Math.max(close + Math.floor(3 * next()) - 1, 1))],
  ["a rise from 0.02 to 700", RISE],
  ["a fall from 700 to 0.02", RISE.toReversed()],
])("on %s", (_, closes) => {
  it.each(Object.keys(PLAIN))("%s wants what it does written the plain way", (id) => {
    const [{ min, start, max }] = ALGORITHMS.find((each) => each.id === id)!.settings;
    for (const days of [min, start, max]) {
      const wanted = wants(id, closes, { days });
      expect(wanted).toEqual(PLAIN[id](closes, days));
      expect(new Set(wanted).size).toBe(2);
    }
  });
});
