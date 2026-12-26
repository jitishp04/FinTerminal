import { describe, expect, it } from "vitest";
import { ALGORITHMS } from "./algorithms";
import { random } from "./dcf";
import { type Algorithm, endOf, hold, tryOut, WARM_UP } from "./playground";
import { changesOf, fallSays, formatYearly, glued, historiesSay, historyRuns, type Histories, type Luck, luckRuns, luckSays, shareOf, shuffled } from "./playgroundLuck";

const reversion = ALGORITHMS.find(({ id }) => id === "reversion")!;

/** Owns it while it's above where it was 50 days ago. */
const trend: Algorithm = {
  id: "trend",
  name: "Trend",
  line: "",
  idea: "",
  settings: [],
  wants: (closes) => {
    const wants = new Uint8Array(closes.length);
    for (let i = 50; i < wants.length; i++) wants[i] = closes[i] > closes[i - 50] ? 1 : 0;
    return wants;
  },
};
const always: Algorithm = { ...trend, wants: (closes) => new Uint8Array(closes.length).fill(1) };
const never: Algorithm = { ...trend, wants: (closes) => new Uint8Array(closes.length) };

/** A made-up stock's closes, from the change `changeOf` gives each day. */
function madeUp(days: number, changeOf: () => number): Float64Array {
  let close = 100;
  return Float64Array.from({ length: days }, () => (close *= Math.exp(changeOf())));
}

/** Swings of `size` around nothing, from a seeded generator. */
const swings = (next: () => number, size: number) => size * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());

/** A stock whose days have nothing to do with each other. */
const nothingToFind = (days: number, next: () => number) => madeUp(days, () => 0.0003 + swings(next, 0.012));

const DATES = Array.from({ length: 1500 }, (_, i) => new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10));
const trialOf = (closes: Float64Array, algorithm = reversion) =>
  tryOut({ symbol: "KO", days: Array.from(closes, (close, i) => ({ date: DATES[i], close, adjClose: close })) }, algorithm, { days: 20, swings: 2 }, 0.001);

