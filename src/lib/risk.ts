// How much a portfolio could fall: today's weights held over the past five years, on weekly returns in its own
// currency. Weekly, as Stockholm and New York close at different times, so on daily returns shares would look less
// alike than they are. Pure, so PORT runs it on live weights.
import { localDate } from "./changes";
import { rateSymbol, type ValuedPortfolio } from "./portfolio";
import type { DailyClose, PriceWeeks } from "./types";

const DAY = 86_400_000;
/** The weeks of prices looked at, one more than the returns they give: five years. */
const WEEKS = 261;
/** The returns a holding needs before its figures mean something: a year's. */
export const ENOUGH = 52;
/** The fall in the S&P 500 the estimate is for. */
export const MARKET_FALL = 0.2;

/** The Fridays of the last five years, oldest first, as "2026-12-18". The last is before today, whose own close isn't in yet. */
export function weekEnds(now: Date): string[] {
  const today = Date.parse(localDate(now));
  const back = (new Date(today).getUTCDay() + 2) % 7 || 7;
  return Array.from({ length: WEEKS }, (_, i) => new Date(today - (back + 7 * (WEEKS - 1 - i)) * DAY).toISOString().slice(0, 10));
}

/** A price that moves this many times over in a day is likelier wrong than real. */
const JUMP = 5;

/**
 * The closes with every such jump taken out, by moving the ones before it to the level after it, and the days they were
 * on. Yahoo has days in the wrong currency for some funds in Stockholm: 54 dollars one day and 520 kronor the next.
 */
export function steady(days: DailyClose[]): { days: DailyClose[]; jumps: string[] } {
  const jumps: string[] = [];
  let level = 1;
  const moved = days.toReversed().map((day, i, latestFirst) => {
    const after = latestFirst[i - 1];
    if (after && (after.close > JUMP * day.close || after.close < day.close / JUMP)) {
      jumps.unshift(after.date);
      level *= after.close / day.close;
    }
    return level === 1 ? day : { ...day, close: day.close * level, adjClose: day.adjClose * level };
  });
  return { days: moved.reverse(), jumps };
}

/** The latest close on or before each date, or null before the first. A closed market's stands from the day before. */
export function latestAt(dates: string[], days: DailyClose[]): (DailyClose | null)[] {
  let next = 0;
  let latest: DailyClose | null = null;
  return dates.map((date) => {
    while (next < days.length && days[next].date <= date) latest = days[next++];
    return latest;
  });
}

/** The latest close at each week's end, dividends counted. */
export const closesAt = (weeks: string[], days: DailyClose[]) => latestAt(weeks, days).map((day) => day && day.adjClose);

type Returns = (number | undefined)[];

const returnsOf = (closes: (number | null)[]): Returns =>
  closes.slice(1).map((close, i) => {
    const before = closes[i];
    return close === null || before === null ? undefined : close / before - 1;
  });

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** How two series vary together over the weeks both have, or undefined under a year of them. */
function together(a: Returns, b: Returns) {
  const both = a.flatMap((x, i) => (x === undefined || b[i] === undefined ? [] : [[x, b[i]] as const]));
  if (both.length < ENOUGH) return undefined;
  const [meanA, meanB] = [mean(both.map(([x]) => x)), mean(both.map(([, y]) => y))];
  const sum = (of: (x: number, y: number) => number) => both.reduce((all, [x, y]) => all + of(x - meanA, y - meanB), 0) / (both.length - 1);
  return { covariance: sum((x, y) => x * y), varianceA: sum((x) => x * x), varianceB: sum((_, y) => y * y) };
}

/** How far a year's result typically lands from its average: weekly swings, scaled up to a year. */
function swing(returns: Returns): number | undefined {
  const own = together(returns, returns);
  return own && Math.sqrt(own.varianceA * 52);
}

