import { type Algorithm, endOf, hold, type Outcome, run, type Setting, type Settings, WARM_UP, yearly } from "./playground";
import type { DailyClose } from "./types";

/** One half of the days an algorithm could trade. */
export interface Half {
  /** Its first and last day. The halves share the day they meet on: the older one ends at its close, where the newer one starts. */
  from: string;
  to: string;
  /** What just holding made in it, as a return a year. */
  holding: number;
}

/** Some settings, and the return a year they made in each half, as fractions. */
export interface Tried {
  settings: Settings;
  older: number;
  newer: number;
}

export interface Compared {
  older: Half;
  newer: Half;
  /** Every mix of the settings' `tries`, with yours for the rest: the last setting changes from one to the next, the first one slowest. */
  tried: Tried[];
  /** What made the most in the older half, the first of them if some made the same. None if they all did. */
  best?: Tried;
}

const YEAR = 365.25 * 24 * 60 * 60 * 1000;

/** The settings that the table tries other values of. */
export const triedOf = ({ settings }: Algorithm) => settings.filter((setting): setting is Setting & { tries: number[] } => setting.tries !== undefined);

/** Yours for the settings it doesn't. */
export const keptOf = ({ settings }: Algorithm, yours: Settings): Settings => Object.fromEntries(settings.filter(({ tries }) => !tries).map(({ id }) => [id, yours[id]]));

const mixesOf = (algorithm: Algorithm, kept: Settings) =>
  triedOf(algorithm).reduce<Settings[]>((mixes, { id, tries }) => mixes.flatMap((mix) => tries.map((value) => ({ ...mix, [id]: value }))), [kept]);

/** Runs an algorithm with each mix of its settings, on the older half of the days it could trade and on the newer one. `days` holds at least `ENOUGH_DAYS`. */
export function compareSettings(days: DailyClose[], algorithm: Algorithm, cost: number, kept: Settings = {}): Compared {
  const closes = Float64Array.from(days, ({ adjClose }) => adjClose);
  const last = days.length - 1;
  const meeting = Math.floor((WARM_UP + last) / 2);
  // `run` skips a warm-up, so the newer half takes the one before the meeting day with it. It starts there in cash.
  const olderDays = [0, meeting + 1] as const;
  const newerDays = [meeting - WARM_UP, days.length] as const;
  const older = { from: days[WARM_UP].date, to: days[meeting].date };
  const newer = { from: older.to, to: days[last].date };
  const aYear = ({ from, to }: Pick<Half, "from" | "to">, outcome: Outcome) => yearly(endOf(outcome), (Date.parse(to) - Date.parse(from)) / YEAR);

  const tried = mixesOf(algorithm, kept).map((settings) => {
    const wants = algorithm.wants(closes, settings);
    const made = (half: Pick<Half, "from" | "to">, part: readonly [number, number]) => aYear(half, run(closes.subarray(...part), wants.subarray(...part), cost));
    return { settings, older: made(older, olderDays), newer: made(newer, newerDays) };
  });
  const most = Math.max(...tried.map((each) => each.older));
  return {
    older: { ...older, holding: aYear(older, hold(closes.subarray(...olderDays))) },
    newer: { ...newer, holding: aYear(newer, hold(closes.subarray(...newerDays))) },
    tried,
    best: tried.every((each) => each.older === most) ? undefined : tried.find((each) => each.older === most),
  };
}

/** Whether the halves are too short for a return a year to be taken at its word. */
export const shortHalves = ({ older: { from, to } }: Pick<Compared, "older">) => Date.parse(to) - Date.parse(from) < YEAR;

/** Where some settings came in the newer half, from 1. Those that made the same share the better place. */
export const placeOf = (one: Tried, tried: Tried[]) => 1 + tried.filter(({ newer }) => newer > one.newer).length;

/** `1st`, `2nd`, `11th`, `21st`. */
export function ordinal(place: number): string {
  const teen = place % 100 > 10 && place % 100 < 14;
  return `${place}${(!teen && ["", "st", "nd", "rd"][place % 10]) || "th"}`;
}

/** How much of a cell's colour is the text's own, in percent, from the lowest return to the highest. More, and the text can't be read. */
export const SHADES = [4, 34] as const;

/** A cell's colour, for CSS, by where its return is between the lowest and the highest shown. */
export function shade(value: number, lowest: number, highest: number): string {
  const [faint, strong] = SHADES;
  const part = highest > lowest ? (value - lowest) / (highest - lowest) : 0;
  return `color-mix(in srgb, var(--foreground) ${Math.round(faint + (strong - faint) * part)}%, var(--background))`;
}
