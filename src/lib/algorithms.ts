import type { Algorithm, Settings } from "./playground";

/** The trading days in a month, and in a year. */
const MONTH = 21;
export const YEAR = 12 * MONTH;

const inDays = (value: number) => `${value} days`;
const inMonths = (value: number) => (value === MONTH ? "1 month" : `${value / MONTH} months`);

/** Closer than this to an average is on it: a sum of thousands of closes is off by a hair. */
const HAIR = 1e-9;

/** Above by more than a hair, so that a price that stands still never is. */
const isAbove = (close: number, level: number) => close > level * (1 + HAIR);

/** The days in the long average, which a stock is above while it's rising. */
export const LONG = 200;

/**
 * Below its average by some of its usual swings (standard deviations of the same closes), until it's back at the average.
 * With `above`, only from a close that's still above its long average. With `year`, only from one that many percent
 * above the close a year before. With `limit`, for so many days at most.
 */
function meanReversion(closes: Float64Array, { days, swings, above, year, limit }: Settings): Uint8Array {
  const wants = new Uint8Array(closes.length);
  let sum = 0;
  let squares = 0;
  let long = 0;
  let owns = 0;
  /** The days it has wanted the stock, this time. */
  let held = 0;
  /** It sold before the price was back. The same fall isn't bought twice. */
  let done = false;
  const isHigh = (i: number) => !above || (i >= LONG - 1 && isAbove(closes[i], long / LONG));
  const isStrong = (i: number) => !year || (i >= YEAR && isAbove(closes[i], closes[i - YEAR] * (1 + year / 100)));
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    squares += closes[i] ** 2;
    if (i >= days) {
      sum -= closes[i - days];
      squares -= closes[i - days] ** 2;
    }
    long += closes[i];
    if (i >= LONG) long -= closes[i - LONG];
    if (i < days - 1) continue;
    const average = sum / days;
    // Rounding can take it under 0 when the closes are all the same.
    const swing = Math.sqrt(Math.max(squares / days - average ** 2, 0));
    const below = average - closes[i];
    const far = below > swings * swing + HAIR * average;
    if (owns) {
      owns = below > HAIR * average && held !== limit ? 1 : 0;
      done = far;
    } else {
      done &&= far;
      owns = far && !done && isHigh(i) && isStrong(i) ? 1 : 0;
    }
    held = owns ? held + 1 : 0;
    wants[i] = owns;
  }
  return wants;
}

/** After each close above the average of the last `days`, that one included. */
function trend(closes: Float64Array, { days }: Settings): Uint8Array {
  const wants = new Uint8Array(closes.length);
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= days) sum -= closes[i - days];
    if (i >= days - 1 && isAbove(closes[i], sum / days)) wants[i] = 1;
  }
  return wants;
}

/** Up on the close `days` before, checked once a month. */
function momentum(closes: Float64Array, { days }: Settings): Uint8Array {
  const wants = new Uint8Array(closes.length);
  let owns = 0;
  for (let i = 0; i < closes.length; i++) {
    // Counted from the first close, so later ones don't move the checks. The first day it can trade is one.
    if (i >= days && i % MONTH === 0) owns = isAbove(closes[i], closes[i - days]) ? 1 : 0;
    wants[i] = owns;
  }
  return wants;
}

/**
 * The highest of the last `days` values, without searching them each day. It cuts the values into stretches of `days`,
 * so the last ones are always the end of one stretch and the start of the next, and looks at each value twice.
 * It's a class because a function that keeps the same numbers is twice as slow.
 */
class Highest {
  /** This stretch's values up to `next`. From there on, the highest from each place to the end of the stretch before. */
  private readonly values: Float64Array;
  private next = 0;
  /** The highest of this stretch so far. */
  private highest = -Infinity;

  constructor(days: number) {
    this.values = new Float64Array(days);
  }

  get(): number {
    return Math.max(this.values[this.next], this.highest);
  }

  add(value: number) {
    this.values[this.next] = value;
    if (value > this.highest) this.highest = value;
    this.next += 1;
    if (this.next === this.values.length) this.endStretch();
  }

