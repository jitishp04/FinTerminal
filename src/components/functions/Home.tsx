"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { BriefDay } from "@/lib/briefStore";
import { localDate } from "@/lib/changes";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatInteger, formatPercent, formatPrice, priceDecimals } from "@/lib/format";
import { briefStart, formatReportDay, homeMarkets, isRecentBrief, movedToday, reportsAhead } from "@/lib/home";
import { EMPTY_PORTFOLIO, type ValuedPortfolio } from "@/lib/portfolio";
import { CommandLink } from "../PageLink";
import { PanelBoundary } from "../PanelBoundary";
import { HomeChart } from "./HomeChart";
import { Move, toneOf } from "./Move";
import { NotInTotal } from "./NotInTotal";
import { Part } from "./Part";
import { QuotesError, useQuotes } from "./quotes";
import { SmallLine, useLines } from "./SmallLine";
import { SourceError } from "./SourceError";
import { usePortfolio, useValued } from "./usePortfolio";
import { useReports } from "./useReports";
import { WorthALook } from "./WorthALook";

const BriefText = dynamic(() => import("./Brief").then((m) => m.BriefText), { ssr: false });

/** How many of today's moves and coming reports are listed, and how many symbols of the brief. */
const ROWS = 6;
const BRIEF_SYMBOLS = 3;
const PART = "Home";

type OnOpen = (command: Command) => void;

/** The front page: your portfolio, what in it is worth a look and how it has done, the markets, what moved it today, the day's brief and what reports next. Each part stands on its own. */
export function Home({ onOpen }: { onOpen: OnOpen }) {
  const { portfolio, error } = usePortfolio();
  const { base } = portfolio ?? EMPTY_PORTFOLIO;
  const prices = useValued(portfolio ?? EMPTY_PORTFOLIO);
  const { valued, loading } = prices;
  const owned = portfolio && portfolio.holdings.length + portfolio.cash.length > 0;

  return (
    <div className="@container flex flex-col gap-5">
      {owned ? (
        <section aria-label="Your portfolio" className="grid gap-x-8 gap-y-4 @4xl:grid-cols-[minmax(0,1fr)_23rem] @4xl:grid-rows-[auto_1fr]">
          <Totals base={base} {...prices} />
          {/* A crash in one of these leaves the total standing. */}
          <PanelBoundary command={PART}>
            <WorthALook portfolio={portfolio} valued={valued} loading={loading} className="@4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1" onOpen={onOpen} />
          </PanelBoundary>
          <PanelBoundary command={PART}>
            <HomeChart portfolio={portfolio} valued={valued} loading={loading} onOpen={onOpen} />
          </PanelBoundary>
        </section>
      ) : portfolio ? (
        <NothingYet onOpen={onOpen} />
      ) : error ? (
        <SourceError error={error} />
      ) : (
        <p role="status" className="text-muted">
          Loading your portfolio…
        </p>
      )}
      <Markets base={base} onOpen={onOpen} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(20rem,100%),1fr))] gap-x-8 gap-y-5">
        {owned && portfolio.holdings.length > 0 && (
          <>
            <Part title={`What moved it today, in ${base}`} command={PART}>
              <MovedToday valued={valued} loading={loading} onOpen={onOpen} />
            </Part>
            <Part title="Reports coming up" command={PART}>
              <ComingUp valued={valued} onOpen={onOpen} />
            </Part>
          </>
        )}
        <TodaysBrief onOpen={onOpen} />
      </div>
    </div>
  );
}

const NothingYet = ({ onOpen }: { onOpen: OnOpen }) => (
  <Part title="Your portfolio" command={PART}>
    <p className="max-w-prose">
      Add what you own and this page shows what it&apos;s worth, what moved it today, and how it has done beside the S&amp;P 500. You can type it in or import your broker&apos;s file, and it stays on this PC.{" "}
      <CommandLink command={{ fn: "PORT", args: [] }} onOpen={onOpen} className="text-link hover:underline">
        Add what you own
      </CommandLink>
    </p>
  </Part>
);

function Totals({ base, valued, loading, error, hasData }: { base: string } & ReturnType<typeof useValued>) {
  const { total, today, todayPercent, gain } = valued;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted">Your portfolio, in {base}</p>
      <p className="text-3xl leading-tight font-semibold tracking-tight">{loading ? "…" : formatInteger(total)}</p>
      <p className="flex min-h-5 flex-wrap gap-x-5">
        {!loading && total > 0 && (
          <span>
            <span className="text-muted">Today</span> <Move amount={today} />
            {todayPercent !== undefined && <span className={toneOf(today)}> ({formatPercent(todayPercent)})</span>}
          </span>
        )}
        {!loading && gain && (
          <span>
            <span className="text-muted">Gain</span> <Move amount={gain.total} />
            <span className={toneOf(gain.total)}> ({formatPercent(gain.percent)})</span>
          </span>
        )}
      </p>
      <QuotesError error={error} hasData={hasData} />
      {!loading && <NotInTotal valued={valued} />}
    </div>
  );
}

