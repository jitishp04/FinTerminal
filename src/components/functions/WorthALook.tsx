import { useState } from "react";
import type { Command } from "@/lib/commands";
import { exposure } from "@/lib/exposure";
import type { Portfolio, ValuedPortfolio } from "@/lib/portfolio";
import { together } from "@/lib/signalFinder";
import { driftOf } from "@/lib/targets";
import { notChecked, REPORT_DAYS, shortList, worthALook } from "@/lib/worthALook";
import { CommandLink } from "../PageLink";
import { ZoneBars } from "./DcaChart";
import { Part } from "./Part";
import { useMakeups } from "./PortfolioExposure";
import { useGrades, useTrends } from "./usePortfolio";
import { useReports } from "./useReports";
import { hasStocks, useMarkets, useSignalCheck, useSignalList, useSignalTrades } from "./useSignalList";

/** How many are listed until you ask for the rest. */
const MOST = 6;
const TITLE = "Worth a look";

interface WorthALookProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  /** Some of what's held has no price yet. */
  loading: boolean;
  className: string;
  onOpen: (command: Command) => void;
}

/** What has happened to your holdings, and what your rule says to buy or sell, each line opening the tab that shows it. The lines come as each check finishes. */
export function WorthALook({ portfolio, valued, loading, className, onOpen }: WorthALookProps) {
  const [all, setAll] = useState(false);
  const symbols = valued.holdings.map(({ symbol }) => symbol);
  const { rules } = portfolio;
  const sectorLimits = Object.keys(rules?.sectors ?? {}).length > 0;
  const rulesSet = sectorLimits || Object.keys(rules?.currencies ?? {}).length > 0 || portfolio.holdings.some(({ target }) => target !== undefined);

  const makeups = useMakeups(sectorLimits ? symbols : []);
  const trends = useTrends(symbols);
  const grades = useGrades(symbols);
  const reports = useReports(symbols);
  const followed = useSignalList();
  const logged = useSignalTrades();
  const signals = useSignalCheck(followed.list, logged.trades);
  const markets = useMarkets(followed.list);

  const looks = worthALook(
    {
      valued,
      // Weights take every price.
      drift: loading ? { holdings: [], sectors: [], currencies: [] } : driftOf(valued, exposure(valued, makeups.makeups), rules),
      trends: trends.data?.changes ?? [],
      grades: grades.data?.grades ?? [],
      reports: reports.data ?? [],
      signals: followed.list && logged.trades ? together(followed.list, logged.trades, signals.data?.stocks, markets.flatMap(({ finds }) => finds?.stocks ?? [])) : [],
    },
    new Date(),
  );
  const checks = [
    { what: "The sector limits", error: makeups.error, waiting: makeups.loading },
    {
      what: "The signals",
      error: followed.error ?? logged.error ?? signals.error,
      waiting: followed.list && logged.trades ? hasStocks(followed.list, logged.trades) && signals.isPending : !followed.error && !logged.error,
    },
    ...markets.map(({ name, error, isPending }) => ({ what: `The signals in ${name}`, error, waiting: isPending })),
    // A query with nothing to ask for stays pending.
    ...[
      { what: "The trends", ...trends },
      { what: "The buy zones", ...grades },
      { what: "The report dates", ...reports },
    ].map(({ what, error, isPending }) => ({ what, error, waiting: isPending && symbols.length > 0 })),
  ];
  const waiting = loading || checks.some((each) => each.waiting);
  const missed = [
    ...checks.flatMap(({ what, error }) => (error ? [`${what} weren't checked: ${error.message}`] : [])),
    ...(loading ? [] : notChecked({ valued, sectors: makeups.failed, trends: trends.data, grades: grades.data, signals: signals.data })),
  ];

  return (
    <Part
      title={TITLE}
      command={TITLE}
      className={className}
      more={
        <span role="status" className="text-muted">
          {waiting ? "Checking…" : looks.length > 0 && (
            <>
              {looks.length} <span className="sr-only">{looks.length === 1 ? "thing" : "things"}</span>
            </>
          )}
        </span>
      }
    >
      {looks.length > 0 && (
        <ul className="@container mt-1">
          {(all ? looks : shortList(looks, MOST)).map(({ name, fact, mark, zone, tab, command }) => (
            <li key={`${tab} ${name}`} className="border-t border-line">
              <CommandLink command={command} onOpen={onOpen} title={`Open ${tab}`} className="grid grid-cols-[3rem_minmax(0,1fr)] items-baseline gap-x-2 py-2 hover:bg-hover focus-visible:outline focus-visible:outline-accent @md:grid-cols-[3rem_minmax(0,9.5rem)_minmax(0,1fr)]">
                <span aria-hidden>{zone ? <ZoneBars zone={zone} /> : mark}</span>
                <span className="truncate font-semibold">{name}</span>
                <span className="text-muted @max-md:col-start-2">{fact}</span>
              </CommandLink>
            </li>
          ))}
        </ul>
      )}
      {looks.length > MOST && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="self-start text-link focus-visible:outline focus-visible:outline-accent">
          {all ? "Show fewer" : `Show all ${looks.length}`}
        </button>
      )}
      {!waiting && looks.length === 0 && <p>{missed.length > 0 ? "Nothing in what could be checked." : "Nothing today."}</p>}
      {missed.map((sentence) => (
        <p key={sentence} className="text-xs text-warn">
          {sentence}
        </p>
      ))}
      {!rulesSet && (
        <p className="text-xs text-muted">
          You have no targets or limits yet.{" "}
          <CommandLink command={{ fn: "PORT", args: ["TARGETS"] }} onOpen={onOpen} className="text-link hover:underline">
            Set them in Targets
          </CommandLink>
        </p>
      )}
      <details className="text-xs text-muted">
        <summary className="w-fit cursor-pointer hover:text-foreground focus-visible:outline focus-visible:outline-accent">What gets on this list</summary>
        <ul className="list-disc pl-4">
          <li>A stock your mean reversion rule says to buy, or to sell if you&apos;ve logged buying it, in Signals.</li>
          <li>A holding further from its target than your margin, or a sector or currency over your limit.</li>
          <li>A holding whose trend, or side of its 40-week line, isn&apos;t what it was a week ago.</li>
          <li>A holding whose buy zone isn&apos;t what it was the month before.</li>
          <li>A company that reports within {REPORT_DAYS} days.</li>
        </ul>
        <p>Buy and sell are your rule&apos;s answer, not advice. The rest says what has happened, not what to do about it.</p>
      </details>
    </Part>
  );
}
