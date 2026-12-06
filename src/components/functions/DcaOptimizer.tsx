"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import { backtest, GRADE_AFTER, gradeMonths, type MonthVerdict, type PlanResult, windowStats, ZONES, type ZoneId, zoneStats } from "@/lib/dca";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { typeLabel } from "@/lib/keyStats";
import type { History } from "@/lib/types";
import { DcaChart, ZoneName } from "./DcaChart";
import { QUOTE_TABLE } from "./quotes";
import { QuoteLine } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { Toggle } from "./Toggle";

// The server holds a history for 4 hours; it changes once a day.
const FRESH = 4 * 60 * 60_000;
const SUPPORTED = new Set(["EQUITY", "ETF", "MUTUALFUND", "INDEX"]);
const WINDOW_YEARS = [1, 3, 5, 10];
const ZONE_ORDER: ZoneId[] = ["4X", "3X", "2X", "1X", "LIGHT_TRIM", "STRONG_TRIM"];
const FIELD = "rounded-sm border border-border bg-panel px-1.5 py-0.5 focus:border-amber focus:outline-none";

const share = (fraction: number) => `${formatPrice(100 * fraction, 0)}%`;
const money = (value: number) => formatPrice(value, 2);
const monthName = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const dayName = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** DCA: this month's buy zone, a multiple of your normal amount, and how following the zones did against plain monthly DCA. */
export function DcaOptimizer({ symbol }: { symbol: string }) {
  const history = useQuery({
    queryKey: ["history", symbol],
    queryFn: () => fetchApi<History>(`/api/history?symbol=${encodeURIComponent(symbol)}`),
    // Asked again only after a failure.
    refetchInterval: pollEvery(false),
    staleTime: FRESH,
  });

  let body: ReactNode;
  if (history.isPending) {
    body = (
      <p role="status" className="text-muted">
        Loading price history…
      </p>
    );
  } else if (history.isError) {
    body = <SourceError error={history.error} />;
  } else if (!SUPPORTED.has(history.data.type)) {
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
    <div className="flex h-full flex-col gap-1.5">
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
  const since = verdicts.find((verdict) => verdict.premium !== undefined)?.month.slice(0, 4);
  const pointed = verdicts.find((verdict) => verdict.month === hovered);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-2">
      <Verdict verdict={latest} since={since} baseline={baseline > 0 ? baseline : undefined} currency={history.currency} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-1.5">
          <span className="text-muted">Baseline</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={baselineText}
            onChange={(e) => setBaselineText(e.target.value)}
            aria-invalid={!(baseline > 0)}
            className={`w-20 ${FIELD}`}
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
            Enter a baseline above 0.
          </span>
        )}
      </div>

      {/* Keeps a usable size in a short panel, which then scrolls to it. */}
      <div className="relative min-h-48 flex-1">
        <DcaChart verdicts={verdicts} label={`${history.symbol} month-end closes with each month's zone`} onHover={setHovered} />
        {pointed && (
          <p className="pointer-events-none absolute top-1 right-16 left-1 z-10 rounded-sm bg-panel/90 px-1.5 py-0.5 text-xs">
            {monthName.format(new Date(pointed.date))}: {pointed.graded ? ZONES[pointed.zone].label : "not graded yet"}, {share(pointed.drawdown)} below its 52-week high
            {pointed.premium !== undefined && `, ${formatPercent(100 * pointed.premium).replace(/\.\d+%/, "%")} against its 10-month average`}.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 @3xl:flex-row">
        <Zones stats={stats} />
        {result && <Comparison zoned={result.zoned} plain={result.plain} from={result.from} />}
      </div>
      <Windows windows={windows} />

      <p className="text-xs text-muted">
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
  const { zone, graded, drawdown, drawdownRank, premium, premiumRank, falling } = verdict;
  const multiple = ZONES[zone].multiple;
  let reason: string;
  if (!graded) {
    reason = `Not enough history to grade: it takes ${GRADE_AFTER + 10} months of closes, so the plan buys 1X until then.`;
  } else if (multiple >= 2) {
    reason = `${share(drawdown)} below its 52-week high: deeper than ${share(drawdownRank!)} of its month-ends since ${since}.`;
  } else if (multiple === 0) {
    reason = `${share(premium!)} above its 10-month average: higher than ${share(premiumRank!)} of its month-ends since ${since}. The backtest buys nothing in a trim month.`;
  } else {
    reason = `${share(drawdown)} below its 52-week high and ${formatPercent(100 * (premium ?? 0)).replace(/\.\d+%/, "%")} against its 10-month average: neither unusual for it.`;
  }
  return (
    <section aria-label="This month's verdict" className="flex flex-col gap-0.5">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <ZoneName zone={zone} className="text-base font-semibold" />
        <span className="text-xs text-muted">as of {dayName.format(new Date(verdict.date))}, the month so far</span>
        {baseline !== undefined && (
          <span>
            {multiple === 0 ? "Nothing this month" : `${formatPrice(multiple * baseline, 2)} ${currency ?? ""} this month`}
            <span className="text-muted">
              {" "}
              ({multiple} × {formatPrice(baseline, 2)})
            </span>
          </span>
        )}
      </p>
      <p className="text-muted">{reason}</p>
      {falling && <p className="text-amber">Still falling: below a falling 10-month average.</p>}
    </section>
  );
}

function Zones({ stats }: { stats: ReturnType<typeof zoneStats> }) {
  if (stats.graded === 0) return null;
  return (
    <section aria-label="Months in each zone" className="flex flex-col gap-0.5 @3xl:w-64">
      <h3 className="text-xs tracking-wider text-muted uppercase">Months in each zone</h3>
      <table className={QUOTE_TABLE}>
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
          <span className="block @2xl:inline"> ({formatPercent(100 * (plan.value / plan.invested - 1))})</span>
        </Signed>
      ),
    ],
    ["Return a year", (plan) => (plan.xirr === undefined ? "—" : <Signed value={plan.xirr}>{formatPercent(plan.xirr)}</Signed>)],
    ["Average cost", (plan) => formatPrice(plan.averageCost)],
  ];
  return (
    <section aria-label="Backtest" className="flex min-w-0 flex-1 flex-col gap-0.5">
      <h3 className="text-xs tracking-wider text-muted uppercase">Since {dayName.format(new Date(from))}, the same money</h3>
      <table className={QUOTE_TABLE}>
        <thead className="text-xs text-muted">
          <tr className="border-b border-border">
            <th scope="col" />
            <th scope="col" className="whitespace-normal">
              Following the zones
            </th>
            <th scope="col" className="whitespace-normal">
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
