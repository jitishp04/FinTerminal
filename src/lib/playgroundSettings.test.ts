import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALGORITHMS } from "./algorithms";
import { random } from "./dcf";
import { type Algorithm, ENOUGH_DAYS, endOf, type Setting, type Settings, tryOut, WARM_UP, yearly } from "./playground";
import { compareSettings, keptOf, ordinal, placeOf, shade, SHADES, shortHalves, type Tried } from "./playgroundSettings";
import type { DailyClose } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const COST = 0.002;

const daysOf = (closes: ArrayLike<number>): DailyClose[] =>
  Array.from(closes, (close, i) => ({ date: new Date(Date.UTC(2000, 0, 1) + i * DAY).toISOString().slice(0, 10), close, adjClose: close }));

/** Made-up closes that wander, the same ones for the same seed. */
function wander(length: number, seed: number): number[] {
  const next = random(seed);
  let close = 100;
  return Array.from({ length }, () => (close *= 1 + 0.04 * (next() - 0.49)));
}

const setting = (id: string, tries: number[]): Setting => ({ id, label: id, min: 0, max: 9, step: 1, start: tries[0], tries, show: String });

/** The settings it doesn't try others of, as they start. */
const startsOf = (algorithm: Algorithm) => keptOf(algorithm, Object.fromEntries(algorithm.settings.map(({ id, start }) => [id, start])));

/** An algorithm that wants what it's told to, whatever the prices. */
const told = (settings: Setting[], wants: (day: number, settings: Settings) => boolean): Algorithm => ({
  id: "told",
  name: "Told",
  line: "",
  idea: "",
  settings,
  wants: (closes, chosen) => Uint8Array.from(closes, (_, day) => (wants(day, chosen) ? 1 : 0)),
});

/** The years between two places in `daysOf`, and what 1 became over them at a return a year. */
const yearsOf = (from: number, to: number) => (to - from) / 365.25;
const became = (aYear: number, years: number) => (1 + aYear) ** years;

const LENGTH = 2001;
/** Halfway from the first day it can trade, 252, to the last, 2000. */
const MEETING = 1126;
const closes = wander(LENGTH, 3);
const days = daysOf(closes);

describe("the halves", () => {
  it("meet on the day in the middle, and holding's returns multiply to the whole's", () => {
    const { older, newer } = compareSettings(days, ALGORITHMS[0], COST);
    expect([older.from, older.to, newer.from, newer.to]).toEqual([WARM_UP, MEETING, MEETING, LENGTH - 1].map((day) => days[day].date));
    expect(older.holding).toBeCloseTo(yearly(closes[MEETING] / closes[WARM_UP], yearsOf(WARM_UP, MEETING)), 12);
    expect(newer.holding).toBeCloseTo(yearly(closes[LENGTH - 1] / closes[MEETING], yearsOf(MEETING, LENGTH - 1)), 12);
  });

  it("starts the newer one in cash, and buys on its next day if it already owned the stock", () => {
    // Up 1% each day, wanted all along: bought at the older half's second day, and again at the newer half's.
    const rising = daysOf(Array.from({ length: LENGTH }, (_, day) => 1.01 ** day));
    const { tried } = compareSettings(rising, told([setting("a", [1])], () => true), COST);
    const invested = 1.01 ** (MEETING - WARM_UP - 1) * (1 - COST);
    expect(became(tried[0].older, yearsOf(WARM_UP, MEETING))).toBeCloseTo(invested, 6);
    expect(became(tried[0].newer, yearsOf(MEETING, LENGTH - 1))).toBeCloseTo(invested, 6);
  });

  it("works on the shortest history it's given", () => {
    const { older, newer, tried } = compareSettings(days.slice(0, ENOUGH_DAYS), ALGORITHMS[0], COST);
    expect([older.from, older.to, newer.to]).toEqual([252, 377, 503].map((day) => days[day].date));
    expect(tried.every((each) => Number.isFinite(each.older) && Number.isFinite(each.newer))).toBe(true);
    expect(tried.some((each) => each.newer !== 0)).toBe(true);
  });

  it("says when each is under a year", () => {
    expect(shortHalves(compareSettings(days.slice(0, ENOUGH_DAYS), ALGORITHMS[0], COST))).toBe(true);
    expect(shortHalves(compareSettings(days, ALGORITHMS[0], COST))).toBe(false);
  });
});

it("keeps to your value of a setting it doesn't try others of", () => {
  const algorithm = told([setting("a", [1, 2]), { ...setting("b", [0]), tries: undefined }], (day, { a, b }) => day % 9 > a + b);
  const { tried } = compareSettings(days, algorithm, COST, keptOf(algorithm, { a: 2, b: 5 }));
  expect(tried.map(({ settings }) => settings)).toEqual([{ a: 1, b: 5 }, { a: 2, b: 5 }]);
  expect(tried[0].older).toBeCloseTo(compareSettings(days, told([setting("c", [6])], (day, { c }) => day % 9 > c), COST).tried[0].older, 12);
});

