// The trades you log on the Signals tab, each placed by you with your broker: what's logged, and where the rule is on one
// you still own. Pure.
import { readAmount } from "./portfolio";
import { lastOf, type Mine, type SignalList } from "./ruleSignals";
import type { History } from "./types";

export interface LoggedTrade {
  symbol: string;
  name?: string;
  /** The day you bought, and what you paid for a share, in the currency it's quoted in. */
  bought: string;
  price: number;
  /** What each buy and each sale cost by the setting then, as a fraction. */
  cost: number;
  /** The day you sold, and what you got for a share. Neither while you own it. */
  sold?: string;
  soldFor?: number;
}

export type Logged = { ok: true; trades: LoggedTrade[] } | { ok: false; error: string };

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

/** Logs a buy. */
export function logBuy(trades: LoggedTrade[], { symbol, name }: Pick<LoggedTrade, "symbol" | "name">, typed: Typed, cost: number, today: string): Logged {
  if (trades.some((each) => isOpen(each) && each.symbol === symbol)) return { ok: false, error: `You've logged ${symbol} already. Log its sale first.` };
  const price = readTyped(typed, today);
  if (!price.ok) return price;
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
