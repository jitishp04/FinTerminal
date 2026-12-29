// The stocks the Signals tab finds by itself: those that make money and fit your rule, so nothing has to be put on a list
// first. Pure.
import type { Settings } from "./playground";
import type { SignalList, StockSignal } from "./ruleSignals";
import { isOpen, type LoggedTrade } from "./signalTrades";
import type { MemberTrend } from "./types";

/** Where it can look: which stocks, and what has to be traded in one on a usual day, in the market's currency. */
export const MARKETS = [
  { id: "sp500", name: "S&P 500", about: "The index's large US companies", least: 0 },
  { id: "stockholm", name: "Stockholm", about: "The main market's companies, where over 10 million kronor is traded in the stock a day", least: 10e6 },
  { id: "us", name: "Other large US", about: "Companies outside the S&P 500 worth over 5 billion dollars, where over 50 million is traded in the stock a day", least: 50e6 },
] as const;
export type MarketId = (typeof MARKETS)[number]["id"];

export const isInStockholm = (symbol: string) => symbol.endsWith(".ST");

/** What a buy or a sale of a stock costs, as a fraction. */
export const costOf = ({ cost, swedishCost }: Pick<SignalList, "cost" | "swedishCost">, symbol: string) => (isInStockholm(symbol) ? swedishCost : cost);

/** What /api/signals/find answers for one market. */
export interface Finds {
  /** How many stocks it looked at: the whole index, or those that trade enough. */
  members: number;
  /** Those that make money and fit the rule by their last close. */
  stocks: StockSignal[];
  /** How many Yahoo didn't answer for. */
  failed: number;
}

/** The company a symbol is of, whichever of its shares: HEI for HEI-A, and ATCO for ATCO-A.ST. */
export const companyOf = (symbol: string) => symbol.split(/[-.]/)[0];

/** Those that trade for so much a day, and of a company with several shares the one that trades the most. */
export function tradesEnough(stocks: MemberTrend[], least: number): MemberTrend[] {
  const most = new Map<string, MemberTrend>();
  for (const stock of stocks) {
    const known = most.get(companyOf(stock.symbol));
    if ((stock.traded ?? 0) >= least && (stock.traded ?? 0) > (known?.traded ?? 0)) most.set(companyOf(stock.symbol), stock);
  }
  return [...most.values()];
}

/** It made money in the last year, and isn't expected to lose any in the next. No one estimates that for many of Stockholm's. */
export const makesMoney = ({ trailingEps = 0, nextYearEps }: MemberTrend) => trailingEps > 0 && (nextYearEps === undefined || nextYearEps > 0);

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
