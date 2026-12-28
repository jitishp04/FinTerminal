import { describe, expect, it } from "vitest";
import { random } from "./dcf";
import { type PastTrade, pastTrades, recordOf, recordSays, tallyOf } from "./pastTrades";
import { type Settings, tradesOf } from "./playground";
import { RULE } from "./ruleSignals";
import type { DailyClose } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const daysFrom = (first: string, closes: number[]): DailyClose[] => closes.map((close, i) => ({ date: new Date(Date.parse(first) + i * DAY).toISOString().slice(0, 10), close, adjClose: close }));
const START: Settings = { days: 20, swings: 2, above: 0, limit: 0 };

/** Closes that move at random, by `next`. */
function wander(length: number, next: () => number): number[] {
  let close = 100;
  return Array.from({ length }, () => (close *= 1.0004 + 0.05 * (next() - 0.5)));
}

describe("pastTrades", () => {
  const closes = wander(3000, random(5));

  it("sets each finished trade beside the average of holding the stock for as many days, at the same costs", () => {
    const days = daysFrom("2005-01-01", closes);
    const trades = tradesOf(Float64Array.from(closes), RULE.wants(Float64Array.from(closes), START), 0.002).filter(({ sold }) => sold !== undefined);
    const past = pastTrades(days, START, 0.002);
    expect(past.length).toBeGreaterThan(20);
    expect(past.map(({ gain }) => gain)).toEqual(trades.map(({ gain }) => gain));
    past.forEach(({ month, gain, over }, i) => {
      const { bought, sold } = trades[i];
      expect(month).toBe(days[bought].date.slice(0, 7));
      const held = closes.slice(252, 3000 - (sold! - bought)).map((close, day) => (closes[252 + day + sold! - bought] / close) * 0.998 ** 2 - 1);
      expect(gain - over).toBeCloseTo(held.reduce((sum, each) => sum + each) / held.length, 12);
    });
  });

  it("counts from 2001, for the trades and for holding", () => {
    // 1,000 of its days are before 2001. Those prices ten times as wild change nothing after.
    const all = daysFrom("1998-04-07", closes);
    expect(all[1000].date).toBe("2001-01-01");
    const wild = all.map((day, i) => (i < 700 ? { ...day, adjClose: day.adjClose * (i % 2 ? 1 : 3) } : day));
    const past = pastTrades(all, START, 0.001);
    expect(past.every(({ month }) => month >= "2001-01")).toBe(true);
    expect(pastTrades(wild, START, 0.001)).toEqual(past);
  });
});

describe("recordOf", () => {
  const trade = (month: number, gain: number, over: number): PastTrade => ({ month: `20${String(10 + Math.floor(month / 12))}-${String((month % 12) + 1).padStart(2, "0")}`, gain, over });

  it("adds the trades up, and gives the range that luck leaves once there are enough", () => {
    expect(recordOf([])).toBeUndefined();
    expect(recordOf([trade(0, 0.02, 0.01), trade(1, -0.04, -0.05)])).toEqual({ trades: 2, won: 0.5, gain: -0.01, over: expect.closeTo(-0.02, 12) });
    // Twenty months, half at +2% and half at 0: a spread of 1% around 1%, so 2 × 1% / √19.
    const even = Array.from({ length: 20 }, (_, i) => trade(i, 0.03, i % 2 ? 0.02 : 0));
    expect(recordOf(even)).toEqual({ ...tallyOf(even), within: expect.closeTo(0.02 / Math.sqrt(19), 12) });
  });

  it("counts the trades of one month as one", () => {
    const once = Array.from({ length: 20 }, (_, i) => trade(i, 0, i % 2 ? 0.02 : 0));
    // The same again on nine more stocks tells nothing new.
    expect(recordOf(Array.from({ length: 10 }, () => once).flat())!.within).toBeCloseTo(recordOf(once)!.within!, 12);
    expect(recordOf(Array.from({ length: 200 }, (_, i) => trade(i % 9, 0, i % 2 ? 0.02 : 0)))!.within).toBeUndefined();
  });

  it("is seldom wrong on made-up stocks with nothing to find", () => {
    const next = random(3);
    let wrong = 0;
    const lists = 60;
    for (let i = 0; i < lists; i++) {
      const trades = Array.from({ length: 4 }, () => pastTrades(daysFrom("2005-01-01", wander(2500, next)), { ...START, swings: 1.5 }, 0.001)).flat();
      const { over, within } = recordOf(trades)!;
      if (Math.abs(over) > within!) wrong += 1;
    }
    // One in 20 would be 3.
    expect(wrong).toBeLessThanOrEqual(7);
  });
});

it("says what a record is worth", () => {
  const says = (over: number, within?: number) => recordSays({ trades: 100, won: 0.76, gain: 0.02, over, within });
  expect(says(0.0051, 0.0092)).toBe("It made 0.5 points more a trade than holding for as long, but give or take 0.9. That could be luck.");
  expect(says(-0.003, 0.0092)).toBe("It made 0.3 points less a trade than holding for as long, but give or take 0.9. That could be luck.");
  expect(says(0.0151, 0.0092)).toContain("more than luck usually gives, but the more rules you try");
  expect(says(-0.0151, 0.0092)).toContain("worse than luck usually gives");
  expect(says(0.01)).toBe("It made 1.0 points more a trade than holding for as long. That's too few trades to tell it from luck.");
});
