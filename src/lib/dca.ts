// DCA: a buy zone for each month, a multiple of your normal amount, and how following them did against plain monthly DCA.
// Each month is graded only on what was known at its last close. Past results only: nothing here predicts.
import { formatPercent, formatPrice } from "./format";
import type { DailyClose, Dividend } from "./types";

/** The kinds of security DCA grades. */
export const DCA_TYPES = new Set(["EQUITY", "ETF", "MUTUALFUND", "INDEX"]);
/** The lengths, in years, of the windows the zones are tested over. */
export const WINDOW_YEARS = [1, 3, 5, 10];

export type ZoneId = "4X" | "3X" | "2X" | "1X" | "LIGHT_TRIM" | "STRONG_TRIM";

/** Each zone's name and its multiple of the baseline amount. A trim buys nothing. */
export const ZONES: Record<ZoneId, { label: string; multiple: number }> = {
  "4X": { label: "4X Extreme buy", multiple: 4 },
  "3X": { label: "3X Strong buy", multiple: 3 },
  "2X": { label: "2X Buy", multiple: 2 },
  "1X": { label: "1X Add", multiple: 1 },
  LIGHT_TRIM: { label: "Light trim", multiple: 0 },
  STRONG_TRIM: { label: "Strong trim", multiple: 0 },
};

/** The trading days that count toward the 52-week high. */
const YEAR_DAYS = 252;
const AVERAGE_MONTHS = 10;
/** Earlier month-ends a month is compared against before it's graded. */
export const GRADE_AFTER = 36;

export interface MonthVerdict {
  /** "2026-11". */
  month: string;
  /** The month's last trading day in the data. */
  date: string;
  /** That day's place in the days. */
  index: number;
  close: number;
  /** How far the close is below the highest close of the last 252 trading days, as a fraction. */
  drawdown: number;
  /** How far the close is above the average of the last 10 month-end closes, as a fraction. From the 10th month. */
  premium?: number;
  /** The share of earlier month-ends with a shallower drawdown. Once graded. */
  drawdownRank?: number;
  /** The share of earlier month-ends with a smaller premium. Once graded. */
  premiumRank?: number;
  zone: ZoneId;
  /** Whether there were enough earlier month-ends to grade it. Until then it's 1X. */
  graded: boolean;
  /** Below a falling 10-month average: a caution, not a zone. */
  falling: boolean;
}

const share = (fraction: number) => `${formatPrice(100 * fraction, 0)}%`;

/** Why a month got its zone, in a sentence. `since` is the year its comparisons start from. */
export function verdictReason({ zone, graded, drawdown, drawdownRank, premium, premiumRank }: MonthVerdict, since: string | undefined): string {
  const multiple = ZONES[zone].multiple;
  if (!graded) return `Not enough history to grade: it takes ${GRADE_AFTER + 10} months of closes, so the plan buys 1X until then.`;
  if (multiple >= 2) return `${share(drawdown)} below its 52-week high: deeper than ${share(drawdownRank!)} of its month-ends since ${since}.`;
  if (multiple === 0) {
    return `${share(premium!)} above its 10-month average: higher than ${share(premiumRank!)} of its month-ends since ${since}. The backtest buys nothing in a trim month.`;
  }
  return `${share(drawdown)} below its 52-week high and ${formatPercent(100 * (premium ?? 0)).replace(/\.\d+%/, "%")} against its 10-month average: neither unusual for it.`;
}

/** The year the comparisons start from, for `verdictReason`. */
export const comparedSince = (verdicts: MonthVerdict[]) => verdicts.find(({ premium }) => premium !== undefined)?.month.slice(0, 4);

/** The share of `past` below `value`. */
export function rankAmong(value: number, past: number[]): number {
  if (past.length === 0) return 0;
  return past.filter((earlier) => earlier < value).length / past.length;
}

/** The share of its earlier drawdowns a month's has to be deeper than for each buy zone, the deepest first. */
const BUY_RANKS = [
  ["4X", 0.95],
  ["3X", 0.85],
  ["2X", 0.7],
] as const;

/** The zone for a month's ranks. A drawdown deep enough for a buy zone comes first. */
export function zoneFor(drawdownRank: number, premiumRank: number): ZoneId {
  const buy = BUY_RANKS.find(([, rank]) => drawdownRank >= rank);
  if (buy) return buy[0];
  if (premiumRank >= 0.95) return "STRONG_TRIM";
  if (premiumRank >= 0.85) return "LIGHT_TRIM";
  return "1X";
}

/** The last trading day of each month, in order, as places in `days`. */
function monthEnds(days: DailyClose[]): number[] {
  const ends: number[] = [];
  days.forEach((day, i) => {
    if (i === days.length - 1 || days[i + 1].date.slice(0, 7) !== day.date.slice(0, 7)) ends.push(i);
  });
  return ends;
}

