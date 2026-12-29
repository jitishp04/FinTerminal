// The stocks the Signals tab finds by itself: those that make money and fit your rule, so nothing has to be put on a list
// first. Pure.
import type { Settings } from "./playground";
import type { SignalList, StockSignal } from "./ruleSignals";
import { isOpen, type LoggedTrade } from "./signalTrades";
import type { MemberTrend } from "./types";

/** What /api/signals/find answers. */
export interface Finds {
  /** How many the index has. */
  members: number;
  /** Those that make money and fit the rule by their last close. */
  stocks: StockSignal[];
  /** How many Yahoo didn't answer for. */
  failed: number;
}

/** It made money in the last year, and is expected to in the next. */
export const makesMoney = ({ trailingEps = 0, nextYearEps = 0 }: MemberTrend) => trailingEps > 0 && nextYearEps > 0;

/** Yahoo leaves the dividends out of both, and has today's price in them. On 28 December 2026, 10 points and 5% would have lost no stock. */
const YEAR_MARGIN = 15;
const AVERAGE_MARGIN = 0.1;

/** Whether a stock can fit the rule, going by one quote. Only for those are its prices worth asking for. One Yahoo has no figure for can. */
export function mightFit({ price, yearPercent, longAverage }: MemberTrend, { above, year }: Settings): boolean {
  if (year && yearPercent !== undefined && yearPercent < year - YEAR_MARGIN) return false;
  return !above || longAverage === undefined || price > longAverage * (1 - AVERAGE_MARGIN);
}

/** Whether it's a stock the rule trades now, though a buy may be far off. */
export const fits = ({ stands }: StockSignal) => stands !== "under" && stands !== "weak" && stands !== "old";

/** How far it has to fall to make the rule buy, as a fraction: -0.04. Undefined where no fall would. */
export const hasToFall = ({ close, buysUnder }: StockSignal) => (buysUnder === undefined ? undefined : Math.min(buysUnder / close - 1, 0));

/** The symbols you own by your log, or follow. */
export const yours = ({ symbols }: Pick<SignalList, "symbols">, trades: LoggedTrade[]) => [...new Set([...trades.filter(isOpen).map(({ symbol }) => symbol), ...symbols])];

/** Every stock's signal, once: yours as they were checked, and then the others it found. One from before a trade was logged says nothing about it. */
export function together(list: Pick<SignalList, "symbols">, trades: LoggedTrade[], checked: StockSignal[] = [], found: StockSignal[] = []): StockSignal[] {
  const own = new Set(yours(list, trades));
  const open = new Set(yours({ symbols: [] }, trades));
  return [...checked.filter(({ symbol, mine }) => own.has(symbol) && open.has(symbol) === (mine !== undefined)), ...found.filter(({ symbol }) => !own.has(symbol))];
}
