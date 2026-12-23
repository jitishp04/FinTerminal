"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import {
  histogram,
  netDebt,
  percentile,
  prefill,
  type Range,
  type Ranges,
  type Rates,
  RISK_PREMIUM,
  RUNS,
  SEED,
  simulate,
  valuePerShare,
  YEARS,
} from "@/lib/dcf";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatDay, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import type { DcfInputs, DcfUnfit } from "@/lib/types";
import { MacroError } from "./MacroError";
import { BUTTON, FIELD } from "./portfolioLook";
import { Fact } from "./Totals";

// The price moves; the filings and the Treasury yield barely do.
const REFRESH = 10 * 60_000;
const BINS = 40;

const dollars = (value: number) => `${value < 0 ? "-" : ""}$${formatPrice(Math.abs(value), 2)}`;
const millions = (value: number) => `${value < 0 ? "-" : ""}$${formatInteger(Math.abs(value) / 1e6)}M`;

/** DCF: a range of values per share from discounted free cash flow, against the price. */
export function DcfValuation({ symbol }: { symbol: string }) {
  const dcf = useQuery({
    queryKey: ["dcf", symbol],
    queryFn: () => fetchApi<DcfInputs | DcfUnfit>(`/api/dcf?symbol=${encodeURIComponent(symbol)}`),
    refetchInterval: pollEvery(REFRESH),
    staleTime: REFRESH,
  });

  if (dcf.isPending) {
    return (
      <p role="status" className="text-muted">
        Loading filings and prices…
      </p>
    );
  }
  if (dcf.isLoadingError) return <MacroError error={dcf.error} />;
  if ("reason" in dcf.data) {
    return (
      <p role="status" className="text-muted">
        {dcf.data.reason}
      </p>
    );
  }
  // Keyed, so another company starts from its own ranges.
  return <Valuation key={symbol} inputs={dcf.data} />;
}

const RATES: { key: keyof Rates; label: string }[] = [
  { key: "growth", label: "Growth, year 1" },
  { key: "terminal", label: "Terminal growth" },
  { key: "discount", label: "Discount rate" },
];

const ENDS = ["low", "likely", "high"] as const;

type RangeText = Record<keyof Rates, Record<keyof Range, string>>;

const toText = (ranges: Ranges) =>
  Object.fromEntries(
    Object.entries(ranges).map(([key, range]) => [key, { low: String(range.low), likely: String(range.likely), high: String(range.high) }]),
  ) as RangeText;

/** The ranges as numbers, or what's wrong with them. */
function parse(text: RangeText): { ranges: Ranges } | { problem: string } {
  const ranges = {} as Ranges;
  for (const { key, label } of RATES) {
    const range = { low: Number(text[key].low), likely: Number(text[key].likely), high: Number(text[key].high) };
    if (![range.low, range.likely, range.high].every((v) => text[key].low !== "" && Number.isFinite(v))) {
      return { problem: `${label} needs a number in each box.` };
    }
    if (!(range.low <= range.likely && range.likely <= range.high)) return { problem: `${label} needs low ≤ likely ≤ high.` };
    ranges[key] = range;
  }
  if (ranges.terminal.likely >= ranges.discount.likely) {
    return { problem: "Likely terminal growth has to be below the likely discount rate." };
  }
  return { ranges };
}

type Outcome = { problem: string } | { base: number; values: number[] };

