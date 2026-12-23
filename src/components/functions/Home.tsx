"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { BriefDay } from "@/lib/briefStore";
import { localDate } from "@/lib/changes";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatPercent, formatPrice, priceDecimals } from "@/lib/format";
import { briefStart, formatReportDay, homeMarkets, isRecentBrief, movedToday, reportsAhead } from "@/lib/home";
import { EMPTY_PORTFOLIO, type Portfolio, type ValuedPortfolio } from "@/lib/portfolio";
import { shortName } from "@/lib/shortName";
import { CommandLink } from "../PageLink";
import { PanelBoundary } from "../PanelBoundary";
import { type Row, holdingColumns, rowsOf } from "./holdingRows";
import { HomeChart } from "./HomeChart";
import { Move, MoveBar, toneOf } from "./Move";
import { NotInTotal } from "./NotInTotal";
import { Part } from "./Part";
import { QuotesError, useQuotes } from "./quotes";
import { signalColumns, useSignals } from "./signals";
import { SmallLine, useLines } from "./SmallLine";
import { SourceError } from "./SourceError";
import { Table } from "./Table";
import { Totals } from "./Totals";
import { usePortfolio, useValued } from "./usePortfolio";
import { useReports } from "./useReports";
import { WorthALook } from "./WorthALook";

const BriefText = dynamic(() => import("./Brief").then((m) => m.BriefText), { ssr: false });

/** How many of today's moves and coming reports are listed, and how many symbols of the brief. */
const ROWS = 6;
const BRIEF_SYMBOLS = 3;
const PART = "Home";

type OnOpen = (command: Command) => void;

/** Around a part of the right column, with a line over it from edge to edge. */
const AREA = "border-t border-border p-(--pad)";

/**
 * The front page: your portfolio and all you hold in one table, and beside it how it has done, what's worth a look, what
 * moved it today, the coming reports, the markets and the day's brief. Each part stands on its own. In one column the
 * table comes after what's worth a look.
 */
export function Home({ onOpen }: { onOpen: OnOpen }) {
  const { portfolio, error } = usePortfolio();
  const { base } = portfolio ?? EMPTY_PORTFOLIO;
  const { valued, loading, error: priceError, hasData } = useValued(portfolio ?? EMPTY_PORTFOLIO);
  const owned = portfolio && portfolio.holdings.length + portfolio.cash.length > 0;
  const holds = owned && portfolio.holdings.length > 0;

  return (
    <div className="@container -m-(--pad)">
      <div className="grid min-h-[calc(100cqh+2*var(--pad))] grid-cols-[minmax(0,1fr)] @5xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:grid-rows-[auto_auto_1fr]">
        <section aria-label="Your portfolio" className="flex flex-col gap-2 p-(--pad) pb-4">
          {owned ? (
            <>
              <Totals label={`Portfolio, in ${base}`} valued={valued} loading={loading} />
              <QuotesError error={priceError} hasData={hasData} />
              {!loading && <NotInTotal valued={valued} />}
            </>
          ) : portfolio ? (
            <NothingYet onOpen={onOpen} />
          ) : error ? (
            <SourceError error={error} />
          ) : (
            <p role="status" className="text-muted">
              Loading your portfolio…
            </p>
          )}
        </section>
        {owned && (
          <div className="border-border @5xl:col-start-2 @5xl:row-span-2 @5xl:row-start-1 @5xl:border-l">
            {/* A crash in one of these leaves the total standing. */}
            <PanelBoundary command={PART}>
              <div className={`${AREA} @5xl:border-t-0`}>
                <HomeChart portfolio={portfolio} valued={valued} loading={loading} onOpen={onOpen} />
              </div>
            </PanelBoundary>
            <PanelBoundary command={PART}>
              <WorthALook portfolio={portfolio} valued={valued} loading={loading} className={AREA} onOpen={onOpen} />
            </PanelBoundary>
          </div>
        )}
        {owned && (
          <div className="@container min-w-0 border-t border-border [--edge:var(--pad)] @5xl:col-start-1 @5xl:row-span-2 @5xl:border-t-0">
            <PanelBoundary command={PART}>
              <Holdings portfolio={portfolio} valued={valued} loading={loading} onOpen={onOpen} />
            </PanelBoundary>
          </div>
        )}
        <div className={`border-border @5xl:col-start-2 @5xl:border-l ${owned ? "" : "@5xl:row-span-3 @5xl:row-start-1"}`}>
          {holds && (
            <>
              <Part title={`What moved it today, in ${base}`} command={PART} className={AREA}>
                <MovedToday valued={valued} loading={loading} onOpen={onOpen} />
              </Part>
              <Part title="Reports coming up" command={PART} className={AREA}>
                <ComingUp valued={valued} onOpen={onOpen} />
              </Part>
            </>
          )}
          <Part title="Markets" command={PART} className={AREA}>
            <Markets base={base} onOpen={onOpen} />
          </Part>
          <TodaysBrief onOpen={onOpen} />
        </div>
      </div>
    </div>
  );
}

