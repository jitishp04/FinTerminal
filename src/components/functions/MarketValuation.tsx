"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatChange, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import type { IndexFailure, IndexValuation, Multiple, Valuation } from "@/lib/types";
import { QUOTE_TABLE } from "./quotes";
import { SourceError } from "./SourceError";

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
    <div className="@container flex max-w-3xl flex-col gap-3">
      {failed.map(({ name, error }) => (
        <p key={name} role="alert" className="text-down">
          {name}: {error}
        </p>
      ))}
      {valued.length > 0 && (
        <>
          <Section title="P/E">
            <Head columns={["Trailing 12m", "This FY", "Next FY", "Median member"]} titles={MEDIAN_TITLE} />
            <tbody>
              {valued.map((index) => (
                <tr key={index.symbol}>
                  <Name index={index} />
                  <td>{pe(index.trailing)}</td>
                  <td>{pe(index.thisYear)}</td>
                  <td>{pe(index.nextYear)}</td>
                  <td className="text-muted">{index.medianNextYearPe === undefined ? "—" : formatPrice(index.medianNextYearPe, 1)}</td>
                </tr>
              ))}
            </tbody>
          </Section>

          <Section title="EPS, in index points">
            <Head columns={["Trailing 12m", "This FY", "Next FY", "Growth"]} titles={GROWTH_TITLE} />
            <tbody>
              {valued.map((index) => (
                <tr key={index.symbol}>
                  <Name index={index} />
                  <td>{eps(index.trailing)}</td>
                  <td>{eps(index.thisYear)}</td>
                  <td>{eps(index.nextYear)}</td>
                  <td className="text-muted">{growth(index)}</td>
                </tr>
              ))}
            </tbody>
          </Section>

          <Section
            title={
              treasury
                ? `Earnings yield against the 10-year Treasury at ${formatPrice(treasury.value, 2)}% (${shortDate.format(new Date(treasury.date))})`
                : "Earnings yield"
            }
          >
            <Head columns={["Trailing 12m", "Next FY"]} />
            <tbody>
              {valued.map((index) => (
                <tr key={index.symbol}>
                  <Name index={index} />
                  <td>
                    <YieldCell value={earningsYield(index.trailing)} treasury={treasury?.value} />
                  </td>
                  <td>
                    <YieldCell value={earningsYield(index.nextYear)} treasury={treasury?.value} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Section>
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

const MEDIAN_TITLE: Record<string, string> = { "Median member": "The middle member's P/E on next year's estimates: the typical stock, not the giants" };
const GROWTH_TITLE: Record<string, string> = { Growth: "Next FY's EPS over trailing EPS" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-0.5">
      <h3 className="text-xs tracking-wider text-muted uppercase">{title}</h3>
      <table className={QUOTE_TABLE}>{children}</table>
    </section>
  );
}

function Head({ columns, titles = {} }: { columns: string[]; titles?: Record<string, string> }) {
  return (
    <thead className="text-xs text-muted">
      <tr className="border-b border-border">
        <th scope="col" className="text-left">
          Index
        </th>
        {columns.map((column) => (
          <th key={column} scope="col" title={titles[column]} className="whitespace-normal @md:whitespace-nowrap">
            {column}
          </th>
        ))}
      </tr>
    </thead>
  );
}

function Name({ index }: { index: IndexValuation }) {
  return (
    <th scope="row" className="text-left font-semibold text-amber">
      {index.name}
      <span className="block text-xs font-normal text-muted @md:ml-2 @md:inline">
        {index.level === undefined ? "" : formatPrice(index.level, 2)}
      </span>
    </th>
  );
}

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
