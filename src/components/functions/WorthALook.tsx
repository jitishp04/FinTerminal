import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Command } from "@/lib/commands";
import { exposure } from "@/lib/exposure";
import { fetchApi } from "@/lib/fetchApi";
import type { Portfolio, ValuedPortfolio } from "@/lib/portfolio";
import { driftOf } from "@/lib/targets";
import { notChecked, REPORT_DAYS, shortList, type TrendChanges, worthALook } from "@/lib/worthALook";
import { CommandLink } from "../PageLink";
import { Part } from "./Part";
import { useMakeups } from "./PortfolioExposure";
import { useGrades } from "./usePortfolio";
import { useReports } from "./useReports";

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

/** What has happened to your holdings, each line opening the tab that shows it. The lines come as each check finishes. */
export function WorthALook({ portfolio, valued, loading, className, onOpen }: WorthALookProps) {
  const [all, setAll] = useState(false);
  const symbols = valued.holdings.map(({ symbol }) => symbol);
  const { rules } = portfolio;
  const sectorLimits = Object.keys(rules?.sectors ?? {}).length > 0;
  const rulesSet = sectorLimits || Object.keys(rules?.currencies ?? {}).length > 0 || portfolio.holdings.some(({ target }) => target !== undefined);

  const makeups = useMakeups(sectorLimits ? symbols : []);
  const list = symbols.toSorted();
  const trends = useQuery({
    queryKey: ["trends", list],
    queryFn: () => fetchApi<TrendChanges>(`/api/trends?symbols=${list.map(encodeURIComponent).join(",")}`),
    enabled: list.length > 0,
    staleTime: 10 * 60_000,
  });
  const grades = useGrades(symbols);
  const reports = useReports(symbols);

  const looks = worthALook(
    {
      valued,
      // Weights take every price.
      drift: loading ? { holdings: [], sectors: [], currencies: [] } : driftOf(valued, exposure(valued, makeups.makeups), rules),
      trends: trends.data?.changes ?? [],
      grades: grades.data?.grades ?? [],
      reports: reports.data ?? [],
    },
    new Date(),
  );
  const checks = [
    { what: "The sector limits", error: makeups.error, waiting: makeups.loading },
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
    ...(loading ? [] : notChecked({ valued, sectors: makeups.failed, trends: trends.data, grades: grades.data })),
  ];

  return (
    <Part
      title={TITLE}
      command={TITLE}
      className={className}
      more={
        <span role="status" className="text-xs text-muted">
          {waiting ? "Checking…" : looks.length > 0 && (looks.length === 1 ? "1 thing" : `${looks.length} things`)}
        </span>
      }
    >
      {looks.length > 0 && (
        <ul className="border-b border-border">
          {(all ? looks : shortList(looks, MOST)).map(({ name, fact, tab, command }) => (
            <li key={`${tab} ${name}`} className="border-t border-border">
              <CommandLink command={command} onOpen={onOpen} className="flex items-baseline gap-3 py-(--row) hover:bg-hover focus-visible:outline focus-visible:outline-accent">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{name}</span>
                  <span className="block">{fact}</span>
                </span>
                <span className="shrink-0 text-xs text-link">{tab}</span>
              </CommandLink>
            </li>
          ))}
        </ul>
      )}
      {looks.length > MOST && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="self-start text-link hover:underline focus-visible:outline focus-visible:outline-accent">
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
          <li>A holding further from its target than your margin, or a sector or currency over your limit.</li>
          <li>A holding whose trend, or side of its 40-week line, isn&apos;t what it was a week ago.</li>
          <li>A holding whose buy zone isn&apos;t what it was the month before.</li>
          <li>A company that reports within {REPORT_DAYS} days.</li>
        </ul>
        <p>It says what has happened, not what to do about it.</p>
      </details>
    </Part>
  );
}
