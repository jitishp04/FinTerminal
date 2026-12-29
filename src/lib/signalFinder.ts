// The Signals tab's other list: the S&P 500's stocks that make money and fit your rule, the nearest to a buy first. Pure.
import type { Settings } from "./playground";
import { called, STANDS, type StockSignal } from "./ruleSignals";
import { isDue } from "./signalActs";
import type { MemberTrend } from "./types";

export interface Find extends StockSignal {
  /** How far it's up in a year as the rule sees it, dividends counted, as a fraction. */
  up: number;
}

/** What /api/signals/find answers. */
export interface Finds {
  /** How many the index has. */
  members: number;
  /** Those that make money and fit the rule by their last close. */
  stocks: Find[];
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

/** The new buys, then the nearest to one, then those that no fall would make it buy. */
export const nearestFirst = (finds: Find[]) =>
  finds.toSorted((a, b) => Number(b.stands === "buys") - Number(a.stands === "buys") || (hasToFall(b) ?? -1) - (hasToFall(a) ?? -1) || STANDS.indexOf(a.stands) - STANDS.indexOf(b.stands) || b.up - a.up);

/** Those not on your list that the last close made the rule buy, or the next one could. In the order they came. */
export const toAdd = (finds: Find[], symbols: string[]) => finds.filter((find) => (find.stands === "buys" || find.buysUnder !== undefined) && !symbols.includes(find.symbol));

/** Near enough to a buy to count in the heading. */
const NEAR = 0.05;
const NAMED = 3;
const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** The view's heading: "77 of 503 stocks fit your rule. 4 are within a 5% fall of a buy." One you own already isn't a buy. */
export function findsSay({ members, stocks, failed }: Finds, owned: string[], now: Date): string {
  if (stocks.length === 0) return failed > 0 ? `None of the ${members - failed} stocks it could check fits your rule.` : `None of the ${members} stocks fits your rule.`;
  const fresh = stocks.filter((each) => isDue(each, now) && !owned.includes(each.symbol));
  const near = stocks.filter((each) => (hasToFall(each) ?? -1) > -NEAR - 1e-9).length;
  const parts = [
    `${stocks.length} of ${members} stocks ${stocks.length === 1 ? "fits" : "fit"} your rule.`,
    ...(fresh.length > 0 ? [`${fresh.length} ${fresh.length === 1 ? "is" : "are"} a buy now${fresh.length > NAMED ? "" : `: ${list.format(fresh.map(called))}`}.`] : []),
    `${near === 0 ? "None" : near} ${near < 2 ? "is" : "are"} within a ${100 * NEAR}% fall of a buy.`,
  ];
  return parts.join(" ");
}
