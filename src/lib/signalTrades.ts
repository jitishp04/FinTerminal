// The trades you log on the Signals tab, each placed by you with your broker: what's logged, where the rule is on one you
// still own, and how those you finished did. Pure.
import { type PastTrade, recordOf } from "./pastTrades";
import { readAmount } from "./portfolio";
import { lastOf, type Mine, type SignalList } from "./ruleSignals";
import { readPercent } from "./targets";
import type { DailyClose, History } from "./types";

export interface LoggedTrade {
  symbol: string;
  name?: string;
  /** The day you bought, and what you paid for a share, in the currency it's quoted in. */
  bought: string;
  price: number;
  /** What the buy cost, as a fraction, and the sale the same again. */
  cost: number;
  /** The day you sold, and what you got for a share. Neither while you own it. */
  sold?: string;
  soldFor?: number;
}

export type Logged = { ok: true; trades: LoggedTrade[] } | { ok: false; error: string };

/** More than any broker takes: a mistake. */
export const MOST_COST = 0.1;

/** What's typed about a buy or a sale. */
export interface Typed {
  date: string;
  price: string;
}

export const isOpen = ({ sold }: LoggedTrade) => sold === undefined;

/** What a date or a price is refused for, or the price as a number. */
function readTyped({ date, price }: Typed, today: string): { ok: true; value: number } | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Choose the day." };
  if (date > today) return { ok: false, error: "That day hasn't come yet." };
  return readAmount(price, "the price");
}

/** Logs a buy. Its cost is typed as a percentage: "0.50". */
export function logBuy(trades: LoggedTrade[], { symbol, name }: Pick<LoggedTrade, "symbol" | "name">, typed: Typed & { cost: string }, today: string): Logged {
  if (trades.some((each) => isOpen(each) && each.symbol === symbol)) return { ok: false, error: `You've logged ${symbol} already. Log its sale first.` };
  const price = readTyped(typed, today);
  if (!price.ok) return price;
  const cost = readPercent(typed.cost);
  if (cost === undefined || !(cost <= MOST_COST)) return { ok: false, error: `Type the cost as a percentage from 0 to ${100 * MOST_COST}, such as 0.5.` };
  return { ok: true, trades: [...trades, { symbol, ...(name && { name }), bought: typed.date, price: price.value, cost }] };
}

/** Logs the sale of one you own. `price` is what you paid as shares are now, after any split. */
export function logSale(trades: LoggedTrade[], symbol: string, typed: Typed, today: string, price?: number): Logged {
  const at = trades.findIndex((each) => isOpen(each) && each.symbol === symbol);
  if (at < 0) return { ok: false, error: `There's no ${symbol} in your log to sell.` };
  const soldFor = readTyped(typed, today);
  if (!soldFor.ok) return soldFor;
  if (typed.date < trades[at].bought) return { ok: false, error: "That's before you bought it." };
  return { ok: true, trades: trades.with(at, { ...trades[at], ...(price !== undefined && { price }), sold: typed.date, soldFor: soldFor.value }) };
}

/** The same as the rule's own, where a price at its average is a hair off. */
const HAIR = 1e-9;

/**
 * Where the rule is on a stock you own. It sells as if it had bought on your day: from a close back at the average, or
 * after so many days. Once one has made it sell, that stands until you log the sale, whatever the price does next.
 */
export function readMine({ days, splits = [] }: Pick<History, "days" | "splits">, { bought, price, cost }: LoggedTrade, { rule }: Pick<SignalList, "rule">): Mine {
  const closes = Float64Array.from(days, ({ adjClose }) => adjClose);
  const last = days.length - 1;
  const at = days.findIndex(({ date }) => date >= bought);
  const first = at < 0 ? days.length : at;
  // The closes are as if every split had always been made, and what you paid isn't.
  const paid = splits.reduce((so, { date, ratio }) => (date > bought ? so / ratio : so), price);

  const isBack = (day: number) => day >= rule.days - 1 && closes[day] >= lastOf(closes.subarray(0, day + 1), rule.days).average * (1 - HAIR);
  const isDone = (day: number) => rule.limit > 0 && day >= first - 1 + rule.limit;
  let day = first;
  while (day <= last && !isBack(day) && !isDone(day)) day++;

  const mine = { bought, price: paid, ...(first <= last && { gain: (days[last].close / paid) * (1 - cost) - 1 }) };
  if (day <= last) return { ...mine, sells: days[day].date };
  const sellsIn = rule.limit > 0 ? first + rule.limit - last : undefined;
  // Two days before, the next close makes it sell whatever it is.
  return { ...mine, ...(sellsIn !== 2 && { sellsAt: (lastOf(closes, rule.days - 1).average * days[last].close) / closes[last] }), ...(sellsIn !== undefined && { sellsIn }) };
}

/** What a share has to be sold for to cover what buying and selling cost. */
export const breakEven = (price: number, cost: number) => price / (1 - cost) ** 2;

/** A trade you finished. */
export interface Finished {
  trade: LoggedTrade;
  /** What it made after costs, as a fraction. */
  gain: number;
  /** What the S&P 500 did over the same days. */
  index?: number;
}

/** The last close on each of these days, or before it where there was none yet. */
export function closesOn(dates: string[], days: DailyClose[]): Record<string, number> {
  return Object.fromEntries(
    [...new Set(dates)].flatMap((date) => {
      const day = days.findLast((each) => each.date <= date);
      return day ? [[date, day.close]] : [];
    }),
  );
}

/** The trades you finished, the latest sale first. `index` is the S&P 500 on their days, from `closesOn`. */
export function finishedOf(trades: LoggedTrade[], index: Record<string, number> = {}): Finished[] {
  return trades
    .flatMap((trade) => {
      const { bought, price, cost, sold, soldFor } = trade;
      if (sold === undefined || soldFor === undefined) return [];
      const [from, to] = [index[bought], index[sold]];
      return [{ trade, gain: (soldFor / price) * (1 - cost) ** 2 - 1, ...(from && to && { index: to / from - 1 }) }];
    })
    .reverse()
    .sort((a, b) => (a.trade.sold! < b.trade.sold! ? 1 : a.trade.sold! > b.trade.sold! ? -1 : 0));
}

/** How they did together beside the S&P 500, and whether that could be luck. Undefined until its closes are in. */
export function myRecord(finished: Finished[]) {
  const beside = finished.flatMap(({ trade, gain, index }): PastTrade[] => (index === undefined ? [] : [{ month: trade.bought.slice(0, 7), gain, over: gain - index }]));
  return beside.length < finished.length ? undefined : recordOf(beside);
}