/** Each month's verdict, from its last close and only what came before it. */
export function gradeMonths(days: DailyClose[]): MonthVerdict[] {
  const ends = monthEnds(days);
  const closes = ends.map((i) => days[i].close);
  const averages = closes.map((_, m) =>
    m < AVERAGE_MONTHS - 1 ? undefined : closes.slice(m - AVERAGE_MONTHS + 1, m + 1).reduce((a, b) => a + b) / AVERAGE_MONTHS,
  );
  const pastDrawdowns: number[] = [];
  const pastPremiums: number[] = [];

  return ends.map((index, m) => {
    const close = closes[m];
    let high = 0;
    for (let i = Math.max(0, index - YEAR_DAYS + 1); i <= index; i++) high = Math.max(high, days[i].close);
    const drawdown = 1 - close / high;
    const average = averages[m];
    const premium = average === undefined ? undefined : close / average - 1;
    const previous = averages[m - 1];
    const falling = average !== undefined && previous !== undefined && average < previous && close < average;

    const graded = premium !== undefined && pastDrawdowns.length >= GRADE_AFTER;
    const verdict: MonthVerdict = { month: days[index].date.slice(0, 7), date: days[index].date, index, close, drawdown, zone: "1X", graded, falling };
    if (premium !== undefined) verdict.premium = premium;
    if (graded) {
      verdict.drawdownRank = rankAmong(drawdown, pastDrawdowns);
      verdict.premiumRank = rankAmong(premium, pastPremiums);
      verdict.zone = zoneFor(verdict.drawdownRank, verdict.premiumRank);
    }
    // Only months with both measures are compared against, so each rank has the same months behind it.
    if (premium !== undefined) {
      pastDrawdowns.push(drawdown);
      pastPremiums.push(premium);
    }
    return verdict;
  });
}

/** A buy zone, and the price under which this month is in it. */
export interface BuyLevel {
  zone: ZoneId;
  under: number;
}

/** The prices where the last month turns 2X, 3X and 4X, the highest first: its 52-week high, less the drawdown each takes. None before it can be graded. */
export function buyLevels(verdicts: MonthVerdict[]): BuyLevel[] {
  const latest = verdicts.at(-1);
  if (!latest?.graded) return [];
  const high = latest.close / (1 - latest.drawdown);
  const past = verdicts
    .slice(0, -1)
    .flatMap(({ premium, drawdown }) => (premium === undefined ? [] : [drawdown]))
    .sort((a, b) => a - b);
  // Deeper than the one that makes up the share. The hair keeps 0.7 of 30 at 21.
  return BUY_RANKS.map(([zone, rank]) => ({ zone, under: high * (1 - past[Math.ceil(rank * past.length - 1e-9) - 1]) })).reverse();
}

export interface PlanResult {
  /** Buys that put money in. */
  buys: number;
  invested: number;
  shares: number;
  /** The shares at the last close, plus any dividends kept as cash. */
  value: number;
  /** Money put in per share owned. */
  averageCost: number;
  /** Money-weighted return a year, in %. */
  xirr?: number;
}

export interface Backtest {
  /** The first buy's day, and the day the plans are valued at. */
  from: string;
  end: string;
  /** Buying each graded month's multiple of the baseline. */
  zoned: PlanResult;
  /** The same money in equal amounts, over the same months. */
  plain: PlanResult;
}

interface Buy {
  /** The day bought on, at its close. */
  day: number;
  amount: number;
}

/** What a share bought at one day's close is worth at another's. Kept dividends are paid on the ex-dates in between. */
function valuer(days: DailyClose[], dividends: Dividend[], reinvest: boolean) {
  const price = days.map((day) => (reinvest ? day.adjClose : day.close));
  const paid: number[] = [];
  let total = 0;
  let next = 0;
  for (const day of days) {
    for (; next < dividends.length && dividends[next].date <= day.date; next++) total += dividends[next].amount;
    paid.push(total);
  }
  return {
    price,
    worth: (bought: number, at: number) => price[at] + (reinvest ? 0 : paid[at] - paid[bought]),
  };
}

function run(buys: Buy[], end: number, days: DailyClose[], { price, worth }: ReturnType<typeof valuer>, withReturn: boolean): PlanResult {
  let invested = 0;
  let shares = 0;
  let value = 0;
  const flows: Flow[] = [];
  for (const { day, amount } of buys) {
    if (amount <= 0) continue;
    const bought = amount / price[day];
    invested += amount;
    shares += bought;
    value += bought * worth(day, end);
    if (withReturn) flows.push({ date: days[day].date, amount: -amount });
  }
  const result: PlanResult = { buys: flows.length || buys.filter((buy) => buy.amount > 0).length, invested, shares, value, averageCost: invested / shares };
  if (withReturn && flows.length > 0) {
    const rate = xirr([...flows, { date: days[end].date, amount: value }]);
    if (rate !== undefined) result.xirr = rate;
  }
  return result;
}

