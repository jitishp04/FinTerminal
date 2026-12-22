// How the portfolio has done since its first saved day, whatever was bought or sold on the way (time-weighted): each
// day's return is what the holdings of the evening before did. Pure: the server loads the saved days and Yahoo's closes.
import { rateSymbol, unitOf, type Portfolio } from "./portfolio";
import { latestAt } from "./risk";
import type { DailyClose, History } from "./types";

/** The portfolio as it stood at the end of a day it changed. */
export interface SavedDay {
  date: string;
  portfolio: Portfolio;
}

/** What to set the portfolio against. Both count dividends, as the portfolio's return does. */
export const MARKETS = [
  { name: "S&P 500", symbol: "^SP500TR" },
  // The index with dividends has no history at Yahoo. This fund of it reinvests them, for a fee of 0.1% a year.
  { name: "OMXS30", symbol: "XACT-OMXS30.ST" },
];

export interface Performance {
  base: string;
  /** The first saved day, then each weekday to the last full one. */
  dates: string[];
  /** The return since the first day at each date, as a fraction: 0.05 is 5%. */
  portfolio: number[];
  markets: { name: string; returns: number[] }[];
  /** Held on a day without a price, so not counted on it. */
  leftOut: string[];
  /** By symbol, the last day its price jumped so far that it can't be right. It counts as no move. */
  jumped: Record<string, string>;
  /** Yahoo didn't answer for these. */
  failed: string[];
}

/** `from`, then each weekday after it, to `until`. */
export function weekdays(from: string, until: string): string[] {
  const dates = [from];
  for (let day = Date.parse(from) + 86_400_000; day <= Date.parse(until); day += 86_400_000) {
    if (![0, 6].includes(new Date(day).getUTCDay())) dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}

/** `saved` is oldest first. `histories` has each symbol's closes, and those of the rates to the latest day's base currency. */
export function performanceOf(saved: SavedDay[], histories: ReadonlyMap<string, History>, until: string): Omit<Performance, "jumped" | "failed"> {
  const { base } = saved.at(-1)!.portfolio;
  const dates = weekdays(saved[0].date, until);
  const aligned = new Map<string, (DailyClose | null)[]>();
  const at = (symbol: string, i: number) => {
    if (!aligned.has(symbol)) aligned.set(symbol, latestAt(dates, histories.get(symbol)?.days ?? []));
    return aligned.get(symbol)![i];
  };
  const rate = (currency: string, i: number) => (currency === base ? 1 : at(rateSymbol(currency, base), i)?.close);

  /** What one share was worth in the base currency on date `i`, and with dividends counted, the next date's worth of it. */
  function share(symbol: string, i: number): { worth: number; next: number } | undefined {
    const [now, then] = [at(symbol, i), at(symbol, i + 1)];
    const quoted = histories.get(symbol)?.currency;
    if (!now || !then || !quoted) return undefined;
    const { currency, size } = unitOf(quoted);
    const [before, after] = [rate(currency, i), rate(currency, i + 1)];
    if (before === undefined || after === undefined) return undefined;
    const worth = now.close * size * before;
    return { worth, next: (worth * (then.adjClose / now.adjClose) * after) / before };
  }

  /** The latest day saved on or before `date`. */
  const asOf = (date: string) => saved.findLast((each) => each.date <= date)!;
  const leftOut = new Set<string>();
  const chain = (step: (i: number) => number) => {
    let level = 1;
    return [0, ...dates.slice(1).map((_, i) => (level *= 1 + step(i)) - 1)];
  };

  const portfolio = chain((i) => {
    // What was bought on a day counts from its close on.
    const held = asOf(previousDay(dates[i + 1]));
    const later = asOf(dates[i + 1]).portfolio;
    let [before, after] = [0, 0];
    const count = (name: string, amount: number, each: { worth: number; next: number } | undefined) => {
      if (!each) return void leftOut.add(name);
      before += amount * each.worth;
      after += amount * each.next;
    };
    for (const { symbol, shares, own } of held.portfolio.holdings) {
      const priced = share(symbol, i);
      if (priced || !own) {
        // Yahoo's closes are as if every split since had already been made, so the shares saved before one are too.
        const splits = (histories.get(symbol)?.splits ?? []).filter(({ date }) => date > held.date).reduce((all, { ratio }) => all * ratio, 1);
        count(symbol, shares * splits, priced);
        continue;
      }
      // Its price only moves when you give it a new one.
      const [was, is] = [rate(own.currency, i), rate(own.currency, i + 1)];
      const given = later.holdings.find((each) => each.symbol === symbol)?.own;
      const price = given?.currency === own.currency ? given.price : own.price;
      count(symbol, shares, was === undefined || is === undefined ? undefined : { worth: own.price * was, next: price * is });
    }
    for (const { currency, amount } of held.portfolio.cash) {
      const [was, is] = [rate(currency, i), rate(currency, i + 1)];
      count(`${currency} cash`, amount, was === undefined || is === undefined ? undefined : { worth: was, next: is });
    }
    return before > 0 ? after / before - 1 : 0;
  });

  const markets = MARKETS.filter(({ symbol }) => at(symbol, 0)).map(({ name, symbol }) => ({
    name,
    returns: chain((i) => {
      const each = share(symbol, i);
      return each ? each.next / each.worth - 1 : 0;
    }),
  }));
  return { base, dates, portfolio, markets, leftOut: [...leftOut] };
}

const previousDay = (date: string) => new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
