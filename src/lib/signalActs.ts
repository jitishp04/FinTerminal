// What each stock on the Signals tab asks of you now, by your rule and the trades you've logged: Buy, Sell, Hold or Wait,
// and at which close. It's the rule's answer and no advice, and you place every order yourself. Pure.
import { formatDay, formatDayOfYear } from "./format";
import { covers } from "./live";
import { closeAfter, isMarketOpen, NEW_YORK, nextMarketChange, STOCKHOLM } from "./market";
import { called, closesSay, nextSays, STANDS, type StockSignal, waitSays } from "./ruleSignals";
import { hasToFall, isInStockholm } from "./signalFinder";
import { breakEven } from "./signalTrades";

/** In the order worth reading. */
export const ACTS = ["Buy", "Sell", "Hold", "Wait"] as const;
export type Act = (typeof ACTS)[number];

/** Whose hours a stock keeps, where they're known here. */
const marketOf = (symbol: string) => (covers(symbol) ? NEW_YORK : isInStockholm(symbol) ? STOCKHOLM : undefined);

/** The close a signal is for: the one after its own. Undefined where the market's hours aren't known, so there it stands until a new close is in. */
function closeFor({ symbol, date }: StockSignal): Date | undefined {
  const market = marketOf(symbol);
  return market && closeAfter(market, date);
}

const hasPassed = (signal: StockSignal, now: Date) => {
  const close = closeFor(signal);
  return close !== undefined && close <= now;
};

/** Sell and Hold are for what you've logged. A buy is for one close: once that has passed, the rule has bought and you'd be late. */
export function actOf(signal: StockSignal, now: Date): Act {
  if (signal.mine) return signal.mine.sells ? "Sell" : "Hold";
  return signal.stands === "buys" && !hasPassed(signal, now) ? "Buy" : "Wait";
}

export const isDue = (signal: StockSignal, now: Date) => ["Buy", "Sell"].includes(actOf(signal, now));

/** What to act on first, then what you own, then the rest, the nearest to a buy first. */
export const byAct = (stocks: StockSignal[], now: Date) =>
  stocks.toSorted(
    (a, b) => ACTS.indexOf(actOf(a, now)) - ACTS.indexOf(actOf(b, now)) || (hasToFall(b) ?? -1) - (hasToFall(a) ?? -1) || STANDS.indexOf(a.stands) - STANDS.indexOf(b.stands) || (a.swings ?? 0) - (b.swings ?? 0),
  );

/** "15 Dec", or "15 Dec 2025" in another year. */
export const shortDay = (date: string, now: Date) => (date.startsWith(String(now.getFullYear())) ? formatDayOfYear(date) : formatDay(date));

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long" });

/** The market's next close, in this PC's time: "at the close today, 22:00", or "at the close on Monday, 22:00". */
function nextClose(symbol: string, now: Date): string {
  const market = marketOf(symbol);
  if (!market) return "at the next close";
  const change = nextMarketChange(market, now);
  const close = isMarketOpen(market, now) ? change : nextMarketChange(market, change);
  return `at the close ${close.toDateString() === now.toDateString() ? "today" : `on ${weekday.format(close)}`}, ${time.format(close)}`;
}

/** When to act, or what it's waiting for. The rule's own gain so far goes after it, where it owns the stock and you don't. */
export function whenSays(signal: StockSignal, now: Date): string {
  const { symbol, mine, stands, trade } = signal;
  if (mine && stands !== "old") return mine.sells ? nextClose(symbol, now) : nextSays({ ...signal, ...mine })!;
  if (stands === "buys") return hasPassed(signal, now) ? `the buy was for the close on ${formatDayOfYear(closeFor(signal)!.getTime())}` : nextClose(symbol, now);
  if (trade) return `the rule ${stands === "sells" ? "sells what it bought" : "bought"} ${shortDay(trade.bought, now)}`;
  return nextSays(signal) ?? waitSays(signal)!;
}

/**
 * The close that makes the rule sell, as it is now, and what a share has to be sold for to cover its costs: by what you
 * paid, or before you buy, by the last close for a buy that's due, and else by the price it's bought under. Neither where
 * no close can make it buy.
 */
export function sellPrices(signal: StockSignal, cost: number, now: Date): { sells?: number; even?: number } {
  const { mine, close, buysUnder, average } = signal;
  if (mine) return { sells: mine.sellsAt, even: breakEven(mine.price, cost) };
  const paid = actOf(signal, now) === "Buy" ? close : buysUnder;
  return paid === undefined ? {} : { sells: average, even: breakEven(paid, cost) };
}

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** More names than this in the heading are a count. */
const NAMED = 3;
/** Near enough to a buy to count there. */
const NEAR = 0.05;

/** The page's heading: "2 signals: buy Coca-Cola, sell McDonald's.", or how many are near one. */
export function headline(stocks: StockSignal[], now: Date): string {
  const due = stocks.filter((each) => isDue(each, now));
  const named = (act: Act) => {
    const those = due.filter((each) => actOf(each, now) === act);
    return those.length > 0 ? [`${act.toLowerCase()} ${due.length > NAMED ? those.length : list.format(those.map(called))}`] : [];
  };
  if (due.length > 0) return `${due.length} ${due.length === 1 ? "signal" : "signals"}: ${[...named("Buy"), ...named("Sell")].join(", ")}.`;
  const near = stocks.filter((each) => actOf(each, now) === "Wait" && (hasToFall(each) ?? -1) > -NEAR - 1e-9).length;
  return `No signals. ${near === 0 ? "No stock" : near} ${near < 2 ? "is" : "are"} within a ${100 * NEAR}% fall of a buy.`;
}

/** When the closes are from, and that a newer one isn't in yet. A day's close comes in once that day is over there. */
export function freshSays(stocks: StockSignal[], now: Date): string {
  const behind = stocks.filter((each) => each.stands !== "old" && hasPassed(each, now)).map((each) => closeFor(each)!.getTime());
  const says = closesSay(stocks);
  return behind.length > 0 ? `${says}. The one on ${formatDay(Math.max(...behind))} comes in overnight` : says;
}
