"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import { localDate } from "@/lib/changes";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatFraction, formatPercent, formatPrice, formatShortDate } from "@/lib/format";
import { bySector, FULL, type MapSector, type MapStock, sectorName, tileColor } from "@/lib/heatmap";
import type { Portfolio } from "@/lib/portfolio";
import type { IndexMap } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { HeatmapTiles } from "./HeatmapTiles";
import { toneOf } from "./Move";
import { useMakeups } from "./PortfolioExposure";
import { BUTTON } from "./portfolioLook";
import { QuotesError } from "./quotes";
import { SourceError } from "./SourceError";
import { StockName } from "./StockName";
import { type Column, NAME, Table } from "./Table";
import { Toggle } from "./Toggle";
import { usePortfolio, useValued } from "./usePortfolio";

// The server keeps the index's prices for 50 seconds.
const REFRESH = 60_000;

const WHOSE = [
  { id: "index", title: "S&P 500" },
  { id: "yours", title: "Your stocks" },
] as const;

interface ViewProps {
  /** The choice between the index and yours, which goes in the map's own toolbar. */
  choice: ReactNode;
  onOpen: (command: Command) => void;
}

/** MAP: the S&P 500's stocks, or yours, as tiles by sector, sized by value and coloured by the day's move. */
export function Heatmap({ onOpen }: { onOpen: (command: Command) => void }) {
  const [whose, setWhose] = useState<(typeof WHOSE)[number]["id"]>("index");
  const View = whose === "index" ? IndexStocks : YourStocks;
  const choice = (
    <div role="group" aria-label="Stocks" className="flex items-center gap-0.5">
      {WHOSE.map(({ id, title }) => (
        <Toggle key={id} pressed={id === whose} onClick={() => setWhose(id)}>
          {title}
        </Toggle>
      ))}
    </div>
  );
  return <View choice={choice} onOpen={onOpen} />;
}

function IndexStocks({ choice, onOpen }: ViewProps) {
  const { data, error } = useQuery({
    queryKey: ["heatmap"],
    queryFn: () => fetchApi<IndexMap>("/api/heatmap"),
    refetchInterval: pollEvery(REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });
  const stocks = useMemo(() => data?.stocks.map((stock): MapStock => ({ ...stock, sector: sectorName(stock.sector) })), [data]);
  if (!data || !stocks) return <Waiting choice={choice}>{error ? <SourceError error={error} /> : <Loading>Pricing every stock in the S&amp;P 500…</Loading>}</Waiting>;

  const unpriced = data.members - stocks.length;
  return (
    <SectorMap
      choice={choice}
      label="The S&P 500 by sector"
      whole="the S&P 500"
      stocks={stocks}
      when={whenMoved(Math.max(...data.stocks.map(({ time }) => time ?? 0)))}
      onOpen={onOpen}
    >
      A tile&apos;s size is what the company is worth on the market. The companies and their sectors are from Wikipedia&apos;s list, the prices from Yahoo.
      {unpriced > 0 && ` Yahoo has no price for ${unpriced} of the ${data.members}.`}
      {error && " Couldn't refresh."}
    </SectorMap>
  );
}

function YourStocks({ choice, onOpen }: ViewProps) {
  const { portfolio, error } = usePortfolio();
  if (portfolio && portfolio.holdings.length > 0) return <Holdings portfolio={portfolio} choice={choice} onOpen={onOpen} />;
  return (
    <Waiting choice={choice}>
      {portfolio ? (
        <p>
          There&apos;s nothing in your portfolio yet.{" "}
          <CommandLink command={{ fn: "PORT", args: [] }} onOpen={onOpen} className="text-link underline">
            Add what you own
          </CommandLink>
        </p>
      ) : error ? (
        <SourceError error={error} />
      ) : (
        <Loading>Loading your portfolio…</Loading>
      )}
    </Waiting>
  );
}

function Holdings({ portfolio, choice, onOpen }: ViewProps & { portfolio: Portfolio }) {
  const { valued, loading, error, hasData } = useValued(portfolio);
  const makeups = useMakeups(portfolio.holdings.map(({ symbol }) => symbol));
  if (loading || makeups.loading) {
    return (
      <Waiting choice={choice}>
        <Loading>Loading prices and sectors…</Loading>
      </Waiting>
    );
  }
  const stocks = valued.holdings.flatMap(({ symbol, value, quote, own }): MapStock[] => {
    if (value === undefined) return [];
    const makeup = makeups.makeups.get(symbol);
    const priced = quote ?? own;
    // A fund is in many sectors, and has one tile.
    const sector = makeup?.fund ? "Funds" : sectorName(Object.keys(makeup?.parts ?? {})[0]);
    return [{ symbol, name: priced?.name ?? symbol, sector, price: priced?.price, currency: priced?.currency, changePercent: quote?.changePercent, value }];
  });
  const missing = valued.holdings.length - stocks.length;
  return (
    <SectorMap choice={choice} label="Your stocks by sector" whole="what you own here" stocks={stocks} when="Each one's latest trading day" onOpen={onOpen} above={<QuotesError error={error} hasData={hasData} />}>
      A tile&apos;s size is what you have in it. Its move is the share&apos;s own, without the exchange rate. Funds have an area of their own, as each is in many sectors.
      {missing > 0 && ` ${missing} without a price ${missing === 1 ? "isn't" : "aren't"} here.`}
      {(makeups.error || makeups.failed.length > 0) && " Yahoo didn't give every sector."}
    </SectorMap>
  );
}

const Waiting = ({ choice, children }: { choice: ReactNode; children: ReactNode }) => (
  <div className="flex flex-col gap-3">
    {choice}
    {children}
  </div>
);

const Loading = ({ children }: { children: ReactNode }) => (
  <p role="status" className="text-muted">
    {children}
  </p>
);

/** "Today", or the day the prices are from. */
function whenMoved(time: number): string {
  const date = new Date(time * 1000);
  return localDate(date) === localDate(new Date()) ? "Moves today" : `Moves on ${formatShortDate(date)}`;
}

interface SectorMapProps extends ViewProps {
  label: string;
  whole: string;
  stocks: MapStock[];
  /** Which day's moves these are. */
  when: string;
  above?: ReactNode;
  /** How to read it, under the map. */
  children: ReactNode;
}

/** The map with its toolbar over it, and the same figures in a table under it: every sector, or the stocks of the one chosen. */
function SectorMap({ choice, label, whole, stocks, when, above, onOpen, children }: SectorMapProps) {
  const [chosen, setChosen] = useState<string>();
  const sectors = useMemo(() => bySector(stocks), [stocks]);
  // The one chosen may have gone, with what you sold.
  const one = sectors.find(({ name }) => name === chosen);
  const shown = useMemo(() => (one ? [one] : sectors), [one, sectors]);
  const total = sectors.reduce((sum, { value }) => sum + value, 0);

  return (
    <div className="@container h-full">
      <div className="flex h-full flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {choice}
          {one && (
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => setChosen(undefined)} className={BUTTON}>
                ‹ All sectors
              </button>
              <h2 className="truncate font-semibold">{one.name}</h2>
              {one.changePercent !== undefined && <span className={toneOf(one.changePercent)}>{formatPercent(one.changePercent)}</span>}
            </div>
          )}
          <div className="ml-auto flex items-center gap-4 text-xs text-muted">
            <span>{when}</span>
            <Legend />
          </div>
        </div>
        {above}
        {/* Keeps a usable size in a short panel, which then scrolls to the table. */}
        <div className="relative min-h-64 flex-1">
          <HeatmapTiles label={one ? `${label}: ${one.name}` : label} whole={whole} total={total} sectors={shown} onSector={setChosen} onOpen={onOpen} />
        </div>
        <p className="text-xs text-muted">
          {children}
          {!one && sectors.length > 1 && " Click a sector's name to see only that one."}
        </p>
      </div>
      <div className="pt-4">{one ? <StockTable key={one.name} sector={one} total={total} onOpen={onOpen} /> : <SectorTable sectors={sectors} onSector={setChosen} />}</div>
    </div>
  );
}