  private endStretch() {
    let highest = -Infinity;
    for (let i = this.values.length - 1; i >= 0; i--) {
      if (this.values[i] > highest) highest = this.values[i];
      this.values[i] = highest;
    }
    this.next = 0;
    this.highest = -Infinity;
  }
}

/** From a close above all of the last `days` before it, until one below all of the last half as many. */
function breakout(closes: Float64Array, { days }: Settings): Uint8Array {
  const wants = new Uint8Array(closes.length);
  const highs = new Highest(days);
  // With the closes turned negative, the highest is the lowest.
  const lows = new Highest(days / 2);
  let owns = 0;
  for (let i = 0; i < closes.length; i++) {
    if (i >= days) {
      if (owns) owns = isAbove(-lows.get(), closes[i]) ? 0 : 1;
      else owns = isAbove(closes[i], highs.get()) ? 1 : 0;
    }
    wants[i] = owns;
    highs.add(closes[i]);
    lows.add(-closes[i]);
  }
  return wants;
}

/** The algorithms you can try, in the page's order. */
export const ALGORITHMS: Algorithm[] = [
  {
    id: "reversion",
    name: "Mean reversion",
    line: "Buys a sharp fall, sells the recovery",
    idea: "A price that falls far below its recent average has often been pushed too far, and comes back.",
    settings: [
      { id: "days", label: "Average of the last", min: 5, max: 100, step: 5, start: 20, tries: [10, 15, 20, 30, 50, 100], show: inDays },
      {
        id: "swings",
        label: "Buys below it by",
        min: 0.5,
        max: 3,
        step: 0.1,
        start: 2,
        tries: [1, 1.5, 2, 2.5, 3],
        show: (value) => `${value.toFixed(1)} × usual swing`,
        brief: (value) => `${value.toFixed(1)} ×`,
      },
      { id: "above", label: `Only above its ${LONG}-day average`, min: 0, max: 1, step: 1, start: 0, isSwitch: true, show: (value) => (value ? "On" : "Off") },
      { id: "year", label: "Only if up in a year by", min: 0, max: 100, step: 5, start: 0, show: (value) => (value ? `${value}%` : "Off") },
      {
        id: "limit",
        label: "After at most",
        min: 5,
        max: 60,
        step: 5,
        start: 0,
        show: inDays,
        optional: { about: "Sells", out: "Back at the average", in: "Or after some days", from: 10 },
      },
    ],
    wants: meanReversion,
  },
  {
    id: "trend",
    name: "Trend following",
    line: "Owns it above its long average",
    idea: "Rises and falls can go on for months, and its average shows which of them a price is in.",
    settings: [{ id: "days", label: "Average of the last", min: 20, max: 250, step: 10, start: 200, tries: [20, 50, 100, 150, 200, 250], show: inDays }],
    wants: trend,
  },
  {
    id: "momentum",
    name: "Momentum",
    line: "Owns it when it's up, checked monthly",
    idea: "A stock that has risen for some months can keep rising, as good news takes time to sink in. Checking on another day of the month can change the result by a point or two a year.",
    settings: [
      {
        id: "days",
        label: "Compares with",
        min: MONTH,
        max: YEAR,
        step: MONTH,
        start: YEAR,
        tries: [1, 2, 3, 6, 9, 12].map((months) => months * MONTH),
        show: (value) => `${inMonths(value)} before`,
        brief: inMonths,
      },
    ],
    wants: momentum,
  },
  {
    id: "breakout",
    name: "Breakout",
    line: "Buys a new high, sells a new low",
    idea: "A price above all its recent ones can mean that something has changed, and that the rise has further to go.",
    settings: [
      {
        id: "days",
        label: "High of the last",
        min: 10,
        max: 250,
        step: 10,
        start: 50,
        tries: [10, 20, 50, 100, 150, 200, 250],
        show: (value) => `${inDays(value)}, low of ${value / 2}`,
        brief: inDays,
      },
    ],
    wants: breakout,
  },
];