describe.each(ALGORITHMS)("$name", (algorithm) => {
  const compared = compareSettings(days, algorithm, COST, startsOf(algorithm));

  it("tries every mix of its settings once", () => {
    expect(compared.tried).toHaveLength(algorithm.settings.reduce((count, { tries }) => count * (tries?.length ?? 1), 1));
    expect(new Set(compared.tried.map(({ settings }) => JSON.stringify(settings))).size).toBe(compared.tried.length);
  });

  it("gives the older half what the page would, had the prices stopped there", () => {
    for (const { settings, older } of compared.tried) {
      const { outcome, years } = tryOut({ symbol: "KO", days: days.slice(0, MEETING + 1) }, algorithm, settings, COST);
      expect(older).toBeCloseTo(yearly(endOf(outcome), years), 12);
    }
  });

  it("makes in both halves what it makes in the whole, but for the day after they meet if it owned the stock", () => {
    for (const { settings, older, newer } of compared.tried) {
      const { wants, outcome } = tryOut({ symbol: "KO", days }, algorithm, settings, COST);
      // Owned over that day in the whole. The newer half begins in cash, so it misses the day, and buys then or doesn't sell.
      const missed = wants[MEETING - 1] ? (closes[MEETING + 1] / closes[MEETING]) * (wants[MEETING] ? 1 / (1 - COST) : 1 - COST) : 1;
      const both = became(older, yearsOf(WARM_UP, MEETING)) * became(newer, yearsOf(MEETING, LENGTH - 1));
      expect((both * missed) / endOf(outcome)).toBeCloseTo(1, 9);
    }
  });

  it("tells the older half nothing of the newer one's prices", () => {
    const changed = compareSettings(daysOf(closes.map((close, day) => (day <= MEETING ? close : close * (day % 2 ? 3 : 0.3)))), algorithm, COST, startsOf(algorithm));
    expect(changed.tried.map(({ older }) => older)).toEqual(compared.tried.map(({ older }) => older));
    expect(changed.tried.map(({ newer }) => newer)).not.toEqual(compared.tried.map(({ newer }) => newer));
    expect(changed.best?.settings).toEqual(compared.best?.settings);
  });

  it("tells the newer half nothing of its last price: with it doubled, what owned the stock doubles and what didn't stays", () => {
    const doubled = compareSettings(daysOf(closes.map((close, day) => (day < LENGTH - 1 ? close : 2 * close))), algorithm, COST, startsOf(algorithm));
    const years = yearsOf(MEETING, LENGTH - 1);
    doubled.tried.forEach(({ settings, newer }, i) => {
      const owned = algorithm.wants(Float64Array.from(closes), settings)[LENGTH - 3];
      expect(became(newer, years) / became(compared.tried[i].newer, years)).toBeCloseTo(owned ? 2 : 1, 9);
    });
  });
});

describe("the best of the older half", () => {
  /** Up 1% a day, so what owns the stock for longer makes more. */
  const rising = daysOf(Array.from({ length: LENGTH }, (_, day) => 1.01 ** day));

  it("is found among two settings, the last one changing fastest", () => {
    const algorithm = told([setting("a", [1, 2]), setting("b", [3, 4, 5])], (day, { a, b }) => day < WARM_UP + 100 * a + (b === 4 ? 50 : 0));
    const { tried, best } = compareSettings(rising, algorithm, 0);
    expect(tried.map(({ settings }) => [settings.a, settings.b])).toEqual([[1, 3], [1, 4], [1, 5], [2, 3], [2, 4], [2, 5]]);
    expect(best).toBe(tried[4]);
  });

  it("is found with one setting, and the first of those that made the same", () => {
    const { tried, best } = compareSettings(rising, told([setting("a", [1, 2, 3])], (day, { a }) => day < WARM_UP + 100 * Math.min(a, 2)), 0);
    expect(tried[1].older).toBe(tried[2].older);
    expect(best).toBe(tried[1]);
  });

  it("isn't there when none of them ever bought", () => {
    const { tried, best } = compareSettings(days, told([setting("a", [1, 2])], () => false), COST);
    expect(tried).toEqual([{ settings: { a: 1 }, older: 0, newer: 0 }, { settings: { a: 2 }, older: 0, newer: 0 }]);
    expect(best).toBeUndefined();
  });
});

describe("placeOf", () => {
  it("counts from the most in the newer half, and gives equals the better place", () => {
    const tried: Tried[] = [0.02, 0.05, 0.02, -0.01, 0.03].map((newer, a) => ({ settings: { a }, older: 0, newer }));
    expect(tried.map((each) => placeOf(each, tried))).toEqual([3, 1, 3, 5, 2]);
  });
});

it("says a place as people do", () => {
  expect([1, 2, 3, 4, 10, 11, 12, 13, 19, 20, 21, 22, 23, 30, 101, 111].map(ordinal)).toEqual(
    ["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th", "19th", "20th", "21st", "22nd", "23rd", "30th", "101st", "111th"],
  );
});

describe("shade", () => {
  it("goes from the lowest return to the highest", () => {
    const parts = [-0.1, 0.05, 0.2].map((value) => Number(/(\d+)%/.exec(shade(value, -0.1, 0.2))![1]));
    expect(parts).toEqual([SHADES[0], (SHADES[0] + SHADES[1]) / 2, SHADES[1]]);
    expect(shade(0, 0, 0)).toContain(` ${SHADES[0]}%`);
  });

  it.each(["dark", "light"])("leaves text you can read, in the %s look", (look) => {
    const block = readFileSync("src/app/globals.css", "utf8").split(`[data-look="${look}"] {`)[1].split("}")[0];
    const channels = (name: string) => [0, 2, 4].map((at) => parseInt(block.split(`${name}: #`)[1].slice(at, at + 2), 16));
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const text = channels("--foreground");
    const under = channels("--background");
    for (const share of SHADES) {
      const [dark, light] = [luminance(text), luminance(text.map((channel, i) => (channel * share + under[i] * (100 - share)) / 100))].sort((a, b) => a - b);
      expect((light + 0.05) / (dark + 0.05), `${share}%`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
