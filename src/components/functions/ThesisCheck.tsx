"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { readWeeks, type SignalLabel, summaryRows, type SummaryRow, type ThesisWeek } from "@/lib/thesis";
import type { Mood, Thesis } from "@/lib/types";
import { QuoteLine } from "./QuoteLine";
import { Redrawn } from "./Redrawn";
import { SourceError } from "./SourceError";
import { ThesisChart } from "./ThesisChart";

// The server keeps a symbol's weeks for 9 minutes.
const REFRESH = 10 * 60_000;
// The inputs move once a day.
const MOOD_REFRESH = 60 * 60_000;
const NO_MOOD: Mood = { parts: [] };

const BUY_RULE =
  "BUY: pullback in an uptrend. Price is above a rising 40-week line and this week touched the lower Bollinger Band or RSI fell to 40 or below. In the 2026-10-17 test this was followed by about +3% over the next half-year vs an ordinary week. A prompt to look closer, not an order.";
const VOL_RULE =
  "VOL: heavy buying in an uptrend. An up week closing in the top half of its range on more than 2x the 20-week average volume, while price is above a rising 40-week line. In the 2026-10-18 test this was followed by about +7% over the next half-year and +12% over the next year vs an ordinary week. A prompt to look closer, not an order.";
const RULES: Record<SignalLabel, string> = { BUY: BUY_RULE, VOL: VOL_RULE, "BUY+VOL": `${BUY_RULE} ${VOL_RULE}` };
const MOMENTUM_RULE =
  "Strong momentum: the week closed above the upper band with RSI at 70 or higher. Followed by better than average returns in the test, so it is not a reason on its own to trim.";

/** What the summary's rows are called here, where there's room for words. */
const LABELS: Record<string, string> = {
  "vs 40w line": "Against its 40-week line",
  "12m return": "Return in 12 months",
  "Rel. strength": "Strength",
  "From 52w high": "From its 52-week high",
  "Earnings weeks vs mkt": "Earnings weeks, against the market",
};

/** What the signals on a week mean, if it has any. */
function ruleFor(week: ThesisWeek | undefined): string | undefined {
  if (!week) return undefined;
  const rules = [week.label && RULES[week.label], week.momentum && MOMENTUM_RULE].filter(Boolean);
  return rules.length > 0 ? rules.join(" ") : undefined;
}

/** A symbol's weeks, and what the indicators say about each. */
export function useThesis(symbol: string) {
  const thesis = useQuery({
    queryKey: ["thesis", symbol],
    queryFn: () => fetchApi<Thesis>(`/api/thesis?symbol=${encodeURIComponent(symbol)}`),
    refetchInterval: pollEvery(REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });
  const weeks = useMemo(() => (thesis.data ? readWeeks(thesis.data) : []), [thesis.data]);
  return { thesis, weeks };
}

/** THS: the weekly trend, strength against the market, Bollinger Bands, RSI and buy signals. */
export function ThesisCheck({ symbol }: { symbol: string }) {
  const [hovered, setHovered] = useState<number>();
  const { thesis, weeks } = useThesis(symbol);
  const mood = useQuery({
    queryKey: ["mood"],
    queryFn: () => fetchApi<Mood>("/api/mood"),
    refetchInterval: pollEvery(MOOD_REFRESH),
    staleTime: MOOD_REFRESH,
  });
  const rule = ruleFor(weeks.find((week) => week.bar.time === hovered));

  return (
    <div className="@container -m-(--pad) flex min-h-[calc(100cqh+2*var(--pad))] flex-col gap-2 *:mx-(--pad) *:first:mt-(--pad)">
      <QuoteLine symbol={symbol} />
      {thesis.isPending && (
        <p role="status" className="text-muted">
          Loading weekly history…
        </p>
      )}
      {thesis.isError && !thesis.data && <SourceError error={thesis.error} />}
      {thesis.data && weeks.length === 0 && (
        <p role="status" className="text-muted">
          No price history for {symbol}.
        </p>
      )}
      {thesis.data && weeks.length > 0 && (
        <>
          {/* Above the chart, to be read first in a small panel, and beside it in a wide one. */}
          <div className="mx-0! mt-0! flex flex-1 flex-col @4xl:flex-row-reverse">
            <Summary rows={summaryRows(thesis.data, weeks, mood.data ?? (mood.isError ? NO_MOOD : undefined))} />
            <div className="flex min-w-0 flex-1 flex-col gap-2 p-(--pad)">
              {/* Keeps a usable size in a short panel, which then scrolls to it. */}
              <div className="relative min-h-72 flex-1">
                <Redrawn>
                  <ThesisChart weeks={weeks} market={thesis.data.benchmark.name} label={`${symbol} weekly chart`} onHover={setHovered} />
                </Redrawn>
                {rule && (
                  <p className="pointer-events-none absolute top-1 right-16 left-1 z-10 rounded-sm bg-panel/90 px-1.5 py-0.5 text-xs">{rule}</p>
                )}
              </div>
              <p className="text-xs text-muted">Weekly. Strength is above 0 while it beats the {thesis.data.benchmark.name}. Point at a mark for its rule.</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** The indicator's table: in columns in a narrow panel, or down the side of the chart in a wide one. */
function Summary({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="grid shrink-0 grid-cols-1 gap-x-8 border-border px-(--pad) pt-1 @lg:grid-cols-2 @4xl:block @4xl:w-80 @4xl:border-l">
      {rows.map(({ label, value, tone, title }) => (
        <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 @4xl:py-2.5">
          <dt className="text-muted">{LABELS[label] ?? label}</dt>
          <dd title={title} className={`shrink-0 font-semibold whitespace-pre ${label === "Trend" && tone === "down" ? "text-warn" : ""}`}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
