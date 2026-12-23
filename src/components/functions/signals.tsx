import type { Command } from "@/lib/commands";
import { ZONES, type ZoneId } from "@/lib/dca";
import type { Trend } from "@/lib/worthALook";
import { CommandLink } from "../PageLink";
import { ZoneName } from "./DcaChart";
import type { Column } from "./Table";
import { useGrades, useTrends } from "./usePortfolio";

/** Each trend in a word. Green and red are for prices. */
const WORDS: Record<Trend, string> = { Uptrend: "Up", Mixed: "Mixed", Downtrend: "Down" };
/** From worst to best, to sort by. */
const TRENDS = Object.keys(WORDS).toReversed();
const LINK = "hover:underline focus-visible:outline focus-visible:outline-accent";

/** Each symbol's trend and buy zone, and why any are missing. */
export function useSignals(symbols: string[]) {
  const trends = useTrends(symbols);
  const grades = useGrades(symbols);
  const zones = new Map(grades.data?.grades.flatMap(({ symbol, zone, graded }) => (graded ? [[symbol, zone] as const] : [])));
  const failed = (what: string, error: Error | null, missed: string[] = []) =>
    error ? [`Couldn't load the ${what}: ${error.message}`] : missed.length > 0 ? [`Yahoo didn't answer for the ${what} of ${missed.join(", ")}.`] : [];
  return {
    trendOf: (symbol: string): Trend | undefined => trends.data?.trends[symbol],
    zoneOf: (symbol: string): ZoneId | undefined => zones.get(symbol),
    trendsLoading: trends.isPending,
    zonesLoading: grades.isPending,
    problems: [...failed("trends", trends.error, trends.data?.failed), ...failed("buy zones", grades.error, grades.data?.failed)],
  };
}

/** The Trend and Buy zone columns, each a link to the stock's tab that says why. */
export function signalColumns<Row extends { symbol?: string }>(signals: ReturnType<typeof useSignals>, onOpen: (command: Command) => void, show: { trend: string; zone: string }): Column<Row>[] {
  const { trendOf, zoneOf, trendsLoading, zonesLoading } = signals;
  const none = (loading: boolean, what: string) => (loading ? <span className="text-muted">…</span> : <span title={`Too few prices for a ${what}`} className="text-muted">—</span>);
  return [
    {
      id: "trend",
      title: "Trend",
      about: "Up is above a rising 40-week line, Down below a falling one, and Mixed anything else",
      show: show.trend,
      value: ({ symbol }) => (symbol && trendOf(symbol) ? TRENDS.indexOf(trendOf(symbol)!) : undefined),
      cell: ({ symbol }) => {
        if (!symbol) return null;
        const trend = trendOf(symbol);
        if (!trend) return none(trendsLoading, "trend");
        return (
          <CommandLink command={{ fn: "THS", symbol, args: [] }} onOpen={onOpen} title={trend} className={`${LINK} ${trend === "Mixed" ? "text-muted" : ""}`}>
            {WORDS[trend]}
          </CommandLink>
        );
      },
    },
    {
      id: "zone",
      title: "Buy zone",
      about: "This month's, from how far the price is below its 52-week high and from its 10-month average",
      show: show.zone,
      value: ({ symbol }) => (symbol && zoneOf(symbol) ? Object.keys(ZONES).toReversed().indexOf(zoneOf(symbol)!) : undefined),
      cell: ({ symbol }) => {
        if (!symbol) return null;
        const zone = zoneOf(symbol);
        if (!zone) return none(zonesLoading, "buy zone");
        return (
          <CommandLink command={{ fn: "DCA", symbol, args: [] }} onOpen={onOpen} className={LINK}>
            <ZoneName zone={zone} short className="align-top" />
          </CommandLink>
        );
      },
    },
  ];
}
