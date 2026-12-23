"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import type { IndexFailure, IndexValuation, Multiple, Valuation } from "@/lib/types";
import { SourceError } from "./SourceError";
import { type Column, NAME, Table } from "./Table";

// The server keeps the members' figures for 9 minutes.
const REFRESH = 10 * 60_000;

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const isFailure = (index: IndexValuation | IndexFailure): index is IndexFailure => "error" in index;
const pe = (multiple: Multiple) => (multiple.pe === undefined ? "—" : formatPrice(multiple.pe, 1));
const eps = (multiple: Multiple) => (multiple.eps === undefined ? "—" : formatPrice(multiple.eps, 2));
/** 1 / P/E, in %. */
const earningsYield = (multiple: Multiple) => (multiple.pe === undefined ? undefined : 100 / multiple.pe);

/** VAL: the S&P 500's and Nasdaq-100's P/E and EPS, trailing and forward, and their earnings yield against Treasuries. */
export function MarketValuation() {
  const valuation = useQuery({
    queryKey: ["valuation"],
    queryFn: () => fetchApi<Valuation>("/api/valuation"),
    refetchInterval: pollEvery(REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });

  if (valuation.isPending) {
    return (
      <p role="status" className="text-muted">
        Pricing every member of both indices…
      </p>
    );
  }
  if (valuation.isLoadingError) return <SourceError error={valuation.error} />;

  const { indices, treasury } = valuation.data;
  const valued = indices.filter((index): index is IndexValuation => !isFailure(index));
  const failed = indices.filter(isFailure);

  // Capped in width, so a maximized panel keeps each row readable across.
  return (
    <div className="@container flex max-w-3xl flex-col gap-5">
      {failed.map(({ name, error }) => (
        <p key={name} role="alert" className="text-down">
          {name}: {error}
        </p>
      ))}
      {valued.length > 0 && (
        <>
          <Measures
            title="P/E"
            rows={valued}
            columns={[
              { id: "trailing", title: "Trailing 12m", cell: ({ trailing }) => pe(trailing) },
              { id: "this-year", title: "This FY", cell: ({ thisYear }) => pe(thisYear) },
              { id: "next-year", title: "Next FY", cell: ({ nextYear }) => pe(nextYear) },
              {
                id: "median",
                title: "Median member",
                about: "The middle member's P/E on next year's estimates: the typical stock, not the giants",
                cell: ({ medianNextYearPe }) => (medianNextYearPe === undefined ? "—" : formatPrice(medianNextYearPe, 1)),
              },
            ]}
          />
          <Measures
            title="EPS, in index points"
            rows={valued}
            columns={[
              { id: "trailing", title: "Trailing 12m", cell: ({ trailing }) => eps(trailing) },
              { id: "this-year", title: "This FY", cell: ({ thisYear }) => eps(thisYear) },
              { id: "next-year", title: "Next FY", cell: ({ nextYear }) => eps(nextYear) },
              { id: "growth", title: "Growth", about: "Next FY's EPS over trailing EPS", cell: growth },
            ]}
          />
          <Measures
            title={treasury ? `Earnings yield against the 10-year Treasury at ${formatPrice(treasury.value, 2)}% (${shortDate.format(new Date(treasury.date))})` : "Earnings yield"}
            rows={valued}
            columns={[
              { id: "trailing", title: "Trailing 12m", cell: ({ trailing }) => <YieldCell value={earningsYield(trailing)} treasury={treasury?.value} /> },
              { id: "next-year", title: "Next FY", cell: ({ nextYear }) => <YieldCell value={earningsYield(nextYear)} treasury={treasury?.value} /> },
            ]}
          />
          <p className="text-xs text-muted">
            {treasury
              ? "Earnings yield is 1 / P/E. In brackets, its gap to the Treasury yield in points: below 0, stocks earn less than bonds pay."
              : "The 10-year Treasury yield comes from FRED, which isn't available: check FRED_API_KEY."}
          </p>
        </>
      )}
      <p className="text-xs text-muted">
        Worked out from every member: their total value over their total earnings, losses included. Trailing is the last
        12 months&apos; reported EPS; this and next FY are analysts&apos; consensus for each company&apos;s fiscal year, so
        next FY reaches 1 to 2 years ahead. Members from Wikipedia&apos;s S&amp;P 500 list and Nasdaq; prices and EPS
        from Yahoo. {coverage(valued)}
        {valuation.isError && " Couldn't refresh."}
      </p>
    </div>
  );
}

/** One measure of both indices. */
const Measures = ({ title, rows, columns }: { title: string; rows: IndexValuation[]; columns: Column<IndexValuation>[] }) => (
  <section className="flex flex-col gap-0.5">
    <h2 className="text-base font-semibold">{title}</h2>
    <Table
      label={title}
      rows={rows}
      id={({ symbol }) => symbol}
      columns={[
        {
          id: "name",
          title: "Index",
          left: true,
          className: NAME,
          cell: ({ name, level }) => (
            <span className="flex flex-col @md:flex-row @md:items-baseline @md:gap-2">
              <span className="font-semibold">{name}</span>
              <span className="text-xs text-muted">{level === undefined ? "" : formatPrice(level, 2)}</span>
            </span>
          ),
        },
        // The same width in each, so that the figures of the three line up.
        ...columns.map((column) => ({ ...column, className: "whitespace-normal @md:min-w-28 @md:whitespace-nowrap" })),
      ]}
    />
  </section>
);

function YieldCell({ value, treasury }: { value: number | undefined; treasury: number | undefined }) {
  if (value === undefined) return <>—</>;
  return (
    <>
      {formatPrice(value, 2)}%
      {treasury !== undefined && <span className="text-muted"> ({formatChange(value - treasury, 2)})</span>}
    </>
  );
}

/** How much next FY's EPS is above trailing EPS. */
function growth({ trailing, nextYear }: IndexValuation): string {
  if (trailing.eps === undefined || nextYear.eps === undefined) return "—";
  return formatPercent(100 * (nextYear.eps / trailing.eps - 1)).replace(/\.\d+%$/, "%");
}

/** Only where something is missing: members Yahoo didn't price, or estimates for part of an index. */
function coverage(indices: IndexValuation[]): string {
  const notes = indices.flatMap(({ name, members, priced, thisYear, nextYear }) => {
    const parts = [];
    if (priced < members) parts.push(`${formatInteger(priced)} of ${formatInteger(members)} members priced`);
    const thin = Math.min(thisYear.coverage, nextYear.coverage);
    if (thin < 0.995) parts.push(`estimates cover ${formatPrice(100 * thin, 1)}% of its value`);
    return parts.length > 0 ? [`${name}: ${parts.join(", ")}.`] : [];
  });
  return notes.join(" ");
}
