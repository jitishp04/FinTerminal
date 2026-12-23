// What the Home page picks out: the markets it shows, what moved the portfolio today, the reports coming up, and the
// start of the day's brief. Pure.
import { localDate, weekdayBefore } from "./changes";
import type { Performance } from "./performance";
import { rateSymbol, type ValuedPortfolio } from "./portfolio";
import type { NextReport } from "./types";

/** The weekdays after the first saved day before Home shows your own return: before that, there's next to nothing to draw. */
export const OWN_RETURN_AFTER = 20;

/** Whether there's enough of your own return to draw. */
export const hasOwnReturn = ({ dates }: Pick<Performance, "dates">) => dates.length > OWN_RETURN_AFTER;

export interface HomeMarket {
  symbol: string;
  name: string;
  /** A rate in percent, whose move is in percentage points. */
  rate?: boolean;
}

/** The markets on Home. The dollar is in your own currency, or for a portfolio in dollars, the euro. */
export const homeMarkets = (base: string): HomeMarket[] => [
  { symbol: "^GSPC", name: "S&P 500" },
  { symbol: "^IXIC", name: "Nasdaq" },
  { symbol: "^OMX", name: "OMXS30" },
  base === "USD" ? { symbol: rateSymbol("EUR", "USD"), name: "Euro in USD" } : { symbol: rateSymbol("USD", base), name: `Dollar in ${base}` },
  { symbol: "GC=F", name: "Gold in USD" },
  { symbol: "^TNX", name: "US 10-year rate", rate: true },
];

/** The holdings that moved the portfolio most today, up or down, the largest first. */
export const movedToday = ({ holdings }: ValuedPortfolio, most: number) =>
  holdings
    .flatMap(({ symbol, quote, today = 0 }) => (Math.round(today) === 0 ? [] : [{ symbol, name: quote?.name ?? symbol, today }]))
    .sort((a, b) => Math.abs(b.today) - Math.abs(a.today))
    .slice(0, most);

/** The next reports, soonest first. One before today is the last report's: Yahoo is behind. */
export const reportsAhead = (reports: NextReport[], now: Date, most: number) =>
  reports
    .filter(({ time }) => localDate(new Date(time * 1000)) >= localDate(now))
    .sort((a, b) => a.time - b.time)
    .slice(0, most);

const reportDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
/** A report's date, "Tue 19 Jan". */
export const formatReportDay = ({ time }: NextReport) => reportDay.format(new Date(time * 1000));

/** Whether the brief of `date` is today's or the last weekday's: an older one is no news. */
export const isRecentBrief = (date: string, now: Date) => date >= weekdayBefore(localDate(now));

/** The start of a brief: any warning at its top, and what changed for the first `most` symbols. `more` when there's more of it. */
export function briefStart(text: string, most: number): { text: string; more: boolean } {
  const lines = text.split("\n");
  const warning = lines.slice(0, lines.findIndex((line) => !line.startsWith(">"))).join("\n");
  const from = lines.findIndex((line) => line.startsWith("## Changes"));
  if (from < 0) return { text: warning, more: true };
  const end = lines.lastIndexOf("---");
  const [heading, ...rest] = lines.slice(from, end < from ? undefined : end);
  // Each symbol's part starts with its name in bold.
  const parts = rest.join("\n").trim().split(/\n(?=\*\*)/);
  return { text: [warning, heading, parts.slice(0, most).join("\n").trim()].filter(Boolean).join("\n\n"), more: parts.length > most };
}
