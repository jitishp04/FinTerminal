"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import {
  backtest,
  comparedSince,
  DCA_TYPES,
  GRADE_AFTER,
  gradeMonths,
  type MonthVerdict,
  type PlanResult,
  verdictReason,
  WINDOW_YEARS,
  windowStats,
  ZONES,
  type ZoneId,
  zoneStats,
} from "@/lib/dca";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatDay, formatInteger, formatMonth, formatPercent, formatPrice } from "@/lib/format";
import { typeLabel } from "@/lib/keyStats";
import type { History } from "@/lib/types";
import { DcaChart, ZoneName } from "./DcaChart";
import { FIELD } from "./portfolioLook";
import { QuoteLine } from "./QuoteLine";
import { Redrawn } from "./Redrawn";
import { SourceError } from "./SourceError";
import { Toggle } from "./Toggle";

// The server holds a history for 4 hours; it changes once a day.
const FRESH = 4 * 60 * 60_000;
const ZONE_ORDER: ZoneId[] = ["4X", "3X", "2X", "1X", "LIGHT_TRIM", "STRONG_TRIM"];
const FIGURES = "w-full text-right whitespace-nowrap [&_td]:py-(--row) [&_td]:pl-4 [&_th]:py-(--row) [&_th]:font-normal [&_tr]:border-b [&_tr]:border-line [&_thead_tr]:border-border";

const share = (fraction: number) => `${formatPrice(100 * fraction, 0)}%`;
const money = (value: number) => formatPrice(value, 2);

/** Every daily close of a symbol, where they're needed. */
export const useHistory = (symbol: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["history", symbol],
    queryFn: () => fetchApi<History>(`/api/history?symbol=${encodeURIComponent(symbol)}`),
    // Asked again only after a failure.
    refetchInterval: pollEvery(false),
    staleTime: FRESH,
  });

/** DCA: this month's buy zone, a multiple of your normal amount, and how following the zones did against plain monthly DCA. */
export function DcaOptimizer({ symbol }: { symbol: string }) {
  const history = useHistory(symbol);

  let body: ReactNode;
  if (history.isPending) {
    body = (
      <p role="status" className="text-muted">
        Loading price history…
      </p>
    );
  } else if (history.isError) {
    body = <SourceError error={history.error} />;
  } else if (!DCA_TYPES.has(history.data.type)) {
    body = (
      <p role="status" className="text-muted">
        DCA works on stocks, ETFs, mutual funds and indices. {symbol} is a {typeLabel(history.data.type).toLowerCase()}.
      </p>
    );
  } else if (history.data.days.length === 0) {
    body = (
      <p role="status" className="text-muted">
        Yahoo has no daily closes for {symbol}.
      </p>
    );
  } else {
    body = <Optimizer history={history.data} />;
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <QuoteLine symbol={symbol} />
      {body}
    </div>
  );
}

