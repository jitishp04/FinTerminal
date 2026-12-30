// The Signals tab: your mean reversion rule, and what it has done on each stock by the last close. It says
// what the rule does, never what you should. Pure.
import { ALGORITHMS, LONG, YEAR } from "./algorithms";
import { formatDay, formatPrice } from "./format";
import { COST, type Settings, tradesOf, WARM_UP } from "./playground";
import type { TradeRecord } from "./pastTrades";
import type { MarketId } from "./signalFinder";
import { shortName } from "./shortName";
import type { DailyClose } from "./types";

/** The Playground's own mean reversion, so a rule can be tested there. */
export const RULE = ALGORITHMS.find(({ id }) => id === "reversion")!;

/** The stocks you follow besides those it finds, and the rule they're all checked by. */
export interface SignalList {
  symbols: string[];
  rule: Settings;
  /** The markets it looks through. */
  markets: MarketId[];
  /** What each buy and each sale costs, as a fraction, and what it does in Stockholm. */
  cost: number;
  swedishCost: number;
  /** How many stocks the money is split over, in equal parts. */
  places: number;
}

/** What held up best on years and stocks that had no part in choosing it. See tasks/plan-signals.md. */
export const RULE_START: Settings = { days: 50, swings: 2, above: 1, year: 30, limit: 0 };
/** As the whole account was tried with. See the same plan. */
const PLACES = 10;
export const EMPTY_LIST: SignalList = { symbols: [], markets: ["sp500", "stockholm"], rule: RULE_START, cost: COST, swedishCost: COST, places: PLACES };

/**
 * Where the rule is on a stock after its last close, those worth reading first:
 * - `buys`, `sells`: new. That close made it act, at the next one.
 * - `owns`: it bought before, and the price isn't back yet.
 * - `waits`: a close far enough below the average would make it buy.
 * - `spent`: it sold after some days, and that fall isn't over.
 * - `near`: a close that far down would also be under the 200-day average, so none can make it buy.
 * - `fades`: a close that far down would leave it up less in a year than the rule asks, so none can either.
 * - `under`: it's under the 200-day average.
 * - `weak`: it's up less in a year than the rule asks.
 * - `old`: no close for some time.
 */
export const STANDS = ["buys", "sells", "owns", "waits", "spent", "near", "fades", "under", "weak", "old"] as const;

export interface StockSignal {
  symbol: string;
  name?: string;
  /** Its last full day, and the close then. */
  date: string;
  close: number;
  /** That close's distance from the average, in usual swings: -2.1. None where the price stood still. */
  swings?: number;
  /** How far it's up in a year as the rule sees it, dividends counted, as a fraction. */
  up?: number;
  /** The next close that would be back at its average, where the rule sells. */
  average?: number;
  stands: (typeof STANDS)[number];
  /** While it owns the stock: the day it bought, and the gain so far, with what buying cost taken off. */
  trade?: { bought: string; gain: number };
  /** The next close makes it buy under this price, and only over the other: its 200-day average, or as far up in a year as the rule asks. */
  buysUnder?: number;
  buysOver?: number;
  /** The next close makes it sell from this price up, or in so many trading days whatever the price. */
  sellsAt?: number;
  sellsIn?: number;
  /** Where the rule is on it by your own trade, if you've logged one you still own. */
  mine?: Mine;
}

/** A stock you own, and what the rule says of it. */
export interface Mine {
  /** The day you bought, and what you paid for a share, as shares are now. */
  bought: string;
  price: number;
  /** The gain so far, with what buying cost taken off. None until a close since you bought. */
  gain?: number;
  /** The close that made the rule sell. Until one does, what will, as in `StockSignal`. */
  sells?: string;
  sellsAt?: number;
  sellsIn?: number;
}

/** What /api/signals/check answers. */
export interface Signals {
  stocks: StockSignal[];
  /** All their past trades together, if there are any. */
  record?: TradeRecord;
  /** The symbols with under a year of prices, those Yahoo doesn't know, and those it didn't answer for. */
  short: string[];
  unknown: string[];
  failed: string[];
}

/** So many days without a close is more than a holiday. */
const OLD_DAYS = 10;
const DAY = 24 * 60 * 60 * 1000;

/** The average and the usual swing of the last `count` closes. */
export function lastOf(closes: Float64Array, count: number) {
  const last = closes.subarray(closes.length - count);
  const average = last.reduce((sum, close) => sum + close, 0) / count;
  return { average, swing: Math.sqrt(last.reduce((sum, close) => sum + (close - average) ** 2, 0) / count) };
}

/** Whether any close could be that far below an average it's part of: 2 swings below one of 5 days, none can. */
export const canBuy = ({ days, swings }: Settings) => days - 1 > swings ** 2;

/**
 * The close under which the next day is `swings` usual swings below its average. That close is part of both, so it's
 * further down than from today's: with d the distance from the average of the others, whose variance is v, it's where
 * d² = swings² · days · v / (days - 1 - swings²).
 */
function buyLevel(closes: Float64Array, { days, swings }: Settings): number {
  const { average, swing } = lastOf(closes, days - 1);
  return average - swings * swing * Math.sqrt(days / (days - 1 - swings ** 2));
}