/** The buys for graded months that have a trading day after them, each the zone's multiple of `baseline`. */
function zonedBuys(verdicts: MonthVerdict[], days: DailyClose[], baseline: number): Buy[] {
  return verdicts
    .filter((verdict) => verdict.graded && verdict.index + 1 < days.length)
    .map((verdict) => ({ day: verdict.index + 1, amount: ZONES[verdict.zone].multiple * baseline }));
}

/** The same total in equal amounts on the same days. */
const evenly = (buys: Buy[]): Buy[] => {
  const total = buys.reduce((sum, buy) => sum + buy.amount, 0);
  return buys.map(({ day }) => ({ day, amount: total / buys.length }));
};

/**
 * Following the zones from the first graded month, each verdict acted on at the next trading day's close,
 * against the same money spread evenly over the same months. Both are valued at the last close.
 * Undefined when the zones buy nothing.
 */
export function backtest(days: DailyClose[], dividends: Dividend[], verdicts: MonthVerdict[], baseline: number, reinvest: boolean): Backtest | undefined {
  const buys = zonedBuys(verdicts, days, baseline);
  if (!buys.some((buy) => buy.amount > 0)) return undefined;
  const end = days.length - 1;
  const prices = valuer(days, dividends, reinvest);
  return {
    from: days[buys[0].day].date,
    end: days[end].date,
    zoned: run(buys, end, days, prices, true),
    plain: run(evenly(buys), end, days, prices, true),
  };
}

export interface WindowResult {
  years: number;
  /** Windows of that many years in the graded history. */
  windows: number;
  /** Those in which following the zones ended with more than plain DCA. */
  ahead: number;
}

/**
 * For each length in years, every window of that many graded months: did following the zones end with more than
 * the same money spread evenly? Each is valued at the end of the month after it, when its last buy has been made.
 */
export function windowStats(days: DailyClose[], dividends: Dividend[], verdicts: MonthVerdict[], reinvest: boolean, lengths: number[]): WindowResult[] {
  // The last graded month can't buy, as no day follows it, but it can be the month a window is valued at.
  const graded = verdicts.filter((verdict) => verdict.graded);
  const buys = graded.map((verdict) => ({ day: verdict.index + 1, amount: ZONES[verdict.zone].multiple }));
  const prices = valuer(days, dividends, reinvest);
  return lengths.map((years) => {
    const months = 12 * years;
    let windows = 0;
    let ahead = 0;
    for (let start = 0; start + months < graded.length; start++) {
      const window = buys.slice(start, start + months);
      if (!window.some((buy) => buy.amount > 0)) continue;
      const end = graded[start + months].index;
      windows += 1;
      const zoned = run(window, end, days, prices, false).value;
      const plain = run(evenly(window), end, days, prices, false).value;
      // A hair's difference is the same result, not a win.
      if (zoned > plain * (1 + 1e-9)) ahead += 1;
    }
    return { years, windows, ahead };
  });
}

/** How many graded months fell in each zone, and how long a run of 2X to 4X months lasted on average. */
export function zoneStats(verdicts: MonthVerdict[]): { graded: number; counts: Record<ZoneId, number>; averageBuyRun?: number } {
  const counts: Record<ZoneId, number> = { "4X": 0, "3X": 0, "2X": 0, "1X": 0, LIGHT_TRIM: 0, STRONG_TRIM: 0 };
  const runs: number[] = [];
  let run = 0;
  const graded = verdicts.filter((verdict) => verdict.graded);
  for (const { zone } of graded) {
    counts[zone] += 1;
    if (ZONES[zone].multiple >= 2) run += 1;
    else if (run > 0) {
      runs.push(run);
      run = 0;
    }
  }
  if (run > 0) runs.push(run);
  return {
    graded: graded.length,
    counts,
    ...(runs.length > 0 && { averageBuyRun: runs.reduce((a, b) => a + b) / runs.length }),
  };
}

export interface Flow {
  date: string;
  /** Money in is negative, money out positive. */
  amount: number;
}

const DAY_MS = 864e5;

/**
 * The yearly rate, in %, at which the money put in would grow to the end value, counting days
 * apart over 365 as a spreadsheet's XIRR does. `flows` are buys (negative) and then the end value.
 * Undefined when there's no such rate, as when everything happens on one day.
 */
export function xirr(flows: Flow[]): number | undefined {
  const end = Date.parse(flows[flows.length - 1].date);
  const years = flows.map((flow) => (end - Date.parse(flow.date)) / DAY_MS / 365);
  // Everything's worth at the end at a growth of e^u a year. It falls as u rises, so there's one root.
  const worth = (u: number) => flows.reduce((sum, flow, i) => sum + flow.amount * Math.exp(years[i] * u), 0);

  let low = -20;
  let high = 20;
  if (!(worth(low) > 0 && worth(high) < 0)) return undefined;
  // Halving the bracket every step. Newton's method creeps over decades of steep growth, where the curve is a wall.
  while (high - low > 1e-13) {
    const middle = (low + high) / 2;
    if (worth(middle) > 0) low = middle;
    else high = middle;
  }
  return 100 * (Math.exp((low + high) / 2) - 1);
}
