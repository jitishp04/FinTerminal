// The lines of a stock's "In short" that come from its key figures and its next report. thesis.ts has the trend's.
import { localDate } from "./changes";
import { formatPrice } from "./format";
import { type ShortLine } from "./thesis";
import type { NextReport, Profile } from "./types";

const DAY = 86_400_000;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** What a share costs against a year's profit: next year's as analysts expect it, or the last 12 months'. */
export function peLine({ forwardPE: next, peRatio: last }: Pick<Profile, "forwardPE" | "peRatio">): ShortLine {
  if (next !== undefined && next <= 0) return { label: "P/E, next year", value: "None", why: "Analysts expect a loss." };
  if (next !== undefined) {
    const trailing = last === undefined ? "" : ` On the last 12 months' profit: ${formatPrice(last, 1)}.`;
    return { label: "P/E, next year", value: formatPrice(next, 1), why: `The price against next year's expected profit.${trailing}` };
  }
  if (last !== undefined) return { label: "P/E", value: formatPrice(last, 1), why: "The price against the last 12 months' profit." };
  return { label: "P/E", value: "n/a", why: "Yahoo has no profit figures for it." };
}

/** The days from `now` to a time in epoch seconds, by the PC's calendar. */
export const daysUntil = (time: number, now: Date) => Math.round((Date.parse(localDate(new Date(time * 1000))) - Date.parse(localDate(now))) / DAY);

/** "Today", "Tomorrow" or "In 5 days". */
export const inDays = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`);

/** When a company reports next, and how sure that is. A date that has passed is the last report's: Yahoo is behind. */
export function reportLine(report: NextReport | undefined, now: Date): ShortLine {
  const label = "Next report";
  const days = report && daysUntil(report.time, now);
  if (!report || days === undefined || days < 0) return { label, value: "n/a", why: "Yahoo has no date for it yet." };
  return { label, value: shortDate.format(new Date(report.time * 1000)), why: `${inDays(days)}. ${report.estimate ? "It's Yahoo's estimate, and can move." : "The company has set the date."}` };
}