export interface Fall {
  /** 0.25 is a quarter lost. */
  size: number;
  /** The week's end it was highest before, and the one it was lowest at. */
  from: string;
  to: string;
  /** The week's end it was back at its old height, if it is. */
  back?: string;
}

/** The largest fall from a high, or undefined if it never fell. `weeks` has one more than `returns`: where they start from. */
export function worstFall(weeks: string[], returns: number[]): Fall | undefined {
  let [level, high, highAt] = [1, 1, 0];
  let worst: { size: number; from: number; to: number; back?: number } | undefined;
  returns.forEach((each, i) => {
    level *= 1 + each;
    // A hair under the old high is rounding.
    if (level >= high * (1 - 1e-12)) {
      if (worst && worst.back === undefined) worst.back = i + 1;
      [high, highAt] = [level, i + 1];
    } else if (1 - level / high > (worst?.size ?? 0)) worst = { size: 1 - level / high, from: highAt, to: i + 1 };
  });
  return worst && { size: worst.size, from: weeks[worst.from], to: weeks[worst.to], ...(worst.back !== undefined && { back: weeks[worst.back] }) };
}

/** Something held: a symbol, or a foreign currency's rate for cash in it, and its share of the portfolio. */
export interface Held {
  symbol: string;
  weight: number;
}

/** What of a portfolio can move, and the share that can't: cash in its own currency. What has no value is left out. */
export function heldIn({ holdings, cash }: ValuedPortfolio, base: string): { held: Held[]; cash: number } {
  const weighed = [...holdings, ...cash.map((each) => ({ ...each, symbol: rateSymbol(each.currency, base) }))];
  const still = rateSymbol(base, base);
  return {
    held: weighed.flatMap(({ symbol, weight }) => (weight === undefined || symbol === still ? [] : [{ symbol, weight }])),
    cash: cash.find(({ currency }) => currency === base)?.weight ?? 0,
  };
}

export interface HoldingRisk extends Held {
  volatility: number;
  /** What it moved, on average, for each 1% the S&P 500 did: 1.5 is 1.5%. */
  beta: number;
  /** The weekly returns it has. */
  weeks: number;
}

export interface Risk {
  /** The share of the portfolio with a year of prices, cash in the base currency included. Every figure is about this part. */
  covered: number;
  leftOut: Held[];
  /** The end of the first and last weeks looked at. */
  from: string;
  to: string;
  volatility: number;
  worst?: Fall;
  /** The S&P 500's, in the base currency, to compare with. */
  market: { volatility?: number; worst?: Fall };
  /** What a 20% fall in the S&P 500 would do, going by how each holding has moved with it: -0.25 is a quarter lost. */
  marketFall: number;
  /** Heaviest first. */
  holdings: HoldingRisk[];
  /** Every two holdings with a year in common, most alike first: 1 is always together, 0 unrelated, -1 always opposite. */
  pairs: { a: string; b: string; correlation: number }[];
}

/**
 * Each week, what today's weights of whatever had a price that week returned, with `cash` that never moves. The weeks
 * before the `first` of them has one are left out.
 */
function heldReturns(parts: { weight: number; returns: Returns }[], cash: number): { first: number; returns: number[] } {
  const first = Math.min(...parts.map(({ returns }) => returns.findIndex((each) => each !== undefined)));
  const invested = parts.reduce((sum, { weight }) => sum + weight, 0);
  const returns = parts[0].returns.slice(first).map((_, i) => {
    let [moved, listed] = [0, 0];
    for (const { weight, returns: own } of parts) {
      const each = own[first + i];
      if (each === undefined) continue;
      moved += weight * each;
      listed += weight;
    }
    return ((moved / listed) * invested) / (cash + invested);
  });
  return { first, returns };
}

/** The weeks in three months. */
const QUARTER = 13;

/** Returns since the first of `dates`, a week's end each, as fractions. */
export interface RecentReturns {
  dates: string[];
  portfolio: number[];
  market: number[];
  /** What has no price in all that time, so isn't in it. */
  leftOut: string[];
}