/** All you hold, the largest first. Portfolio has the same table with amounts, and where to change it. */
function Holdings({ portfolio, valued, loading, onOpen }: { portfolio: Portfolio; valued: ValuedPortfolio; loading: boolean; onOpen: OnOpen }) {
  const signals = useSignals(valued.holdings.map(({ symbol }) => symbol));
  const { rows, cash } = rowsOf(valued, portfolio.rules);
  const { name, value, share, todayPercent, gainPercent } = holdingColumns([...rows, ...cash], loading, onOpen);
  return (
    <Table
      label="Holdings"
      columns={[name, value, { ...share, show: "hidden @sm:table-cell" }, todayPercent, { ...gainPercent, show: "hidden @md:table-cell" }, ...signalColumns<Row>(signals, onOpen, { trend: "hidden @xl:table-cell", zone: "hidden @lg:table-cell" })]}
      rows={rows}
      last={cash}
      id={(row) => row.symbol ?? row.name}
      start={{ by: "value", descending: true }}
      open={({ symbol }) => (symbol ? () => onOpen(tickerCommand(symbol)) : undefined)}
    />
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

function Markets({ base, onOpen }: { base: string; onOpen: OnOpen }) {
  const markets = homeMarkets(base);
  const symbols = markets.map(({ symbol }) => symbol);
  const { quotes, loading, error, hasData } = useQuotes(symbols);
  const lines = useLines(symbols);
  return (
    <>
      <QuotesError error={error} hasData={hasData} />
      <ul>
        {markets.map(({ symbol, name, rate }) => {
          const { price, change, changePercent } = quotes.get(symbol) ?? {};
          return (
            <Line key={symbol}>
              <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} className={NAMED}>
                {name}
              </CommandLink>
              <SmallLine closes={lines[symbol]} />
              <span className="w-20 shrink-0 text-right">{price === undefined ? (loading ? "…" : "n/a") : rate ? `${price.toFixed(2)}%` : formatPrice(price, priceDecimals(price))}</span>
              {/* A rate going up is neither good nor bad by itself. */}
              <span className="w-20 shrink-0 text-right">
                {rate ? change !== undefined && <span className="text-muted">{formatChange(change, 2)} pts</span> : changePercent !== undefined && <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span>}
              </span>
            </Line>
          );
        })}
      </ul>
    </>
  );
}

const NAMED = "min-w-0 flex-1 truncate font-semibold hover:underline focus-visible:outline focus-visible:outline-accent";

const Line = ({ children }: { children: ReactNode }) => <li className="flex items-center gap-3 border-t border-line py-1.5">{children}</li>;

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
    <ul>
      {moves.map(({ symbol, name, today }) => (
        <Line key={symbol}>
          <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} title={symbol} className={NAMED}>
            {shortName(name)}
          </CommandLink>
          <MoveBar move={today} range={[-most, most]} className="w-24 shrink-0" />
          <span className="w-20 shrink-0 text-right">
            <Move amount={today} />
          </span>
        </Line>
      ))}
    </ul>
  );
}

function ComingUp({ valued, onOpen }: { valued: ValuedPortfolio; onOpen: OnOpen }) {
  const names = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, shortName(quote?.name ?? own?.name ?? symbol)]));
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
      <ul>
        {reports.map((report) => (
          <Line key={report.symbol}>
            <CommandLink command={tickerCommand(report.symbol)} onOpen={onOpen} title={report.symbol} className={NAMED}>
              {names.get(report.symbol)}
            </CommandLink>
            <span className="shrink-0 text-muted">
              {report.estimate && "around "}
              {formatReportDay(report)}
            </span>
          </Line>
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
    <Part title={data.date === localDate(now) ? "Today's brief" : "The last brief"} command={PART} className={AREA}>
      <article className="min-w-0">
        <BriefText text={text} symbols={data.symbols} onOpen={onOpen} />
      </article>
      <CommandLink command={{ fn: "BRIEF", args: [] }} onOpen={onOpen} className="self-start text-link hover:underline">
        {more ? "Read the rest" : "Open the brief"}
      </CommandLink>
    </Part>
  );
}
