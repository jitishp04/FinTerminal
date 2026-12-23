"use client";

import { type ReactNode, useMemo } from "react";
import type { Command } from "@/lib/commands";
import { buyLevels, comparedSince, DCA_TYPES, gradeMonths, verdictReason, ZONES } from "@/lib/dca";
import { formatFraction, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { peLine, reportLine } from "@/lib/inShort";
import type { Portfolio } from "@/lib/portfolio";
import { kindOf } from "@/lib/stockTabs";
import { trendLines } from "@/lib/thesis";
import { CommandLink } from "../PageLink";
import { PanelBoundary } from "../PanelBoundary";
import { About } from "./CompanyOverview";
import { ZoneName } from "./DcaChart";
import { useHistory } from "./DcaOptimizer";
import { Move, toneOf } from "./Move";
import { Headline, useNews } from "./NewsFeed";
import { Part } from "./Part";
import { formatShares } from "./portfolioLook";
import { PriceChart } from "./PriceChart";
import { useQuote } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { useThesis } from "./ThesisCheck";
import { usePortfolio, useValued } from "./usePortfolio";
import { useProfile } from "./useProfile";
import { useReports } from "./useReports";

const HEADLINES = 4;
const FUNDS = new Set(["ETF", "MUTUALFUND"]);

/** A stock's first tab: its chart, beside it the verdicts in short and what you own of it, and under it its news and what it is. Each part stands on its own. */
export function StockOverview({ symbol, onOpen }: { symbol: string; onOpen: (command: Command) => void }) {
  const { quote } = useQuote(symbol);
  const own = usePortfolio().portfolio?.holdings.find((holding) => holding.symbol === symbol)?.own;

  if (quote === null) {
    return (
      <div className="flex flex-col gap-5">
        <p role="status">
          Yahoo Finance has no prices for {own?.name ?? symbol}, so there&apos;s no chart or trend.{" "}
          {own ? `Your portfolio counts it at the price you gave: ${formatPrice(own.price)} ${own.currency} on ${own.date}.` : "If you meant another stock, search for it by name."}
        </p>
        <dl className="max-w-md">
          <OwnedRows symbol={symbol} />
        </dl>
      </div>
    );
  }
  return (
    <div className="@container -m-(--pad)">
      <div className="grid min-h-[calc(100cqh+2*var(--pad))] grid-cols-[minmax(0,1fr)] @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:grid-rows-[auto_1fr]">
        {/* As tall as the page, less the top of what's under it, so it shows that there's more. */}
        <section aria-label="Price chart" className="h-88 min-w-0 pt-2 [--edge:var(--pad)] @4xl:h-[max(22rem,calc(100cqh+2*var(--pad)-3.5rem))]">
          <PanelBoundary command={symbol}>
            <PriceChart symbol={symbol} />
          </PanelBoundary>
        </section>
        {/* Beside all the rest, however long it gets. */}
        <section aria-label="In short" className="border-t border-border px-(--pad) py-1 @4xl:row-span-2 @4xl:border-t-0 @4xl:border-l">
          <PanelBoundary command={symbol}>
            <InShort symbol={symbol} kind={kindOf(symbol, quote?.type)} />
          </PanelBoundary>
        </section>
        <div className="flex min-w-0 flex-col">
          <Part
            title="Latest news"
            command={symbol}
            className="border-t border-border p-(--pad)"
            more={
              <CommandLink command={{ fn: "N", symbol, args: [] }} onOpen={onOpen} className="text-link">
                All news
              </CommandLink>
            }
          >
            <LatestNews symbol={symbol} />
          </Part>
          <Part title="About" command={symbol} className="border-t border-border p-(--pad)">
            <About symbol={symbol} />
          </Part>
        </div>
      </div>
    </div>
  );
}

/** The Trend and Buy zone tabs' verdicts, what you own of it, the P/E and the next report, each with why. */
function InShort({ symbol, kind }: { symbol: string; kind: string }) {
  const company = kind === "EQUITY";
  return (
    <dl>
      {DCA_TYPES.has(kind) && <ZoneRow symbol={symbol} />}
      <TrendRows symbol={symbol} />
      <OwnedRows symbol={symbol} />
      {(company || FUNDS.has(kind)) && <PeRow symbol={symbol} />}
      {company && <ReportRow symbol={symbol} />}
    </dl>
  );
}

function Row({ label, value, why }: { label: string; value: ReactNode; why: ReactNode }) {
  return (
    <div className="border-line py-2.5 not-first:border-t">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-muted">{label}</dt>
        <dd className="text-right font-semibold">{value}</dd>
      </div>
      <dd className="text-xs text-pretty text-muted">{why}</dd>
    </div>
  );
}

/** A row whose data isn't here: still on its way, or failed, and then why. */
const Waiting = ({ label, error }: { label: string; error: Error | null }) => <Row label={label} value={error ? "n/a" : "…"} why={error?.message ?? "\u00a0"} />;

function TrendRows({ symbol }: { symbol: string }) {
  const { thesis, weeks } = useThesis(symbol);
  if (!thesis.data) return <Waiting label="Trend" error={thesis.error} />;
  if (weeks.length === 0) return <Row label="Trend" value="n/a" why={`No price history for ${symbol}.`} />;
  return trendLines(symbol, thesis.data, weeks).map(({ label, value, why }) => <Row key={label} label={label} value={value} why={why} />);
}

function ZoneRow({ symbol }: { symbol: string }) {
  const label = "Buy zone this month";
  const { data, error } = useHistory(symbol);
  const verdicts = useMemo(() => (data ? gradeMonths(data.days) : []), [data]);
  const latest = verdicts.at(-1);
  if (!data) return <Waiting label={label} error={error} />;
  if (!latest) return <Row label={label} value="n/a" why={`Yahoo has no daily closes for ${symbol}.`} />;
  const why = `${verdictReason(latest, comparedSince(verdicts))}${latest.falling ? " Still falling: below a falling 10-month average." : ""}`;
  const next = buyLevels(verdicts).find(({ zone }) => ZONES[zone].multiple > ZONES[latest.zone].multiple);
  return (
    <Row
      label={label}
      value={<ZoneName zone={latest.zone} />}
      why={
        <>
          {why}
          {next && ` It turns ${next.zone} under ${formatPrice(next.under)}.`}
        </>
      }
    />
  );
}

function PeRow({ symbol }: { symbol: string }) {
  const { data, error } = useProfile(symbol);
  return data ? <Row {...peLine(data)} /> : <Waiting label="P/E" error={error} />;
}

function ReportRow({ symbol }: { symbol: string }) {
  const { data, error } = useReports([symbol]);
  return data ? <Row {...reportLine(data[0], new Date())} /> : <Waiting label="Next report" error={error} />;
}

/** What you own of it, or nothing when that's none. */
function OwnedRows({ symbol }: { symbol: string }) {
  const { portfolio, error } = usePortfolio();
  if (error && !portfolio) return <Waiting label="You own" error={error} />;
  return portfolio?.holdings.some((holding) => holding.symbol === symbol) ? <OwnedFigures symbol={symbol} portfolio={portfolio} /> : null;
}

function OwnedFigures({ symbol, portfolio }: { symbol: string; portfolio: Portfolio }) {
  const { base } = portfolio;
  const { valued, loading } = useValued(portfolio);
  const { shares, value, weight, target, gain, needs, missing } = valued.holdings.find((holding) => holding.symbol === symbol)!;
  const waiting = loading ? "…" : "n/a";
  return (
    <>
      <Row
        label="You own"
        value={value === undefined ? waiting : `${formatInteger(value)} ${base}`}
        why={`${formatShares(shares)} shares${value === undefined && !loading && missing ? `, ${missing}` : ""}.`}
      />
      <Row
        label="Gain"
        value={
          gain ? (
            <>
              <Move amount={gain.total} /> <span className={`ml-1 text-xs font-normal ${toneOf(gain.total)}`}>{formatPercent(gain.percent)}</span>
            </>
          ) : (
            waiting
          )
        }
        why={
          gain?.price !== undefined && gain.rate ? (
            <>
              <Move amount={gain.price} /> from the price, <Move amount={Math.round(gain.total) - Math.round(gain.price)} /> from the exchange rate.
            </>
          ) : gain || loading ? (
            "Since you bought."
          ) : (
            needs && `Add its average cost in ${needs} to your portfolio to see it.`
          )
        }
      />
      <Row label="Share of your portfolio" value={weight === undefined || loading ? waiting : formatFraction(weight)} why={target === undefined ? "You have no target for it." : `Your target is ${formatFraction(target)}.`} />
    </>
  );
}

function LatestNews({ symbol }: { symbol: string }) {
  const { data, error } = useNews({ symbol });
  if (!data) {
    return error ? (
      <SourceError error={error} />
    ) : (
      <p role="status" className="text-muted">
        Loading headlines…
      </p>
    );
  }
  if (data.items.length === 0) return <p className="text-muted">{data.notes[0] ?? `No headlines for ${symbol} right now.`}</p>;
  return (
    <ul>
      {data.items.slice(0, HEADLINES).map((item) => (
        <Headline key={item.url} item={item} />
      ))}
    </ul>
  );
}