/**
 * How `held` and `cash` as they are today did over the last three months, beside the S&P 500 in the same currency. That
 * isn't the portfolio's own return: some of it may be newer. Undefined when nothing held has a price then.
 */
export function recentReturns(held: Held[], cash: number, { weeks, closes, marketInBase }: Pick<PriceWeeks, "weeks" | "closes" | "marketInBase">): RecentReturns | undefined {
  const lately = (all: (number | null)[] | undefined) => returnsOf((all ?? weeks.map(() => null)).slice(-QUARTER - 1));
  const all = held.map(({ symbol, weight }) => ({ symbol, weight, returns: lately(closes[symbol]) }));
  const priced = all.filter(({ returns }) => returns.some((each) => each !== undefined));
  if (priced.length === 0) return undefined;
  const { first, returns } = heldReturns(priced, cash);
  const since = (each: number[]) => {
    let level = 1;
    return [0, ...each.map((moved) => (level *= 1 + moved) - 1)];
  };
  return {
    dates: weeks.slice(-QUARTER - 1).slice(first),
    portfolio: since(returns),
    market: since(lately(marketInBase).slice(first).map((each) => each ?? 0)),
    leftOut: all.filter((each) => !priced.includes(each)).map(({ symbol }) => symbol),
  };
}

/**
 * The risk of holding `held` and `cash`, a share of the portfolio in the base currency, which never moves. Undefined when
 * nothing held has a year of prices. In weeks before a holding was listed, the others stand in for it.
 */
export function riskOf(held: Held[], cash: number, { weeks, closes, market, marketInBase }: PriceWeeks): Risk | undefined {
  const all = held.map((each) => ({ ...each, returns: returnsOf(closes[each.symbol] ?? weeks.map(() => null)) }));
  const marketReturns = returnsOf(market);
  const measured = all
    .flatMap(({ symbol, weight, returns }) => {
      const shared = together(returns, marketReturns);
      return shared ? [{ symbol, weight, returns, volatility: Math.sqrt(shared.varianceA * 52), beta: shared.covariance / shared.varianceB, weeks: returns.filter((each) => each !== undefined).length }] : [];
    })
    .sort((a, b) => b.weight - a.weight);
  if (measured.length === 0) return undefined;
  const invested = measured.reduce((sum, { weight }) => sum + weight, 0);
  const covered = cash + invested;

  const { first, returns: portfolio } = heldReturns(measured, cash);

  const pairs = measured.flatMap((a, i) =>
    measured.slice(i + 1).flatMap((b) => {
      const shared = together(a.returns, b.returns);
      return shared && shared.varianceA > 0 && shared.varianceB > 0 ? [{ a: a.symbol, b: b.symbol, correlation: shared.covariance / Math.sqrt(shared.varianceA * shared.varianceB) }] : [];
    }),
  );
  const marketPart = returnsOf(marketInBase).slice(first);
  const worst = worstFall(weeks.slice(first), portfolio);
  const marketWorst = worstFall(weeks.slice(first), marketPart.map((each) => each ?? 0));
  return {
    covered,
    leftOut: all.filter(({ symbol }) => !measured.some((each) => each.symbol === symbol)).map(({ symbol, weight }) => ({ symbol, weight })),
    from: weeks[first],
    to: weeks.at(-1)!,
    volatility: swing(portfolio)!,
    ...(worst && { worst }),
    market: { volatility: swing(marketPart), ...(marketWorst && { worst: marketWorst }) },
    marketFall: (-MARKET_FALL * measured.reduce((sum, { weight, beta }) => sum + weight * beta, 0)) / covered,
    holdings: measured.map(({ symbol, weight, volatility, beta, weeks: count }) => ({ symbol, weight, volatility, beta, weeks: count })),
    pairs: pairs.sort((a, b) => b.correlation - a.correlation),
  };
}
