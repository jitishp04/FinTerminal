// Home's "Worth a look": what has happened to your holdings, by your own targets and by fixed rules, and what your mean
// reversion rule says to buy and sell. Of the rest it says what, never what to do. Pure. The server runs `readTrend`, as the prices it reads are too many to send.
import type { Grade } from "./allocate";
import { type Change, type DayRow, rowChanges } from "./changes";
import type { Command } from "./commands";
import { ZONES, type ZoneId } from "./dca";
import { formatChange, formatFraction } from "./format";
import { formatReportDay, reportsAhead } from "./home";
import { daysUntil, inDays } from "./inShort";
import type { ValuedPortfolio } from "./portfolio";
import { called, type Signals, type StockSignal } from "./ruleSignals";
import { actOf, byAct, isDue, whenSays } from "./signalActs";
import { type Drift, percentText } from "./targets";
import { shortName } from "./shortName";
import { readWeeks, summaryRows, toWeeks } from "./thesis";
import type { Bar, Chart, NextReport } from "./types";

/** How far back a trend is compared, and how far ahead a report counts. */
const WEEK_AGO = 7 * 86_400;
export const REPORT_DAYS = 14;

export type Trend = "Uptrend" | "Mixed" | "Downtrend";

/** What /api/trends answers. */
export interface Trends {
  /** Each symbol's trend now, where there are enough prices for one. */
  trends: Record<string, Trend>;
  /** What changed in the week to now. */
  changes: Change[];
  /** The symbols with too few prices to say what changed, or none, and those Yahoo didn't answer for. */
  short: string[];
  failed: string[];
}

/** What /api/grades answers. `before` is the month before's zone, where that was graded too. */
export interface Grades {
  grades: (Grade & { symbol: string; before?: ZoneId })[];
  failed: string[];
}

/** A symbol's trend, and what changed in it and in its side of its 40-week line in the week to `now`, as the Trend tab tells them. Either is undefined with too few prices to tell. */
export function readTrend(symbol: string, { bars, timeZone }: Pick<Chart, "bars" | "timeZone">, now: Date): { trend?: Trend; changes?: Change[] } {
  const summaryOf = (days: Bar[]): Record<string, string> | undefined => {
    const thesis = { symbol, timeZone, weeks: toWeeks(days, timeZone), benchmark: { symbol: "", name: "", weeks: [] }, earnings: [] };
    const read = readWeeks(thesis);
    if (read.at(-1)?.rising === undefined) return undefined;
    return Object.fromEntries(summaryRows(thesis, read, undefined).map(({ label, value }) => [label, value]));
  };
  const row = (summary: Record<string, string>): DayRow => ({ symbol, thesis: { summary, latestSignal: null }, dca: { error: "Not asked for" } });
  const [before, today] = [summaryOf(bars.filter(({ time }) => time <= now.getTime() / 1000 - WEEK_AGO)), summaryOf(bars)];
  return {
    ...(today && { trend: verdict(today.Trend) as Trend }),
    ...(before && today && { changes: rowChanges([row(before)], [row(today)]) }),
  };
}

/** One line of the list: whose, what happened, and the tab that shows it. */
export interface Look {
  /** A stock's name, or a sector's or currency's. */
  name: string;
  fact: string;
  /** What happened at a glance: how far it fell or what the rule made, how many points it's off by, which way its trend went, or in how many days it reports. */
  mark: string;
  /** Its buy zone now, drawn in place of the mark. */
  zone?: ZoneId;
  tab: string;
  command: Command;
}

interface Sources {
  valued: ValuedPortfolio;
  /** Empty lists until they're known. */
  drift: Drift;
  trends: Change[];
  grades: Grades["grades"];
  reports: NextReport[];
  /** The stocks on the Signals tab's list, and those logged there, held here or not. */
  signals: StockSignal[];
}

const TARGETS = { tab: "Targets", command: { fn: "PORT", args: ["TARGETS"] } } satisfies Partial<Look>;

/** A verdict without its advice: "Downtrend: re-check" is "Downtrend". */
const verdict = (trend: string) => trend.split(":")[0];

/** A symbol's changes in a week, in one sentence. */
function trendFact(changes: Change[]): string {
  const trend = changes.find((each) => "from" in each);
  const line = changes.find((each) => each.kind === "line");
  if (!trend) return `Now ${line?.to} its 40-week line, unlike a week ago`;
  return `From ${verdict(trend.from)} to ${verdict(trend.to)} in a week${line ? `, and now ${line.to} its 40-week line` : ""}`;
}

/** Which way it went: to the verdict it has now, or without a new one, over or under its line. */
function trendMark(changes: Change[]): string {
  const trend = changes.find((each) => "from" in each);
  if (trend) return { Uptrend: "\u2197", Mixed: "\u2192", Downtrend: "\u2198" }[verdict(trend.to)] ?? "";
  return changes.some((each) => each.kind === "line" && each.to === "above") ? "\u2197" : "\u2198";
}

/** A share's distance in points: "+4.1". */
const points = (share: number) => formatChange(100 * share, 1);

const nameIn = ({ holdings }: ValuedPortfolio, symbol: string) => {
  const holding = holdings.find((each) => each.symbol === symbol);
  return shortName(holding?.quote?.name ?? holding?.own?.name ?? symbol);
};