function Valuation({ inputs }: { inputs: DcfInputs }) {
  const prefilled = useMemo(() => prefill(inputs), [inputs]);
  const [text, setText] = useState(() => toText(prefilled));

  const result = useMemo((): Outcome => {
    const parsed = parse(text);
    if ("problem" in parsed) return parsed;
    const start = { freeCashFlow: inputs.freeCashFlow.value, netDebt: netDebt(inputs.balance), shares: inputs.shares.value };
    try {
      return { base: valuePerShare(start, likely(parsed.ranges)), values: simulate(start, parsed.ranges) };
    } catch (error) {
      return { problem: (error as Error).message };
    }
  }, [text, inputs]);

  const edit = (key: keyof Rates, end: keyof Range, value: string) => setText({ ...text, [key]: { ...text[key], [end]: value } });

  return (
    <div className="@container -m-(--pad)">
      {/* The result stays in view beside the assumptions it follows from. */}
      <div className="grid min-h-[calc(100cqh+2*var(--pad))] grid-cols-[minmax(0,1fr)] @4xl:grid-cols-2">
        <div className="p-(--pad)">
          <div className="flex flex-col gap-5 @4xl:sticky @4xl:top-(--pad)">
            {"values" in result ? (
              <Results inputs={inputs} base={result.base} values={result.values} />
            ) : (
              <p role="alert" className="text-warn">
                {result.problem}
              </p>
            )}
            <p className="text-xs text-muted">
              Estimates from these assumptions, not a recommendation or a forecast. {formatInteger(RUNS)} runs, seed {SEED}, each
              drawing the three rates from triangular distributions on their ranges; a draw with terminal growth at or above
              the discount rate is drawn again. Growth fades in a straight line to terminal growth by year {YEARS}, and cash
              flows are discounted at each year&apos;s end.
            </p>
          </div>
        </div>

        <div className="border-t border-border @4xl:border-t-0 @4xl:border-l">
          <section aria-label="Assumptions" className="p-(--pad)">
            <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,4rem)] items-baseline gap-x-2 border-b border-border pb-(--row) text-right text-muted">
              <h2 className="text-left font-semibold text-foreground">
                Assumptions, in % a year
                <button type="button" onClick={() => setText(toText(prefilled))} className={`${BUTTON} ml-2 font-normal`}>
                  Reset
                </button>
              </h2>
              {ENDS.map((end) => (
                <span key={end} aria-hidden>
                  {end}
                </span>
              ))}
            </div>
            {RATES.map(({ key, label }) => (
              <div key={key} role="group" aria-label={label} className="grid grid-cols-[minmax(0,1fr)_repeat(3,4rem)] items-baseline gap-x-2 border-b border-line py-2">
                <span className="font-semibold">{label}</span>
                {ENDS.map((end) => (
                  <input
                    key={end}
                    type="number"
                    inputMode="decimal"
                    step={0.1}
                    aria-label={`${label}, ${end}`}
                    value={text[key][end]}
                    onChange={(e) => edit(key, end, e.target.value)}
                    className={`text-right ${FIELD}`}
                  />
                ))}
                <p className="col-span-full mt-1 text-xs text-muted">{rateSource(key, inputs)}</p>
              </div>
            ))}
          </section>

          <section aria-label="Starting point" className="border-t border-border p-(--pad)">
            <h2 className="font-semibold">Where it starts, from filings and prices</h2>
            <dl>
              {startingPoint(inputs).map(([label, value, source]) => (
                <div key={label} className="border-line py-2 not-last:border-b">
                  <div className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                  <dd className="text-xs text-pretty text-muted">{source}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}

const likely = (ranges: Ranges): Rates => ({
  growth: ranges.growth.likely,
  terminal: ranges.terminal.likely,
  discount: ranges.discount.likely,
});

function rateSource(key: keyof Rates, { revenue, riskFree, beta }: DcfInputs): string {
  if (key === "growth") {
    return revenue.length > 1
      ? `From revenue, ${revenue[0].period}–${revenue[revenue.length - 1].period} (SEC): its slowest year, compound rate and fastest year.`
      : "Not enough revenue history to go on: a placeholder.";
  }
  if (key === "terminal") return "A long-run rate, about inflation: no company outgrows the economy for ever.";
  const betaText = beta === undefined ? "a beta of 1, as Yahoo has none" : `beta ${formatPrice(beta, 2)} (Yahoo)`;
  return `10-year Treasury ${formatPrice(riskFree.value, 2)}% (FRED, ${formatDay(riskFree.date)}) + ${betaText} × an equity risk premium of ${RISK_PREMIUM.low}, ${RISK_PREMIUM.likely} or ${RISK_PREMIUM.high}%.`;
}

function startingPoint({ freeCashFlow, balance, shares, price, currency }: DcfInputs): [string, string, string][] {
  const debt = balance.currentDebt + balance.longTermDebt;
  return [
    [
      "Free cash flow",
      millions(freeCashFlow.value),
      `Operating cash flow ${millions(freeCashFlow.operatingCashFlow)} less capital expenditures ${millions(freeCashFlow.capitalExpenditures)}, ${freeCashFlow.period} (SEC).`,
    ],
    [
      "Net debt",
      millions(netDebt(balance)),
      `Debt ${millions(debt)} (current ${millions(balance.currentDebt)}, long-term ${millions(balance.longTermDebt)}) less cash ${millions(balance.cash)} and short-term investments ${millions(balance.shortTermInvestments)}, ${formatDay(balance.date)} (SEC). Leases and commercial paper aren't counted.`,
    ],
    ["Diluted shares", `${formatInteger(shares.value / 1e6)}M`, `${shares.period} (SEC).`],
    ["Price", dollars(price), `Yahoo${currency && currency !== "USD" ? `, in ${currency}: the filings are in USD` : ""}.`],
  ];
}

function Results({ inputs, base, values }: { inputs: DcfInputs; base: number; values: number[] }) {
  const { price } = inputs;
  const above = values.filter((v) => v > price).length / values.length;
  const [p10, p50, p90] = [10, 50, 90].map((p) => percentile(values, p));
  return (
    <section aria-label="Estimated value" className="flex flex-col gap-4">
      <dl className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <dt className="text-muted">Estimated value of a share</dt>
          <dd className="mt-1 text-[2rem] leading-none font-semibold tracking-tight">{dollars(base)}</dd>
        </div>
        <Fact name="Price" value={dollars(price)} />
        <Fact name="Against the price" value={formatPercent(100 * (base / price - 1))} />
        <Fact name="Runs above the price" value={`${formatPrice(100 * above, 0)}%`} />
      </dl>
      <Histogram values={values} price={price} base={base} />
      <p>
        Eight runs in ten land between {dollars(p10)} and {dollars(p90)}, and half are under {dollars(p50)}.
      </p>
    </section>
  );
}

/** The middle 98% of runs, those above the price brighter, with the price and the base case marked. */
function Histogram({ values, price, base }: { values: number[]; price: number; base: number }) {
  const from = percentile(values, 1);
  const to = percentile(values, 99);
  if (to <= from) {
    return <p className="text-muted">Every run gives {dollars(from)}: the ranges have no spread.</p>;
  }
  const counts = histogram(values, from, to, BINS);
  const tallest = Math.max(...counts, 1);
  const at = (value: number) => (BINS * (value - from)) / (to - from);
  const priceAt = at(price);
  const inView = priceAt >= 0 && priceAt <= BINS;
  return (
    <figure className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${BINS} 100`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Histogram of ${formatInteger(values.length)} simulated values of a share, from ${dollars(from)} to ${dollars(to)}.`}
        className="h-44 w-full border-b border-border"
      >
        {counts.map((count, i) => (
          <rect key={i} x={i + 0.08} width={0.84} y={100 - (96 * count) / tallest} height={(96 * count) / tallest} fill="var(--foreground)" fillOpacity={i + 0.5 > priceAt ? 0.62 : 0.24} />
        ))}
        <Marker at={at(base)} dashed />
        {inView && <Marker at={priceAt} />}
      </svg>
      <figcaption className="flex justify-between gap-3 text-xs text-muted">
        <span>{dollars(from)}</span>
        <span className="flex flex-wrap justify-center gap-x-4">
          <Key>The price{inView ? "" : priceAt > BINS ? ", above every run shown" : ", below every run shown"}</Key>
          <Key dashed>The estimate</Key>
        </span>
        <span>{dollars(to)}</span>
      </figcaption>
    </figure>
  );
}

const Marker = ({ at, dashed = false }: { at: number; dashed?: boolean }) => (
  <line x1={at} x2={at} y1={0} y2={100} stroke="var(--foreground)" strokeWidth={2} strokeDasharray={dashed ? "4 3" : undefined} vectorEffect="non-scaling-stroke" />
);

const Key = ({ dashed = false, children }: { dashed?: boolean; children: ReactNode }) => (
  <span className="flex items-center gap-1.5">
    <svg aria-hidden width={2} height={14}>
      <line x1={1} x2={1} y2={14} stroke="var(--foreground)" strokeWidth={2} strokeDasharray={dashed ? "4 3" : undefined} />
    </svg>
    {children}
  </span>
);
