"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import { formatCompact, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { filterRows, MARKET_CAPS, rangePosition, SCREENS, type ScreenId } from "@/lib/screens";
import type { Screen, ScreenRow } from "@/lib/types";
import { toneOf } from "./Move";
import { FIELD } from "./portfolioLook";
import { SourceError } from "./SourceError";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";

// The server keeps a screen for 4 minutes.
const REFRESH = 5 * 60_000;

/** A P/E bound from its field: blank for none. */
const bound = (text: string) => (text.trim() === "" || Number.isNaN(Number(text)) ? undefined : Number(text));

/** EQS: one of Yahoo's stock screens, with a market-cap floor and a P/E range. */
export function EquityScreener({ onOpen }: { onOpen: (command: Command) => void }) {
  const [id, setId] = useState<ScreenId>(SCREENS[0].id);
  const [minMarketCap, setMinMarketCap] = useState(0);
  const [minPe, setMinPe] = useState("");
  const [maxPe, setMaxPe] = useState("");
  const screen = useQuery({
    queryKey: ["screen", id],
    queryFn: () => fetchApi<Screen>(`/api/screen?id=${id}`),
    refetchInterval: pollEvery(REFRESH),
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: REFRESH,
  });
  const rows = useMemo(
    () => filterRows(screen.data?.rows ?? [], { minMarketCap, minPe: bound(minPe), maxPe: bound(maxPe) }),
    [screen.data, minMarketCap, minPe, maxPe],
  );

  return (
    <div className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <label className="flex items-center gap-1.5">
          <span className="text-muted">Screen</span>
          <select value={id} onChange={(e) => setId(e.target.value as ScreenId)} className={FIELD}>
            {SCREENS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-muted">Market cap</span>
          <select value={minMarketCap} onChange={(e) => setMinMarketCap(Number(e.target.value))} className={FIELD}>
            {MARKET_CAPS.map(({ label, value }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <span className="flex items-center gap-1.5">
          <span className="text-muted">P/E</span>
          <input
            value={minPe}
            onChange={(e) => setMinPe(e.target.value)}
            inputMode="decimal"
            aria-label="Lowest P/E"
            placeholder="min"
            className={`w-14 ${FIELD}`}
          />
          <span className="text-muted">to</span>
          <input
            value={maxPe}
            onChange={(e) => setMaxPe(e.target.value)}
            inputMode="decimal"
            aria-label="Highest P/E"
            placeholder="max"
            className={`w-14 ${FIELD}`}
          />
        </span>
      </div>

      {screen.isPending && (
        <p role="status" className="text-muted">
          Running the screen…
        </p>
      )}
      {screen.isError && <SourceError error={screen.error} />}
      {screen.data && (
        <p className="text-xs text-muted">
          {screen.data.description.replace(/\.?$/, ".")} {summary(screen.data, rows.length)} Yahoo&apos;s screens and prices.
        </p>
      )}
      {screen.data && rows.length === 0 && (
        <p role="status" className="text-muted">
          {screen.data.rows.length === 0 ? "Yahoo finds nothing for this screen right now." : "No stocks pass these filters."}
        </p>
      )}
      {/* There while the next screen loads too, so that the column you sort by stays. */}
      <Table
        label="Stocks"
        rows={rows}
        id={({ symbol }) => symbol}
        open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
        columns={[
          { id: "name", title: "Name", left: true, className: NAME, value: ({ name }) => name, cell: ({ symbol, name }) => <StockName symbol={symbol} name={name} onOpen={onOpen} /> },
          { id: "price", title: "Last", value: ({ price }) => price, cell: ({ price }) => formatPrice(price) },
          {
            id: "percent",
            title: "Change %",
            value: ({ changePercent }) => changePercent,
            cell: ({ changePercent }) => <span className={toneOf(changePercent ?? 0)}>{changePercent === undefined ? "—" : formatPercent(changePercent)}</span>,
          },
          { id: "volume", title: "Volume", about: "Volume today", show: "hidden @lg:table-cell", value: ({ volume }) => volume, cell: ({ volume }) => (volume === undefined ? "—" : formatCompact(volume)) },
          { id: "cap", title: "Market cap", show: "hidden @md:table-cell", value: ({ marketCap }) => marketCap, cell: ({ marketCap }) => (marketCap === undefined ? "—" : formatCompact(marketCap)) },
          { id: "pe", title: "P/E", about: "Trailing price to earnings", value: ({ peRatio }) => peRatio, cell: ({ peRatio }) => (peRatio === undefined ? <span className="text-muted">—</span> : peRatio.toFixed(1)) },
          { id: "range", title: "52-week range", about: "Where the price sits between its 52-week low and high", show: "hidden @3xl:table-cell", value: rangePosition, cell: (row) => <Range row={row} /> },
        ]}
      />
    </div>
  );
}

/** "243 stocks match; showing all 243.", "3,804 stocks match; showing Yahoo's first 250.", or with filters, how many pass. */
function summary({ total, rows }: Screen, shown: number): string {
  const matches = total === 1 ? "1 stock matches" : `${formatInteger(total)} stocks match`;
  const of = rows.length < total ? `Yahoo's first ${rows.length}` : `all ${rows.length}`;
  return shown === rows.length ? `${matches}; showing ${of}.` : `${matches}; ${formatInteger(shown)} of ${of} pass the filters.`;
}

/** Where the price is between its 52-week low and high, whose figures line up from row to row. */
function Range({ row }: { row: ScreenRow }) {
  const position = rangePosition(row);
  if (position === undefined) return <span className="text-muted">—</span>;
  return (
    <span className="inline-grid grid-cols-[4rem_4rem_4rem] items-center gap-2 text-xs text-muted">
      <span>{formatPrice(row.week52Low!)}</span>
      <span aria-hidden className="relative h-1 rounded-full bg-border">
        <span className="absolute -top-0.5 size-2 -translate-x-1/2 rounded-full bg-foreground" style={{ left: `${position * 100}%` }} />
      </span>
      <span className="text-left">{formatPrice(row.week52High!)}</span>
    </span>
  );
}