function finish<T>(work: Generator<number, T, void>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

describe("shuffled", () => {
  const closes = nothingToFind(1500, random(1));
  const changes = changesOf(closes);

  it("has the same changes in another order, the first days' among themselves", () => {
    const made = changesOf(shuffled(changes, random(2)));
    for (const [from, to] of [[0, 1], [1, WARM_UP + 1], [WARM_UP + 1, changes.length]]) {
      const [real, other] = [changes, made].map((each) => each.slice(from, to).sort());
      other.forEach((change, i) => expect(change).toBeCloseTo(real[i], 10));
    }
    expect(made.filter((change, i) => Math.abs(change - changes[i]) < 1e-10).length).toBeLessThan(20);
  });

  it("leaves holding the same, to rounding", () => {
    const next = random(3);
    for (let i = 0; i < 50; i++) expect(endOf(hold(shuffled(changes, next))) / endOf(hold(closes))).toBeCloseTo(1, 10);
  });

  it("puts each change in each place as often", () => {
    // Four days after the warm-up have 24 orders, each due 200 times of 4,800, give or take 14. Five times that is no chance.
    const few = Float64Array.from([...Array<number>(WARM_UP + 1).fill(1), 2, 3, 5, 7]);
    const next = random(4);
    const seen = new Map<string, number>();
    for (let i = 0; i < 4800; i++) {
      const order = changesOf(shuffled(few, next)).slice(WARM_UP + 1).map(Math.round).join();
      seen.set(order, (seen.get(order) ?? 0) + 1);
    }
    expect(seen.size).toBe(24);
    for (const count of seen.values()) expect(Math.abs(count - 200)).toBeLessThan(70);
  });
});

describe("glued", () => {
  it("keeps the days' order inside a stretch, and starts a new one about every 250 days", () => {
    // Each day's change says which day it is.
    const days = 4001;
    const changes = Float64Array.from({ length: days }, (_, i) => (i === 0 ? 100 : 1 + i * 1e-6));
    const next = random(5);
    let stretches = 0;
    for (let history = 0; history < 25; history++) {
      const made = changesOf(glued(changes, next));
      expect(made.length).toBe(days);
      const day = (i: number) => Math.round((made[i] - 1) * 1e6);
      for (let i = 2; i < days; i++) {
        if (day(i) !== (day(i - 1) % (days - 1)) + 1) stretches++;
      }
    }
    // 100,000 days have about 400 new starts, give or take 20.
    expect(stretches).toBeGreaterThan(320);
    expect(stretches).toBeLessThan(480);
  });
});

describe("luckRuns", () => {
  it("gives the same numbers for the same settings, and counts the runs", () => {
    const trial = trialOf(nothingToFind(1000, random(6)));
    const work = luckRuns(trial, 3);
    expect([work.next().value, work.next().value, work.next().value]).toEqual([1, 2, 3]);
    const { returns, beat, real } = finish(luckRuns(trial, 100));
    expect(finish(luckRuns(trial, 100))).toEqual({ returns, beat, real });
    expect(returns).toEqual(returns.toSorted((a, b) => a - b));
    expect(beat).toBe(returns.filter((each) => each < real).length);
  });

  it("counts a tie as not beaten, whatever the rounding", () => {
    expect(finish(luckRuns(trialOf(nothingToFind(1000, random(7)), never), 50))).toMatchObject({ real: 0, beat: 0 });
    // Every day the same, so in any order it makes the same, but for how the products round.
    expect(finish(luckRuns(trialOf(madeUp(1000, () => -0.002), always), 50)).beat).toBe(0);
  });
});

describe("the bar at 95%", () => {
  const RUNS = 39;
  /** How many of `stocks` made-up ones get past the bar. To beat 95% of 39 is to beat 38 or all, which 2 in 40 do by luck. */
  function pass(stocks: number, algorithm: Algorithm, make: (next: () => number) => Float64Array): number {
    const next = random(8);
    let passed = 0;
    for (let i = 0; i < stocks; i++) if (finish(luckRuns(trialOf(make(next), algorithm), RUNS)).beat / RUNS >= 0.95) passed++;
    return passed;
  }

  it("lets about 5% past where there's nothing to find", () => {
    // Of 120, 6 are due by luck, give or take 2.4. One and 14 are the ends of what chance does 99 times in 100.
    for (const algorithm of [reversion, trend]) {
      const passed = pass(120, algorithm, (next) => nothingToFind(1000, next));
      expect(passed).toBeGreaterThanOrEqual(1);
      expect(passed).toBeLessThanOrEqual(14);
    }
  });

  it("lets mean reversion past where sharp falls snap back", () => {
    // About every 50 days it falls 8%, and makes that up over the next four.
    const passed = pass(40, reversion, (next) => {
      let left = 0;
      return madeUp(1000, () => {
        if (left > 0) return swings(next, 0.008) + (left--, 0.02);
        if (next() < 1 / 50) return (left = 4), -0.08;
        return 0.0003 + swings(next, 0.008);
      });
    });
    expect(passed).toBeGreaterThan(30);
  });

  it("lets a trend algorithm past where trends are long", () => {
    let way = 0.002;
    const passed = pass(40, trend, (next) =>
      madeUp(1500, () => {
        if (next() < 1 / 200) way = -way;
        return way + swings(next, 0.01);
      }),
    );
    expect(passed).toBeGreaterThan(24);
  });
});

describe("historyRuns", () => {
  it("gives the same numbers for the same settings, with a fan that opens from 1", () => {
    const trial = trialOf(nothingToFind(1500, random(9)));
    const histories = finish(historyRuns(trial, 200));
    expect(finish(historyRuns(trial, 200))).toEqual(histories);
    const { fan, low, high, worstFall } = histories;
    expect(fan[0]).toEqual({ years: 0, low: 1, lower: 1, middle: 1, upper: 1, high: 1 });
    const end = fan[fan.length - 1];
    expect(end.years).toBeCloseTo(trial.years, 12);
    for (const { low, lower, middle, upper, high } of fan) expect([low, lower, middle, upper, high]).toEqual([low, lower, middle, upper, high].toSorted((a, b) => a - b));
    expect((1 + low) ** trial.years).toBeCloseTo(end.low, 9);
    expect((1 + high) ** trial.years).toBeCloseTo(end.high, 9);
    expect(worstFall).toBeLessThan(0);
    expect(worstFall).toBeGreaterThan(-1);
  });

  it("sets each run against holding in the same history", () => {
    // Holding a stock that only falls loses to cash each time, and one that only rises beats it.
    const [falling, rising] = [-0.001, 0.001].map((change) => madeUp(800, () => change));
    expect(finish(historyRuns(trialOf(falling, never), 30))).toMatchObject({ beat: 30, low: 0, high: 0, worstFall: 0 });
    expect(finish(historyRuns(trialOf(rising, never), 30)).beat).toBe(0);
  });
});

describe("the words", () => {
  it("counts the runs so that they read right at either end", () => {
    expect([0, 1, 9, 10, 883, 949, 950, 999, 1000].map((count) => shareOf(count, 1000))).toEqual([
      "none of 1,000",
      "1 of 1,000",
      "9 of 1,000",
      "1% of 1,000",
      "88% of 1,000",
      "94% of 1,000",
      "95% of 1,000",
      "99% of 1,000",
      "all 1,000",
    ]);
  });

  it("calls it better than luck from 95% on", () => {
    const luck = (beat: number): Luck => ({ real: 0.03, returns: Array<number>(1000).fill(0), beat });
    expect(luckSays(luck(950), true)).toBe("It beat 95% of 1,000 shuffles. Luck alone rarely does that well.");
    expect(luckSays(luck(1000), true)).toBe("It beat all 1,000 shuffles. Luck alone rarely does that well.");
    expect(luckSays(luck(949), true)).toBe("It beat 94% of 1,000 shuffles. Under 95%, that could easily be luck.");
    expect(luckSays(luck(0), true)).toBe("It beat none of 1,000 shuffles. A random order usually did as well or better.");
    expect(luckSays(luck(0), false)).toBe("It never bought the stock, so there's no result to test.");
  });

  it("gives the range, how often it beat holding and the worst fall", () => {
    const histories: Histories = { runs: 1000, fan: [], low: -0.0123, high: 0.056, beat: 0, worstFall: -0.552 };
    expect(historiesSay(histories)).toBe("In 9 of 10 made-up histories it made -1.2% to 5.6% a year. It beat holding in none of 1,000.");
    expect(historiesSay({ ...histories, low: 0, high: 0, beat: 1 })).toBe("In 9 of 10 made-up histories it made 0.0% a year. It beat holding in 1 of 1,000.");
    expect(historiesSay({ ...histories, low: -0.363, high: -0.283, beat: 1000 })).toBe("In 9 of 10 made-up histories it lost 28.3% to 36.3% a year. It beat holding in all 1,000.");
    expect(fallSays({ ...histories, worstFall: -0.9999 })).toBe("In 1 in 20, the worst fall was deeper than 99%.");
    expect(fallSays(histories)).toBe("In 1 in 20, the worst fall was deeper than 55%.");
    expect(fallSays({ ...histories, worstFall: 0 })).toBe("In 19 of 20 it hardly fell at all.");
    expect([0.0317, -0.0002, -0.123].map(formatYearly)).toEqual(["3.2%", "0.0%", "-12.3%"]);
  });
});