function Markets({ base, onOpen }: { base: string; onOpen: OnOpen }) {
  const markets = homeMarkets(base);
  const symbols = markets.map(({ symbol }) => symbol);
  const { quotes, loading, error, hasData } = useQuotes(symbols);
  const lines = useLines(symbols);
  return (
    <section aria-label="Markets" className="border-y border-border py-2">
      <QuotesError error={error} hasData={hasData} />
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-x-4 gap-y-2">
        {markets.map(({ symbol, name, rate }) => {
          const quote = quotes.get(symbol);
          const { price, change, changePercent } = quote ?? {};
          return (
            <li key={symbol}>
              <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} className="flex flex-col rounded-sm hover:bg-hover focus-visible:outline focus-visible:outline-accent">
                <span className="text-xs text-muted">{name}</span>
                <span className="text-base font-semibold">{price === undefined ? (loading ? "…" : "n/a") : rate ? `${price.toFixed(2)}%` : formatPrice(price, priceDecimals(price))}</span>
                <span className="flex h-5 items-center gap-3 text-xs">
                  {/* A rate going up is neither good nor bad by itself. */}
                  {rate ? change !== undefined && <span className="text-muted">{formatChange(change, 2)} points</span> : changePercent !== undefined && <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span>}
                  <SmallLine closes={lines[symbol]} />
                </span>
              </CommandLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const Row = ({ children }: { children: ReactNode }) => <li className="flex items-center gap-3 border-t border-border py-(--row)">{children}</li>;

function MovedToday({ valued, loading, onOpen }: { valued: ValuedPortfolio; loading: boolean; onOpen: OnOpen }) {
  const moves = movedToday(valued, ROWS);
  if (loading || moves.length === 0) {
    return (
      <p role="status" className="text-muted">
        {loading ? "Loading prices…" : "Nothing you own has moved today."}
      </p>
    );
  }
  const most = Math.abs(moves[0].today);
  return (
    <ul className="border-b border-border">
      {moves.map(({ symbol, name, today }) => (
        <Row key={symbol}>
          <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} title={symbol} className="min-w-0 flex-1 truncate hover:underline focus-visible:outline focus-visible:outline-accent">
            {name}
          </CommandLink>
          {/* From the middle: up to the right, down to the left. */}
          <span aria-hidden className="relative h-2.5 w-24 shrink-0 border-x border-transparent before:absolute before:-inset-y-1 before:left-1/2 before:w-px before:bg-border">
            <span className={`absolute inset-y-0 rounded-xs ${today > 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}`} style={{ width: `${(50 * Math.abs(today)) / most}%` }} />
          </span>
          <span className="w-20 shrink-0 text-right">
            <Move amount={today} />
          </span>
        </Row>
      ))}
    </ul>
  );
}

function ComingUp({ valued, onOpen }: { valued: ValuedPortfolio; onOpen: OnOpen }) {
  const names = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, quote?.name ?? own?.name ?? symbol]));
  const { data, error } = useReports(valued.holdings.map(({ symbol }) => symbol));
  if (!data) {
    return error ? (
      <SourceError error={error} />
    ) : (
      <p role="status" className="text-muted">
        Loading dates…
      </p>
    );
  }
  const reports = reportsAhead(data, new Date(), ROWS);
  if (reports.length === 0) return <p className="text-muted">Yahoo has no coming report dates for what you own.</p>;
  return (
    <>
      <ul className="border-b border-border">
        {reports.map((report) => (
          <Row key={report.symbol}>
            <CommandLink command={tickerCommand(report.symbol)} onOpen={onOpen} title={report.symbol} className="min-w-0 flex-1 truncate hover:underline focus-visible:outline focus-visible:outline-accent">
              {names.get(report.symbol)}
            </CommandLink>
            <span className="shrink-0 text-muted">
              {report.estimate && "around "}
              {formatReportDay(report)}
            </span>
          </Row>
        ))}
      </ul>
      {reports.some(({ estimate }) => estimate) && <p className="text-xs text-muted">&ldquo;Around&rdquo; is Yahoo&apos;s estimate, and can move.</p>}
    </>
  );
}

/** What changed, from the brief of today or the last weekday. Without one, nothing. */
function TodaysBrief({ onOpen }: { onOpen: OnOpen }) {
  const { data } = useQuery({ queryKey: ["brief", null], queryFn: () => fetchApi<BriefDay>("/api/brief") });
  const now = new Date();
  if (!data?.date || !data.text || !isRecentBrief(data.date, now)) return null;
  const { text, more } = briefStart(data.text, BRIEF_SYMBOLS);
  return (
    <Part title={data.date === localDate(now) ? "Today's brief" : "The last brief"} command={PART}>
      <article className="min-w-0 border-t border-border">
        <BriefText text={text} onOpen={onOpen} />
      </article>
      <CommandLink command={{ fn: "BRIEF", args: [] }} onOpen={onOpen} className="self-start text-link hover:underline">
        {more ? "Read the rest" : "Open the brief"}
      </CommandLink>
    </Part>
  );
}