function Optimizer({ history }: { history: History }) {
  const [baselineText, setBaselineText] = useState("100");
  const [reinvest, setReinvest] = useState(true);
  const [hovered, setHovered] = useState<string>();
  const isIndex = history.type === "INDEX";
  const withDividends = reinvest && !isIndex;
  const baseline = Number(baselineText);

  const verdicts = useMemo(() => gradeMonths(history.days), [history]);
  const stats = useMemo(() => zoneStats(verdicts), [verdicts]);
  const windows = useMemo(
    () => windowStats(history.days, history.dividends, verdicts, withDividends, WINDOW_YEARS),
    [history, verdicts, withDividends],
  );
  const result = useMemo(
    () => (baseline > 0 ? backtest(history.days, history.dividends, verdicts, baseline, withDividends) : undefined),
    [history, verdicts, baseline, withDividends],
  );
  const latest = verdicts[verdicts.length - 1];
  const since = comparedSince(verdicts);
  const pointed = verdicts.find((verdict) => verdict.month === hovered);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-4">
      <Verdict verdict={latest} since={since} baseline={baseline > 0 ? baseline : undefined} currency={history.currency} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex items-center gap-1.5">
          <span className="text-muted">Your normal amount</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={baselineText}
            onChange={(e) => setBaselineText(e.target.value)}
            aria-invalid={!(baseline > 0)}
            className={`w-20 text-right ${FIELD}`}
          />
          <span className="text-muted">{history.currency} a month</span>
        </label>
        {isIndex ? (
          <span className="text-xs text-muted">Indices pay no dividends, so this is price only.</span>
        ) : (
          <Toggle pressed={reinvest} onClick={() => setReinvest(!reinvest)}>
            Reinvest dividends
          </Toggle>
        )}
        {!(baseline > 0) && (
          <span role="alert" className="text-down">
            Enter an amount above 0.
          </span>
        )}
      </div>

      {/* Keeps a usable size in a short panel, which then scrolls to it. */}
      <div className="relative min-h-64 flex-1">
        <Redrawn>
          <DcaChart verdicts={verdicts} label={`${history.symbol} month-end closes with each month's zone`} onHover={setHovered} />
        </Redrawn>
        {pointed && (
          <p className="pointer-events-none absolute top-1 right-16 left-1 z-10 rounded-sm bg-panel/90 px-1.5 py-0.5 text-xs">
            {formatMonth(pointed.date)}: {pointed.graded ? ZONES[pointed.zone].label : "not graded yet"}, {share(pointed.drawdown)} below its 52-week high
            {pointed.premium !== undefined && `, ${formatPercent(100 * pointed.premium).replace(/\.\d+%/, "%")} against its 10-month average`}.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-x-12 gap-y-5 @4xl:flex-row">
        <Zones stats={stats} />
        {result && <Comparison zoned={result.zoned} plain={result.plain} from={result.from} />}
      </div>
      <Windows windows={windows} />

      <p className="max-w-[100ch] text-xs text-muted">
        Each month is graded at its last close against the stock&apos;s own earlier month-ends, never later ones: 2X, 3X and
        4X when its drawdown from the 52-week high is deeper than 70%, 85% or 95% of them; a trim when its premium over the
        10-month average is higher than 85% or 95%. A month needs {GRADE_AFTER + 10} months of history first. The backtest
        acts on each verdict the next trading day, buys nothing in trim months, and compares the same money spread evenly.
        Past results on Yahoo&apos;s prices, not a recommendation or a forecast.
      </p>
    </div>
  );
}

function Verdict({ verdict, since, baseline, currency }: { verdict: MonthVerdict; since?: string; baseline?: number; currency?: string }) {
  const { zone, falling } = verdict;
  const multiple = ZONES[zone].multiple;
  const reason = verdictReason(verdict, since);
  return (
    <section aria-label="This month's verdict" className="flex flex-col gap-1">
      <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xl font-semibold tracking-tight">
        <ZoneName zone={zone} />
        {baseline !== undefined && (
          <span>
            {multiple === 0 ? "Nothing this month" : `${formatPrice(multiple * baseline, 2)} ${currency ?? ""} this month`}
            {multiple > 0 && (
              <span className="ml-2 text-sm font-normal tracking-normal text-muted">
                {multiple} × {formatPrice(baseline, 2)}
              </span>
            )}
          </span>
        )}
      </p>
      <p className="text-muted">
        {reason} As of {formatDay(verdict.date)}, the month so far.
      </p>
      {falling && <p className="text-warn">Still falling: below a falling 10-month average.</p>}
    </section>
  );
}

function Zones({ stats }: { stats: ReturnType<typeof zoneStats> }) {
  if (stats.graded === 0) return null;
  return (
    <section aria-label="Months in each zone" className="flex flex-col gap-1 @4xl:w-80">
      <h2 className="border-b border-border pb-(--row) font-semibold">Months in each zone</h2>
      <table className={FIGURES}>
        <tbody>
          {ZONE_ORDER.map((zone) => (
            <tr key={zone}>
              <th scope="row" className="text-left">
                <ZoneName zone={zone} />
              </th>
              <td>{formatInteger(stats.counts[zone])}</td>
              <td className="text-muted">{share(stats.counts[zone] / stats.graded)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stats.averageBuyRun !== undefined && (
        <p className="text-xs text-muted">A run of 2X to 4X months lasted {formatPrice(stats.averageBuyRun, 1)} months on average.</p>
      )}
    </section>
  );
}

function Comparison({ zoned, plain, from }: { zoned: PlanResult; plain: PlanResult; from: string }) {
  const rows: [string, (plan: PlanResult) => ReactNode][] = [
    ["Buys", (plan) => formatInteger(plan.buys)],
    ["Money in", (plan) => money(plan.invested)],
    ["Value", (plan) => money(plan.value)],
    [
      "Gain",
      (plan) => (
        <Signed value={plan.value - plan.invested}>
          {formatChange(plan.value - plan.invested, 2)}
          {/* On its own line until the panel is wide: decades of gains make long numbers. */}
          <span className="block @6xl:inline"> ({formatPercent(100 * (plan.value / plan.invested - 1))})</span>
        </Signed>
      ),
    ],
    ["Return a year", (plan) => (plan.xirr === undefined ? "—" : <Signed value={plan.xirr}>{formatPercent(plan.xirr)}</Signed>)],
    ["Average cost", (plan) => formatPrice(plan.averageCost)],
  ];
  return (
    <section aria-label="Backtest" className="flex min-w-0 flex-1 flex-col gap-1">
      <table className={FIGURES}>
        <thead>
          <tr>
            <th scope="col" className="text-left font-semibold! whitespace-normal @6xl:whitespace-nowrap">
              The same money since {formatDay(from)}
            </th>
            <th scope="col" className="whitespace-normal text-muted">
              Following the zones
            </th>
            <th scope="col" className="whitespace-normal text-muted">
              Plain monthly
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, cell]) => (
            <tr key={label}>
              <th scope="row" className="text-left text-muted">
                {label}
              </th>
              <td>{cell(zoned)}</td>
              <td>{cell(plain)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Windows({ windows }: { windows: ReturnType<typeof windowStats> }) {
  const shown = windows.filter((window) => window.windows > 0);
  if (shown.length === 0) return null;
  return (
    <p>
      <span className="text-muted">Following the zones ended with more than plain DCA in </span>
      {shown.map((window, i) => (
        <span key={window.years}>
          {i > 0 && <span className="text-muted"> · </span>}
          {share(window.ahead / window.windows)} <span className="text-muted">of {formatInteger(window.windows)} {window.years}-year windows</span>
        </span>
      ))}
      <span className="text-muted">.</span>
    </p>
  );
}

function Signed({ value, children }: { value: number; children: ReactNode }) {
  return <span className={value > 0 ? "text-up" : value < 0 ? "text-down" : undefined}>{children}</span>;
}
