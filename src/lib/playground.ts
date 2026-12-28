import type { DailyClose } from "./types";

/** The days before an algorithm's first trade. The slowest one needs them, and all start together, holding too, so they can be compared. */
export const WARM_UP = 252;

/** Under two years of closes leave too little to try anything on. */
export const ENOUGH_DAYS = 2 * WARM_UP;

/** What each buy and each sale costs, as a fraction, until you change it. */
export const COST = 0.001;

/** The money a result is told in. */
export const START_MONEY = 10_000;

/** One thing about an algorithm you can change. */
export interface Setting {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  start: number;
  /** The values the table of other settings tries, from low to high. Without them, it keeps to yours. */
  tries?: number[];
  /** The value as its slider has it: "2.0 × its usual swing". */
  show: (value: number) => string;
  /** The value where there's little room, if that's shorter: "2.0 ×". */
  brief?: (value: number) => string;
  /** On or off, as 1 or 0, in place of a slider. */
  isSwitch?: boolean;
  /** For one that can be left out, where it's 0: what it's about, the two choices, and where its slider starts once it's in. */
  optional?: { about: string; out: string; in: string; from: number };
}

/** Each setting's value, by its id. */
export type Settings = Record<string, number>;

export interface Algorithm {
  id: string;
  name: string;
  /** What it does, in a few words. */
  line: string;
  /** Why it might work. */
  idea: string;
  settings: Setting[];
  /**
   * For each day, 1 where it wants to own the stock and 0 where it doesn't, going by the closes up to that day and no
   * later ones: what it wants after one day's close is done at the next day's.
   */
  wants: (closes: Float64Array, settings: Settings) => Uint8Array;
}

/** Whether a setting can have a value: one its slider stops at, or 0 where it can be left out. */
function takes({ min, max, step, optional }: Setting, value: unknown): value is number {
  if (typeof value !== "number") return false;
  const steps = (value - min) / step;
  return (optional !== undefined && value === 0) || (value >= min && value <= max && Math.abs(steps - Math.round(steps)) < 1e-6);
}

/** An algorithm's settings from what was saved, with `starts` in place of anything missing or no longer possible. */
export function readSettings({ settings }: Algorithm, saved: unknown, starts: Settings = {}): Settings {
  const known = (typeof saved === "object" && saved !== null ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(
    settings.map((setting) => {
      const value = known[setting.id];
      return [setting.id, takes(setting, value) ? value : (starts[setting.id] ?? setting.start)];
    }),
  );
}

export interface Outcome {
  /** What 1 had become at the close of each day, from the day `WARM_UP`, where it's 1. */
  money: Float64Array;
  /** The deepest it went below its highest until then, as a fraction: -0.4. */
  worstFall: number;
  /** The share of days it owned the stock. */
  invested: number;
}

/** What 1 becomes by following `wants`, all in or all out. It starts in cash, which earns nothing, or owning the stock, and each buy and each sale costs `cost`. */
export function run(closes: Float64Array, wants: Uint8Array, cost: number, owns = 0): Outcome {
  const money = new Float64Array(closes.length - WARM_UP);
  money[0] = 1;
  let now = 1;
  let highest = 1;
  let worstFall = 0;
  let owned = 0;
  for (let i = 1; i < money.length; i++) {
    const day = WARM_UP + i;
    if (owns) {
      now *= closes[day] / closes[day - 1];
      owned += 1;
    }
    if (wants[day - 1] !== owns) {
      now *= 1 - cost;
      owns = wants[day - 1];
    }
    money[i] = now;
    if (now > highest) highest = now;
    else worstFall = Math.min(worstFall, now / highest - 1);
  }
  return { money, worstFall, invested: owned / (money.length - 1) };
}

/** What 1 becomes by owning the stock all along. */
export const hold = (closes: Float64Array): Outcome => run(closes, new Uint8Array(closes.length).fill(1), 0, 1);

/** What 1 came to in the end. */
export const endOf = ({ money }: Outcome) => money[money.length - 1];

/** A return a year, as a fraction, from what 1 became over some years. */
export const yearly = (end: number, years: number) => end ** (1 / years) - 1;

export interface Trade {
  /** The days it bought and sold on, as places in the closes. Not sold: it still owns it. */
  bought: number;
  sold?: number;
  /** The gain after costs, as a fraction. Until it's sold, the gain so far. */
  gain: number;
}

/** Every buy and what became of it, the first one first. Multiplied together, they give what `run` ends with. */
export function tradesOf(closes: Float64Array, wants: Uint8Array, cost: number): Trade[] {
  const trades: Trade[] = [];
  let bought: number | undefined;
  for (let day = WARM_UP + 1; day < closes.length; day++) {
    if (wants[day - 1] && bought === undefined) {
      bought = day;
    } else if (!wants[day - 1] && bought !== undefined) {
      trades.push({ bought, sold: day, gain: (closes[day] / closes[bought]) * (1 - cost) ** 2 - 1 });
      bought = undefined;
    }
  }
  if (bought !== undefined) trades.push({ bought, gain: (closes[closes.length - 1] / closes[bought]) * (1 - cost) - 1 });
  return trades;
}

/** One algorithm tried on one stock: all that the page's views need. */
export interface Trial {
  symbol: string;
  currency?: string;
  days: DailyClose[];
  /** Each day's close, adjusted for dividends. */
  closes: Float64Array;
  algorithm: Algorithm;
  settings: Settings;
  cost: number;
  wants: Uint8Array;
  outcome: Outcome;
  holding: Outcome;
  /** Every trade, the first one first. */
  trades: Trade[];
  /** From the first day it could trade to the last. */
  years: number;
}

const YEAR = 365.25 * 24 * 60 * 60 * 1000;

/** `days` holds at least `ENOUGH_DAYS`, with no wrong prices left in it. */
export function tryOut(stock: Pick<Trial, "symbol" | "currency" | "days">, algorithm: Algorithm, settings: Settings, cost: number): Trial {
  const { days } = stock;
  const closes = Float64Array.from(days, ({ adjClose }) => adjClose);
  const wants = algorithm.wants(closes, settings);
  return {
    ...stock,
    closes,
    algorithm,
    settings,
    cost,
    wants,
    outcome: run(closes, wants, cost),
    holding: hold(closes),
    trades: tradesOf(closes, wants, cost),
    years: (Date.parse(days[days.length - 1].date) - Date.parse(days[WARM_UP].date)) / YEAR,
  };
}
