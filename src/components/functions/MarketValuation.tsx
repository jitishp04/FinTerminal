"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatDayOfYear, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import type { IndexFailure, IndexValuation, Multiple, Valuation } from "@/lib/types";
import { earningsYield, valuationInShort } from "@/lib/valuation";
import { SourceError } from "./SourceError";
import { type Column, Table } from "./Table";

// The server keeps the members' figures for 9 minutes.
const REFRESH = 10 * 60_000;

/** What the figures are of. */
const [LAST, THIS, NEXT] = ["Last 12 months", "This year", "Next year"];

const isFailure = (index: IndexValuation | IndexFailure): index is IndexFailure => "error" in index;
const pe = (multiple: Multiple) => (multiple.pe === undefined ? "—" : formatPrice(multiple.pe, 1));
const eps = (multiple: Multiple) => (multiple.eps === undefined ? "—" : formatPrice(multiple.eps, 2));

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

  return (
    <div className="@container flex flex-col gap-5">
      {valued.length > 0 && <p className="text-base">{valuationInShort(valued, treasury?.value)}</p>}
      {failed.map(({ name, error }) => (
        <p key={name} role="alert" className="text-down">
          {name}: {error}
        </p>
      ))}
      {valued.length > 0 && (
        <div className="grid gap-x-10 gap-y-6 @4xl:grid-cols-2">
          <Measures
            title="Price against earnings, P/E"
            rows={valued}
            columns={[
              { id: "trailing", title: LAST, cell: ({ trailing }) => pe(trailing) },
              { id: "this-year", title: THIS, cell: ({ thisYear }) => pe(thisYear) },
              { id: "next-year", title: NEXT, cell: ({ nextYear }) => pe(nextYear) },
              {
                id: "median",
                title: "Middle company",
                about: "The middle company's P/E on next year's estimates: the typical stock, not the giants",
                cell: ({ medianNextYearPe }) => (medianNextYearPe === undefined ? "—" : formatPrice(medianNextYearPe, 1)),
              },
            ]}
          />
          <Measures
            title="Earnings, in index points"
            rows={valued}
            columns={[
              { id: "trailing", title: LAST, cell: ({ trailing }) => eps(trailing) },
              { id: "this-year", title: THIS, cell: ({ thisYear }) => eps(thisYear) },
              { id: "next-year", title: NEXT, cell: ({ nextYear }) => eps(nextYear) },
              { id: "growth", title: "Growth", about: "Next year's earnings over the last 12 months'", cell: growth },
            ]}
          />
          <Measures
            title={treasury ? `Earnings yield against the 10-year Treasury, ${formatPrice(treasury.value, 2)}% on ${formatDayOfYear(treasury.date)}` : "Earnings yield"}
            rows={valued}
            columns={[
              { id: "trailing", title: LAST, cell: ({ trailing }) => <YieldCell value={earningsYield(trailing)} treasury={treasury?.value} /> },
              { id: "next-year", title: NEXT, cell: ({ nextYear }) => <YieldCell value={earningsYield(nextYear)} treasury={treasury?.value} /> },
            ]}
          />
          <section className="flex max-w-prose flex-col gap-1 text-muted">
            <h2 className="font-semibold text-foreground">How it&apos;s worked out</h2>
            <p>
              From every member: their total value over their total earnings, losses included. The last 12 months are as
              reported. This year and next are analysts&apos; consensus for each company&apos;s fiscal year, so next year
              reaches 1 to 2 years ahead.
            </p>
            <p>
              {treasury
                ? "The yield is a year's earnings as a share of the price. After it is its gap to the Treasury's in points: below 0, stocks earn less than bonds pay."
                : "The 10-year Treasury yield comes from FRED, which isn't available: check FRED_API_KEY."}
            </p>
            <p>
              Members from Wikipedia&apos;s S&amp;P 500 list and Nasdaq; prices and earnings from Yahoo. {coverage(valued)}
              {valuation.isError && " Couldn't refresh."}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

/** One measure of both indices. */
const Measures = ({ title, rows, columns }: { title: string; rows: IndexValuation[]; columns: Column<IndexValuation>[] }) => (
  <section className="@container flex min-w-0 flex-col gap-1">
    <h2 className="font-semibold">{title}</h2>
    <Table
      label={title}
      rows={rows}
      id={({ symbol }) => symbol}
      columns={[
        {
          id: "name",
          title: "Index",
          left: true,
          className: "w-[30%] max-w-0",
          cell: ({ name, level }) => (
            <span className="flex flex-col @md:flex-row @md:items-baseline @md:gap-2">
              <span className="font-semibold">{name}</span>
              <span className="text-xs text-muted">{level === undefined ? "" : formatPrice(level, 2)}</span>
            </span>
          ),
        },
        // The same width in each, so that the figures of the three line up.
        ...columns.map((column) => ({ ...column, className: "whitespace-normal @md:whitespace-nowrap" })),
      ]}
    />
  </section>
);

function YieldCell({ value, treasury }: { value: number | undefined; treasury: number | undefined }) {
  if (value === undefined) return <>—</>;
  return (
    <>
      {formatPrice(value, 2)}%
      {treasury !== undefined && <span className="ml-2 text-muted">{formatChange(value - treasury, 2)}</span>}
    </>
  );
}

/** How much next year's earnings are above the last 12 months'. */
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
