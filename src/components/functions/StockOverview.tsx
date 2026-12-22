"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useMemo } from "react";
import type { Command } from "@/lib/commands";
import { comparedSince, DCA_TYPES, gradeMonths, verdictReason } from "@/lib/dca";
import { fetchApi } from "@/lib/fetchApi";
import { formatFraction, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { peLine, reportLine } from "@/lib/inShort";
import type { Portfolio } from "@/lib/portfolio";
import { kindOf } from "@/lib/stockTabs";
import { type ShortLine, trendLines } from "@/lib/thesis";
import type { NextReport } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { PanelBoundary } from "../PanelBoundary";
import { About } from "./CompanyOverview";
import { ZoneName } from "./DcaChart";
import { useHistory } from "./DcaOptimizer";
import { Move, toneOf } from "./Move";
import { Headline, useNews } from "./NewsFeed";
import { formatShares } from "./portfolioLook";
import { PriceChart } from "./PriceChart";
import { useQuote } from "./QuoteLine";
import { SourceError } from "./SourceError";
import { useThesis } from "./ThesisCheck";
import { useProfile } from "./useProfile";
import { usePortfolio, useValued } from "./usePortfolio";

const HOUR = 60 * 60_000;
const HEADLINES = 4;
const FUNDS = new Set(["ETF", "MUTUALFUND"]);
const TONES = { up: "text-up", down: "text-down", warn: "text-warn" };

/** A stock's first tab: its chart, the verdicts in short, what you own of it, its news and what it is. Each part stands on its own. */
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
        <Owned symbol={symbol} />
      </div>
    );
  }
  return (
    <div className="@container">
      <div className="grid gap-x-8 gap-y-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Price chart" className="h-88 min-w-0">
          <PanelBoundary command={symbol}>
            <PriceChart symbol={symbol} />
          </PanelBoundary>
        </section>
        {/* Beside all three, however long it gets. */}
        <Part title="In short" symbol={symbol} className="@4xl:row-span-3">
          <InShort symbol={symbol} kind={kindOf(symbol, quote?.type)} />
        </Part>
        <Owned symbol={symbol} />
        <Part
          title="Latest news"
          symbol={symbol}
          more={
            <CommandLink command={{ fn: "N", symbol, args: [] }} onOpen={onOpen} className="text-link hover:underline">
              All news
            </CommandLink>
          }
        >
          <LatestNews symbol={symbol} />
        </Part>
        <Part title="About" symbol={symbol} className="@4xl:col-span-2">
          <About symbol={symbol} />
        </Part>
      </div>
    </div>
  );
}

interface PartProps {
  title: string;
  symbol: string;
  className?: string;
  /** On the right of the title. */
  more?: ReactNode;
  children: ReactNode;
}

/** A titled part of the page. A crash in it stays in it. */
function Part({ title, symbol, className = "", more, children }: PartProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {more}
      </div>
      <PanelBoundary command={symbol}>{children}</PanelBoundary>
    </section>
  );
}

/** The Trend and Buy zone tabs' verdicts, the P/E and the next report, each with why. */
function InShort({ symbol, kind }: { symbol: string; kind: string }) {
  const company = kind === "EQUITY";
  return (
    <dl className="border-b border-border">
      <TrendRows symbol={symbol} />
      {DCA_TYPES.has(kind) && <ZoneRow symbol={symbol} />}
      {(company || FUNDS.has(kind)) && <PeRow symbol={symbol} />}
      {company && <ReportRow symbol={symbol} />}
    </dl>
  );
}

function Row({ label, value, why, tone }: Omit<ShortLine, "value"> & { value: ReactNode }) {
  return (
    <div className="border-t border-border py-2">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-muted">{label}</dt>
        <dd className={`text-right font-semibold ${tone ? TONES[tone] : ""}`}>{value}</dd>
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
  return trendLines(symbol, thesis.data, weeks).map((line) => <Row key={line.label} {...line} />);
}

function ZoneRow({ symbol }: { symbol: string }) {
  const label = "Buy zone this month";
  const { data, error } = useHistory(symbol);
  const verdicts = useMemo(() => (data ? gradeMonths(data.days) : []), [data]);
  const latest = verdicts.at(-1);
  if (!data) return <Waiting label={label} error={error} />;
  if (!latest) return <Row label={label} value="n/a" why={`Yahoo has no daily closes for ${symbol}.`} />;
  const why = `${verdictReason(latest, comparedSince(verdicts))}${latest.falling ? " Still falling: below a falling 10-month average." : ""}`;
  return <Row label={label} value={<ZoneName zone={latest.zone} />} why={why} />;
}

function PeRow({ symbol }: { symbol: string }) {
  const { data, error } = useProfile(symbol);
  return data ? <Row {...peLine(data)} /> : <Waiting label="P/E" error={error} />;
}

function ReportRow({ symbol }: { symbol: string }) {
  const { data, error } = useQuery({
    queryKey: ["reports", symbol],
    queryFn: async () => (await fetchApi<{ reports: NextReport[] }>(`/api/reports?symbols=${encodeURIComponent(symbol)}`)).reports,
    staleTime: HOUR,
  });
  return data ? <Row {...reportLine(data[0], new Date())} /> : <Waiting label="Next report" error={error} />;
}

/** What you own of it, or nothing when that's none. */
function Owned({ symbol }: { symbol: string }) {
  const { portfolio, error } = usePortfolio();
  if (error && !portfolio) {
    return (
      <Part title="What you own" symbol={symbol}>
        <SourceError error={error} />
      </Part>
    );
  }
  if (!portfolio?.holdings.some((holding) => holding.symbol === symbol)) return null;
  return (
    <Part title="What you own" symbol={symbol}>
      <OwnedFigures symbol={symbol} portfolio={portfolio} />
    </Part>
  );
}

function OwnedFigures({ symbol, portfolio }: { symbol: string; portfolio: Portfolio }) {
  const { base } = portfolio;
  const { valued, loading } = useValued(portfolio);
  const { shares, value, weight, target, gain, needs, missing } = valued.holdings.find((holding) => holding.symbol === symbol)!;
  const waiting = loading ? "…" : "n/a";
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-2 border-t border-border pt-2">
      <Figure label={`Value, ${base}`} value={value === undefined ? waiting : formatInteger(value)} note={`${formatShares(shares)} shares${value === undefined && !loading && missing ? `, ${missing}` : ""}`} />
      <Figure
        label={`Gain, ${base}`}
        value={
          gain ? (
            <>
              <Move amount={gain.total} /> <span className={toneOf(gain.total)}>({formatPercent(gain.percent)})</span>
            </>
          ) : (
            waiting
          )
        }
        note={
          gain?.price !== undefined && gain.rate ? (
            <>
              Price <Move amount={gain.price} />, currency <Move amount={Math.round(gain.total) - Math.round(gain.price)} />
            </>
          ) : gain || loading ? (
            "Since you bought"
          ) : (
            needs && `Add its average cost in ${needs} to your portfolio to see it`
          )
        }
      />
      <Figure label="Share of your portfolio" value={weight === undefined || loading ? waiting : formatFraction(weight)} note={target === undefined ? "No target set" : `Your target is ${formatFraction(target)}`} />
    </dl>
  );
}

function Figure({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-base font-semibold">{value}</dd>
      <dd className="text-xs text-muted">{note}</dd>
    </div>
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
    <ul className="border-t border-border">
      {data.items.slice(0, HEADLINES).map((item) => (
        <Headline key={item.url} item={item} />
      ))}
    </ul>
  );
}
