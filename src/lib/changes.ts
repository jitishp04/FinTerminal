// What changed in the watchlist's table since the last day saved, worked out in code, so the brief's facts are right
// by construction and Claude only explains them.
import type { Filing } from "./types";

type Failed = { error: string };

/** What the comparison reads from a report row. A half that failed has its error instead. */
export interface DayRow {
  symbol: string;
  thesis: Failed | { summary: Record<string, string>; latestSignal: { label?: string; week: string } | null };
  dca: Failed | { zone: string };
}

export type Change =
  | { symbol: string; kind: "new" }
  | { symbol: string; kind: "zone" | "trend"; from: string; to: string }
  | { symbol: string; kind: "line"; to: "above" | "below" }
  | { symbol: string; kind: "signal"; signal: string; week: string }
  | { symbol: string; kind: "filing"; form: string; filed: string; url: string }
  | { symbol: string; kind: "earnings"; date: string; estimate: boolean };

/** How many days ahead an earnings date counts as coming up. */
export const EARNINGS_DAYS = 7;

const worked = <T extends object>(half: T | Failed): half is T => !("error" in half);

/** The side of its 40-week line THS's gap puts the close on: "+3%" or "+0%" above, "-0%" just below, "n/a" neither. */
const side = (gap: string | undefined): "above" | "below" | undefined => (gap?.startsWith("+") ? "above" : gap?.startsWith("-") ? "below" : undefined);

/** A date as the PC's calendar gives it, e.g. "2026-12-11". */
export const localDate = (time: Date) =>
  `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, "0")}-${String(time.getDate()).padStart(2, "0")}`;

/** `date` moved `days` on, e.g. "2026-12-31" and 1 give "2027-01-01". */
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The weekday before `date`: Friday, from a Monday or a weekend. */
export function weekdayBefore(date: string): string {
  const before = addDays(date, -1);
  return [0, 6].includes(new Date(`${before}T00:00:00Z`).getUTCDay()) ? weekdayBefore(before) : before;
}

/**
 * What moved for each of today's symbols since the last day: a symbol not on that day's list is new. A half that
 * failed on either day says nothing, so a failure never reads as a change.
 */
export function rowChanges(previous: DayRow[], today: DayRow[]): Change[] {
  const before = new Map(previous.map((row) => [row.symbol, row]));
  return today.flatMap(({ symbol, thesis, dca }): Change[] => {
    const last = before.get(symbol);
    if (!last) return [{ symbol, kind: "new" }];
    const changes: Change[] = [];
    if (worked(dca) && worked(last.dca) && dca.zone !== last.dca.zone) changes.push({ symbol, kind: "zone", from: last.dca.zone, to: dca.zone });
    if (worked(thesis) && worked(last.thesis)) {
      const [was, now] = [last.thesis.summary.Trend, thesis.summary.Trend];
      if (was !== now) changes.push({ symbol, kind: "trend", from: was, to: now });
      const [sideWas, sideNow] = [side(last.thesis.summary["vs 40w line"]), side(thesis.summary["vs 40w line"])];
      if (sideWas && sideNow && sideWas !== sideNow) changes.push({ symbol, kind: "line", to: sideNow });
      // Only a later signal, or another one the same week: this week's may come and go while it trades, and its going
      // brings back an older one, which isn't news.
      const [signal, lastSignal] = [thesis.latestSignal, last.thesis.latestSignal];
      if (signal?.label && (!lastSignal || signal.week > lastSignal.week || (signal.week === lastSignal.week && signal.label !== lastSignal.label))) {
        changes.push({ symbol, kind: "signal", signal: signal.label, week: signal.week });
      }
    }
    return changes;
  });
}

/** Filings on or after `since`, the last day: one filed that day after its run would otherwise be missed. */
export const filingChanges = (symbol: string, filings: Filing[], since: string): Change[] =>
  filings.filter(({ filed }) => filed >= since).map(({ form, filed, url }) => ({ symbol, kind: "filing", form, filed, url }));

/** The Item an 8-K announces results under. */
const RESULTS_ITEM = "2.02";

/**
 * The latest results of each company whose zone, trend, line or signal changed with nothing new filed, as the 8-K that
 * announced them, for the brief to say how the company was last doing. Worked out here as a search can't tell which are
 * the latest. `filings` are each symbol's, newest first.
 */
export function latestResults(changes: Change[], filings: Map<string, Filing[]>): { symbol: string; form: string; filed: string; url: string }[] {
  const having = (...kinds: Change["kind"][]) => new Set(changes.filter(({ kind }) => kinds.includes(kind)).map(({ symbol }) => symbol));
  const filed = having("filing");
  return [...having("zone", "trend", "line", "signal")].flatMap((symbol) => {
    const latest = filed.has(symbol) ? undefined : filings.get(symbol)?.find(({ form, items }) => form === "8-K" && items?.includes(RESULTS_ITEM));
    return latest ? [{ symbol, form: latest.form, filed: latest.filed, url: latest.url }] : [];
  });
}

/** An earnings date from `today` to EARNINGS_DAYS ahead, as a change; `time` is in epoch seconds. */
export function earningsChange(symbol: string, time: number, estimate: boolean, today: string): Change[] {
  const date = localDate(new Date(time * 1000));
  return date >= today && date <= addDays(today, EARNINGS_DAYS) ? [{ symbol, kind: "earnings", date, estimate }] : [];
}