const STEPS = [-3, -2, -1, 0, 1, 2, 3].map((step) => (step * FULL) / 3);

/** What the colours stand for. */
const Legend = () => (
  <span className="flex items-center gap-1.5">
    <span>-{FULL}%</span>
    <span aria-hidden className="flex gap-px">
      {STEPS.map((step) => (
        <span key={step} className="h-3 w-4" style={{ background: tileColor(step) }} />
      ))}
    </span>
    <span>+{FULL}%</span>
  </span>
);

const move = <Row extends { changePercent?: number }>(): Column<Row> => ({
  id: "percent",
  title: "Change %",
  className: "min-w-18",
  value: ({ changePercent }) => changePercent,
  cell: ({ changePercent }) => (changePercent === undefined ? <span className="text-muted">—</span> : <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span>),
});

function SectorTable({ sectors, onSector }: { sectors: MapSector[]; onSector: (name: string) => void }) {
  return (
    <Table
      label="Sectors"
      rows={sectors}
      id={({ name }) => name}
      open={({ name }) => () => onSector(name)}
      columns={[
        {
          id: "name",
          title: "Sector",
          left: true,
          className: NAME,
          value: ({ name }) => name,
          cell: ({ name }) => (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSector(name);
              }}
              className="font-semibold focus-visible:outline focus-visible:outline-accent"
            >
              {name}
            </button>
          ),
        },
        move<MapSector>(),
        { id: "up", title: "Up", value: ({ up }) => up, cell: ({ up }) => up },
        { id: "down", title: "Down", value: ({ down }) => down, cell: ({ down }) => down },
        { id: "share", title: "Share", value: ({ share }) => share, cell: ({ share }) => formatFraction(share) },
      ]}
    />
  );
}

function StockTable({ sector, total, onOpen }: { sector: MapSector; total: number; onOpen: (command: Command) => void }) {
  return (
    <Table
      label={sector.name}
      rows={sector.stocks}
      id={({ symbol }) => symbol}
      open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
      columns={[
        { id: "name", title: "Name", left: true, className: NAME, value: ({ name }) => name, cell: ({ symbol, name }) => <StockName symbol={symbol} name={name} onOpen={onOpen} /> },
        { id: "last", title: "Last", value: ({ price }) => price, cell: ({ price }) => (price === undefined ? "—" : formatPrice(price)) },
        move<MapStock>(),
        { id: "share", title: "Share", value: ({ value }) => value, cell: ({ value }) => formatFraction(value / total) },
      ]}
    />
  );
}
