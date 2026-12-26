// The Playground's two Monte Carlo tests: the algorithm again, on the stock's own daily changes in other orders. Each
// run is a step of a generator, so the page can do a few at a time and stop between any two.
import { percentile, random, SEED } from "./dcf";
import { formatInteger } from "./format";
import { endOf, run, type Trial, WARM_UP, yearly } from "./playground";

export const RUNS = 1000;

/** The share of shuffles to beat before luck is an unlikely reason. */
const BAR = 0.95;

/** How long a stretch of real days is on average: about a year. Much shorter ones cut long trends up. */
const STRETCH = 250;

/** The places along the years where the fan is worked out. */
const POINTS = 100;

/** Closer than this is a tie: the same days in another order multiply to a hair more or less. */
const HAIR = 1e-9;

const beats = (one: number, other: number) => one > other * (1 + HAIR);
const upwards = (a: number, b: number) => a - b;

/** The first close, then how many times the day before's each close is. */
export const changesOf = (closes: Float64Array) => closes.map((close, i) => (i === 0 ? close : close / closes[i - 1]));

/** The closes that such changes make. */
function closesOf(changes: Float64Array): Float64Array {
  const closes = changes.slice();
  for (let i = 1; i < closes.length; i++) closes[i] *= closes[i - 1];
  return closes;
}

/** Puts the values from `from` up to `to` in a random order, each order as likely. */
function shuffle(values: Float64Array, from: number, to: number, next: () => number) {
  for (let i = to - 1; i > from; i--) {
    const j = from + Math.floor(next() * (i - from + 1));
    const value = values[i];
    values[i] = values[j];
    values[j] = value;
  }
}

/** Closes from the same changes in a random order. Those of the first `WARM_UP` days, which holding doesn't count, keep to themselves, so holding ends the same. */
export function shuffled(changes: Float64Array, next: () => number): Float64Array {
  const order = changes.slice();
  shuffle(order, 1, WARM_UP + 1, next);
  shuffle(order, WARM_UP + 1, order.length, next);
  return closesOf(order);
}

/** As many closes from stretches of the changes, each from a random day and of a random length. After the last day comes the first, so every day is as likely. */
export function glued(changes: Float64Array, next: () => number): Float64Array {
  const made = changes.slice();
  const anyDay = () => 1 + Math.floor(next() * (changes.length - 1));
  let day = anyDay();
  for (let i = 1; i < made.length; i++) {
    made[i] = changes[day];
    if (next() < 1 / STRETCH) day = anyDay();
    else day = day + 1 < changes.length ? day + 1 : 1;
  }
  return closesOf(made);
}

export interface Luck {
  /** What it really made a year, as a fraction. */
  real: number;
  /** What it made a year in each shuffle, the lowest first. */
  returns: number[];
  /** How many of those it did better than. A tie isn't better. */
  beat: number;
}

/** Runs the algorithm on shuffles of the stock's days. Yields how many it has done. */
export function* luckRuns({ closes, algorithm, settings, cost, outcome, years }: Trial, runs = RUNS): Generator<number, Luck, void> {
  const changes = changesOf(closes);
  const next = random(SEED);
  const ends: number[] = [];
  while (ends.length < runs) {
    const made = shuffled(changes, next);
    ends.push(endOf(run(made, algorithm.wants(made, settings), cost)));
    yield ends.length;
  }
  const real = endOf(outcome);
  return {
    real: yearly(real, years),
    returns: ends.sort(upwards).map((end) => yearly(end, years)),
    beat: ends.filter((end) => beats(real, end)).length,
  };
}

/** What 1 had become after some years: 9 in 10 histories are from `low` to `high`, and half from `lower` to `upper`. */
export interface Spread {
  years: number;
  low: number;
  lower: number;
  middle: number;
  upper: number;
  high: number;
}

export interface Histories {
  runs: number;
  /** From the first day to the last. */
  fan: Spread[];
  /** What it made a year in 9 of 10, as fractions. */
  low: number;
  high: number;
  /** In how many it beat holding the stock through the same history. */
  beat: number;
  /** The worst fall that 1 in 20 went past, as a fraction: -0.55. */
  worstFall: number;
}

/** Runs the algorithm on made-up histories of the stock. Yields how many it has done. */
export function* historyRuns({ closes, algorithm, settings, cost, years }: Trial, runs = RUNS): Generator<number, Histories, void> {
  const changes = changesOf(closes);
  const next = random(SEED);
  const last = closes.length - 1 - WARM_UP;
  const places = Array.from({ length: POINTS + 1 }, (_, i) => Math.round((i * last) / POINTS));
  const moneyAt = places.map((): number[] => []);
  const falls: number[] = [];
  let beat = 0;
  while (falls.length < runs) {
    const made = glued(changes, next);
    const { money, worstFall } = run(made, algorithm.wants(made, settings), cost);
    places.forEach((place, i) => moneyAt[i].push(money[place]));
    falls.push(worstFall);
    if (beats(money[last], made[made.length - 1] / made[WARM_UP])) beat++;
    yield falls.length;
  }
  const fan: Spread[] = [];
  for (const [i, money] of moneyAt.entries()) {
    money.sort(upwards);
    const [low, lower, middle, upper, high] = [5, 25, 50, 75, 95].map((p) => percentile(money, p));
    fan.push({ years: (years * places[i]) / last, low, lower, middle, upper, high });
    // Sorting them all takes longer than one turn should.
    yield runs;
  }
  const { low, high } = fan[POINTS];
  return { runs, fan, low: yearly(low, years), high: yearly(high, years), beat, worstFall: percentile(falls.sort(upwards), 5) };
}

/** A return a year, from a fraction: "3.2%". */
export function formatYearly(fraction: number): string {
  const percent = (100 * fraction).toFixed(1);
  return `${percent === "-0.0" ? "0.0" : percent}%`;
}

/** "88% of 1,000", rounded down so that just under the bar never reads as on it, and a count where that says more. */
export function shareOf(count: number, runs: number): string {
  const all = formatInteger(runs);
  if (count === 0) return `none of ${all}`;
  if (count === runs) return `all ${all}`;
  const percent = Math.floor((100 * count) / runs);
  return `${percent === 0 ? count : `${percent}%`} of ${all}`;
}

/** Whether it's better than luck, in a sentence or two. */
export function luckSays({ returns, beat }: Luck, traded: boolean): string {
  if (!traded) return "It never bought the stock, so there's no result to test.";
  const share = beat / returns.length;
  const says = `It beat ${shareOf(beat, returns.length)} shuffles.`;
  if (share >= BAR) return `${says} Luck alone rarely does that well.`;
  if (share >= 0.5) return `${says} Under ${100 * BAR}%, that could easily be luck.`;
  return `${says} A random order usually did as well or better.`;
}

/** How else it could have gone, in two sentences. */
export function historiesSay({ runs, low, high, beat }: Histories): string {
  const lost = high < 0;
  const [from, to] = lost ? [formatYearly(-high), formatYearly(-low)] : [formatYearly(low), formatYearly(high)];
  return `In 9 of 10 made-up histories it ${lost ? "lost" : "made"} ${from === to ? from : `${from} to ${to}`} a year. It beat holding in ${shareOf(beat, runs)}.`;
}

/** The worst fall to reckon with, in a sentence. */
export function fallSays({ worstFall }: Histories): string {
  // Rounded down, as nothing falls by more than all of it.
  const percent = Math.floor(-100 * worstFall);
  return percent === 0 ? "In 19 of 20 it hardly fell at all." : `In 1 in 20, the worst fall was deeper than ${percent}%.`;
}
