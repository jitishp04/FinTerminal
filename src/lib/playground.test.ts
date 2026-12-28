import { describe, expect, it } from "vitest";
import { random } from "./dcf";
import { ALGORITHMS } from "./algorithms";
import { endOf, hold, run, type Settings, tradesOf, tryOut, WARM_UP, yearly } from "./playground";

/** `after` as the closes from the first day it can trade, with that day's close before it all along. */
const closesFrom = (...after: number[]) => Float64Array.from([...Array<number>(WARM_UP).fill(after[0]), ...after]);
/** What's wanted on each of those days. */
const wanted = (...after: number[]) => Uint8Array.from([...Array<number>(WARM_UP).fill(0), ...after]);

/** Made-up closes that wander, the same ones for the same seed. */
function wander(days: number, seed: number): Float64Array {
  const next = random(seed);
  let close = 100;
  return Float64Array.from({ length: days }, () => (close *= 1 + 0.04 * (next() - 0.49)));
}

const starts = (algorithm: (typeof ALGORITHMS)[number]): Settings => Object.fromEntries(algorithm.settings.map(({ id, start }) => [id, start]));

describe("run", () => {
  it("buys at the close after the day it wants to, and sells the same way", () => {
    // Wanted from the second day to the third: bought at the third's close of 20, sold at the fifth's of 40.
    const { money, invested } = run(closesFrom(10, 10, 20, 30, 40, 80), wanted(0, 1, 1, 0, 0, 0), 0);
    expect([...money]).toEqual([1, 1, 1, 1.5, 2, 2]);
    expect(invested).toBe(2 / 5);
  });

  it("takes the cost of each buy and each sale", () => {
    expect(endOf(run(closesFrom(10, 10, 20, 30, 40, 80), wanted(0, 1, 1, 0, 0, 0), 0.01))).toBeCloseTo(2 * 0.99 ** 2, 12);
  });

  it("measures the deepest fall from the highest it had been", () => {
    const { worstFall } = run(closesFrom(10, 10, 20, 15, 30, 12, 24), wanted(1, 1, 1, 1, 1, 1, 1), 0);
    expect(worstFall).toBeCloseTo(-0.6, 12);
  });

  it("stays at 1 when it never wants the stock", () => {
    expect(run(closesFrom(10, 5, 20), wanted(0, 0, 0), 0.01)).toEqual({ money: Float64Array.from([1, 1, 1]), worstFall: 0, invested: 0 });
  });
});

describe("hold", () => {
  it("owns the stock from the first day it could trade, a day before the first trade", () => {
    const { money, worstFall, invested } = hold(closesFrom(10, 20, 5, 30));
    expect(money[money.length - 1]).toBeCloseTo(3, 12);
    expect(worstFall).toBeCloseTo(-0.75, 12);
    expect(invested).toBe(1);
  });
});

describe("tradesOf", () => {
  it("pairs each buy with its sale, after both costs", () => {
    const trades = tradesOf(closesFrom(10, 10, 20, 30, 40, 80), wanted(0, 1, 1, 0, 0, 0), 0.01);
    expect(trades).toEqual([{ bought: WARM_UP + 2, sold: WARM_UP + 4, gain: expect.closeTo(2 * 0.99 ** 2 - 1, 12) }]);
  });

  it("leaves the last one open when it still owns the stock, with its gain so far", () => {
    const trades = tradesOf(closesFrom(10, 10, 20, 30), wanted(0, 1, 1, 1), 0.01);
    expect(trades).toEqual([{ bought: WARM_UP + 2, gain: expect.closeTo(1.5 * 0.99 - 1, 12) }]);
  });
});

it("turns what 1 became into a return a year", () => {
  expect(yearly(4, 2)).toBeCloseTo(1, 12);
  expect(yearly(0.25, 2)).toBeCloseTo(-0.5, 12);
});

/** Each algorithm as it starts, and mean reversion with all it has. */
const CASES = [...ALGORITHMS.map((algorithm) => ({ name: algorithm.name, algorithm, settings: starts(algorithm) })), { name: "Mean reversion, limited", algorithm: ALGORITHMS[0], settings: { days: 20, swings: 1.5, above: 1, year: 10, limit: 10 } }];

describe.each(CASES)("$name", ({ algorithm, settings }) => {
  it("trades on made-up prices, and its trades multiply to its result", () => {
    const closes = wander(3000, 1);
    const days = Array.from(closes, (close, i) => ({ date: new Date(Date.UTC(2010, 0, 1 + i)).toISOString().slice(0, 10), close, adjClose: close }));
    const { trades, outcome, years } = tryOut({ symbol: "KO", days }, algorithm, settings, 0.002);
    expect(trades.length).toBeGreaterThan(3);
    expect(trades.reduce((product, { gain }) => product * (1 + gain), 1)).toBeCloseTo(endOf(outcome), 9);
    expect(years).toBeCloseTo((3000 - 1 - WARM_UP) / 365.25, 9);
  });

  it("never looks ahead: other prices from a day on change nothing it wanted before", () => {
    const closes = wander(1500, 2);
    const before = algorithm.wants(closes, settings);
    for (const day of [260, 700, 1203]) {
      const changed = closes.map((close, i) => (i < day ? close : close * (i % 2 ? 3 : 0.3)));
      const after = algorithm.wants(changed, settings);
      expect(after.subarray(0, day)).toEqual(before.subarray(0, day));
      expect(after).not.toEqual(before);
    }
  });

  it("starts each slider at a value it can have, and tries only such values", () => {
    for (const { min, max, step, start, tries = [start], optional } of algorithm.settings) {
      for (const value of [optional ? optional.from : start, max, ...(optional ? [] : tries)]) {
        expect(value).toBeGreaterThanOrEqual(min);
        expect(value).toBeLessThanOrEqual(max);
        expect((value - min) / step).toBeCloseTo(Math.round((value - min) / step), 9);
      }
      expect(tries).toContain(start);
      expect(tries).toEqual(tries.toSorted((a, b) => a - b));
      expect(max).toBeLessThanOrEqual(WARM_UP);
    }
  });
});