/** Everything that's worth a look: the rule's buys and sells, which are for one close, limits and targets, the furthest off first, trends and buy zones, the largest holding first, and then the soonest reports. */
export function worthALook({ valued, drift, trends, grades, reports, signals }: Sources, now: Date): Look[] {
  const name = (symbol: string) => nameIn(valued, symbol);
  const weight = (symbol: string) => valued.holdings.find((each) => each.symbol === symbol)?.weight ?? 0;
  const largest = (a: string, b: string) => weight(b) - weight(a);
  const changed = [...new Set(trends.map(({ symbol }) => symbol))].sort(largest);
  return [
    ...byAct(signals.filter((signal) => isDue(signal, now)), now).map((signal) => ({
      name: called(signal),
      fact: `Your rule says ${actOf(signal, now).toLowerCase()}, ${whenSays(signal, now)}`,
      mark: signal.mine ? `${points(signal.mine.gain ?? 0)}%` : `${formatChange(signal.swings ?? 0, 1)}\u00d7`,
      tab: "Signals",
      command: { fn: "W", args: ["SIGNALS"] },
    })),
    ...[...drift.sectors, ...drift.currencies]
      .filter(({ over }) => over !== undefined)
      .sort((a, b) => b.over! - a.over!)
      .map(({ name: slice, weight, limit, over }) => ({ name: slice, fact: `${formatFraction(weight)}, over your limit of ${percentText(limit!)}%`, mark: points(over!), ...TARGETS })),
    ...drift.holdings
      .filter(({ mark }) => mark)
      .sort((a, b) => Math.abs(b.gap!) - Math.abs(a.gap!))
      .map(({ symbol, weight, target, gap, mark }) => ({ name: name(symbol), fact: `${formatFraction(weight!)}, ${mark} your target of ${percentText(target!)}%`, mark: points(-gap!), ...TARGETS })),
    ...changed.map((symbol) => {
      const changes = trends.filter((each) => each.symbol === symbol);
      return { name: name(symbol), fact: trendFact(changes), mark: trendMark(changes), tab: "Trend", command: { symbol, fn: "THS", args: [] } };
    }),
    ...grades
      .filter(({ zone, before }) => before && before !== zone)
      .sort((a, b) => largest(a.symbol, b.symbol))
      .map(({ symbol, zone, before }) => ({ name: name(symbol), fact: `From ${ZONES[before!].label} to ${ZONES[zone].label} in a month`, mark: "", zone, tab: "Buy zone", command: { symbol, fn: "DCA", args: [] } })),
    ...reportsAhead(reports, now, Infinity)
      .filter(({ time }) => daysUntil(time, now) <= REPORT_DAYS)
      .map((report) => ({
        name: name(report.symbol),
        fact: `Reports ${report.estimate ? "around" : "on"} ${formatReportDay(report)}, ${inDays(daysUntil(report.time, now)).toLowerCase()}`,
        mark: `${daysUntil(report.time, now)} d`,
        tab: "Overview",
        command: { symbol: report.symbol, fn: "GP", args: [] },
      })),
  ];
}

/** The first `most` of them, taking turns between the tabs they open, so many of one kind don't hide the others. */
export function shortList(looks: Look[], most: number): Look[] {
  const seen = new Map<string, number>();
  const turns = looks.map((look, i) => {
    const turn = seen.get(look.tab) ?? 0;
    seen.set(look.tab, turn + 1);
    return { i, turn };
  });
  const kept = new Set(turns.sort((a, b) => a.turn - b.turn || a.i - b.i).slice(0, most).map(({ i }) => i));
  return looks.filter((_, i) => kept.has(i));
}

interface Missed {
  valued: ValuedPortfolio;
  /** Holdings whose sector Yahoo didn't answer for, when a sector has a limit. */
  sectors: string[];
  trends?: Pick<Trends, "short" | "failed">;
  grades?: Grades;
  signals?: Pick<Signals, "short" | "unknown" | "failed">;
}

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
const NO_ANSWER = "Yahoo didn't answer";
const TOO_FEW = "Yahoo has too few prices";

/** What couldn't be checked, by name, in a sentence for each reason. */
export function notChecked({ valued, sectors, trends, grades, signals }: Missed): string[] {
  const missed = [
    { what: "target", why: "there's no price", symbols: valued.holdings.filter(({ target, weight }) => target !== undefined && weight === undefined).map(({ symbol }) => symbol) },
    { what: "sector", why: NO_ANSWER, symbols: sectors },
    { what: "trend", why: NO_ANSWER, symbols: trends?.failed ?? [] },
    { what: "buy zone", why: NO_ANSWER, symbols: grades?.failed ?? [] },
    { what: "signal", why: NO_ANSWER, symbols: signals?.failed ?? [] },
    { what: "trend", why: TOO_FEW, symbols: trends?.short ?? [] },
    { what: "buy zone", why: TOO_FEW, symbols: (grades?.grades ?? []).filter(({ graded }) => !graded).map(({ symbol }) => symbol) },
    { what: "signal", why: TOO_FEW, symbols: signals ? [...signals.short, ...signals.unknown] : [] },
  ];
  // A symbol missing two things for one reason is named once.
  const sentences = new Map<string, string[]>();
  for (const why of new Set(missed.map((each) => each.why))) {
    const here = missed.filter((each) => each.why === why);
    for (const symbol of new Set(here.flatMap(({ symbols }) => symbols))) {
      const what = here.filter(({ symbols }) => symbols.includes(symbol)).map((each) => each.what);
      const key = JSON.stringify([what, why]);
      sentences.set(key, [...(sentences.get(key) ?? []), nameIn(valued, symbol)]);
    }
  }
  return [...sentences].map(([key, names]) => {
    const [what, why] = JSON.parse(key) as [string[], string];
    return `Not checked, as ${why}: the ${list.format(what)} of ${list.format(names)}.`;
  });
}