/** Where the rule is on one stock. `today` is the date now, as "2026-12-28". Undefined with too few prices. */
export function readSignal(symbol: string, days: DailyClose[], { rule, cost }: { rule: Settings; cost: number }, today: string): StockSignal | undefined {
  // It can trade from the day after the warm-up.
  if (days.length <= WARM_UP + 1) return undefined;
  const closes = Float64Array.from(days, ({ adjClose }) => adjClose);
  const last = days.length - 1;
  const { date, close } = days[last];
  const wants = RULE.wants(closes, rule);
  const trade = tradesOf(closes, wants, cost).at(-1);
  const owned = trade && trade.sold === undefined ? trade : undefined;
  const { average, swing } = lastOf(closes, rule.days);
  const swings = swing > 0 ? (closes[last] - average) / swing : undefined;

  /** A level of the adjusted closes, as the price it would be. */
  const price = (level: number) => (level * close) / closes[last];
  /** Whether the rule wants the stock after this close, should it be the next one. */
  const wantsAfter = (next: number) => {
    const longer = new Float64Array(days.length + 1);
    longer.set(closes);
    longer[last + 1] = next;
    return RULE.wants(longer, rule)[last + 1] === 1;
  };
  const back = price(lastOf(closes, rule.days - 1).average);
  const stock = { symbol, date, close, ...(swings !== undefined && { swings }), up: closes[last] / closes[last - YEAR] - 1, average: back };
  if (Date.parse(today) - Date.parse(date) > OLD_DAYS * DAY) return { ...stock, stands: "old" };

  if (owned) {
    const { bought, gain } = owned;
    const so = { ...stock, trade: { bought: days[bought].date, gain } };
    if (!wants[last]) return { ...so, stands: "sells" };
    const sellsIn = rule.limit > 0 ? bought + rule.limit - last : undefined;
    // Two days before, the next close makes it sell whatever it is.
    return { ...so, stands: "owns", ...(sellsIn !== 2 && { sellsAt: back }), ...(sellsIn !== undefined && { sellsIn }) };
  }
  if (wants[last]) return { ...stock, stands: "buys" };

  const under = canBuy(rule) ? buyLevel(closes, rule) : 0;
  const long = rule.above ? lastOf(closes, LONG - 1).average : 0;
  /** How high it has to be on a day, to be up enough in the year before it. */
  const mark = (day: number) => (rule.year ? closes[day - YEAR] * (1 + rule.year / 100) : 0);
  const over = Math.max(long, mark(last + 1));
  // Asked of the rule itself, which also knows when it's still done with this fall.
  const buys = under > over && wantsAfter((Math.max(over, 0.999 * under) + under) / 2);
  const stands = () => {
    if (rule.above && closes[last] <= lastOf(closes, LONG).average) return "under";
    if (closes[last] <= mark(last)) return "weak";
    if (buys) return "waits";
    if (swings !== undefined && swings < -rule.swings) return "spent";
    if (under > 0 && under <= over) return over > long ? "fades" : "near";
    return "waits";
  };
  return { ...stock, stands: stands(), ...(buys && { buysUnder: price(under), ...(over > 0 && { buysOver: price(over) }) }) };
}

export const called = ({ symbol, name }: Pick<StockSignal, "symbol" | "name">) => shortName(name ?? symbol);

/** Why the rule doesn't have it. Undefined where it does, or buys it next. */
export const waitSays = ({ stands, date }: StockSignal): string | undefined =>
  ({
    buys: undefined,
    sells: undefined,
    owns: undefined,
    waits: "no close can make it buy",
    spent: "waiting for this fall to end",
    near: `too near its ${LONG}-day average`,
    fades: "would be up too little in a year",
    under: `under its ${LONG}-day average`,
    weak: "up too little in a year",
    old: `no close since ${formatDay(date)}`,
  })[stands];

/** The close that would make it act next: "buys under 90.78". Undefined where none would, or where it acts anyway. */
export function nextSays({ close, buysUnder, buysOver = 0, sellsAt, sellsIn }: StockSignal): string | undefined {
  const ways = [...(sellsAt === undefined ? [] : [`over ${formatPrice(sellsAt)}`]), ...(sellsIn === undefined ? [] : [`in ${sellsIn} days`])];
  if (ways.length > 0) return `sells ${ways.join(", or ")}`;
  if (buysUnder === undefined) return undefined;
  // From below that other price, it has to be back over it too.
  return buysOver > close ? `buys from ${formatPrice(buysOver)} to ${formatPrice(buysUnder)}` : `buys under ${formatPrice(buysUnder)}`;
}

/** The other price that a buy depends on, where `nextSays` leaves it out. */
export function floorSays({ close, buysOver }: StockSignal, { above, year }: Settings): string | undefined {
  if (buysOver === undefined || buysOver > close) return undefined;
  const stays = [...(above ? [`above its ${LONG}-day average`] : []), ...(year ? [`up ${year}% in a year`] : [])];
  return `As long as it's over ${formatPrice(buysOver)}, which keeps it ${stays.join(" and ")}`;
}

/** When the closes are from: "At the close on 24 Dec 2026". Markets have their own holidays. */
export function closesSay(stocks: StockSignal[]): string {
  const dates = stocks.filter(({ stands }) => stands !== "old").map(({ date }) => date).sort();
  if (dates.length === 0) return "";
  const [first, last] = [dates[0], dates[dates.length - 1]];
  return first === last ? `At the close on ${formatDay(last)}` : `At each one's last close, from ${formatDay(first)} to ${formatDay(last)}`;
}
