"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatPercent, formatPrice, priceDecimals } from "@/lib/format";
import { withTrade } from "@/lib/live";
import type { Quote } from "@/lib/types";
import { toneOf } from "./Move";
import type { Column } from "./Table";
import { LIVE_REFRESH, useLive } from "./useLive";

// What W, WEI and the other quote tables share.

const REFRESH = 10_000;

export const QUOTE_TABLE =
  "w-full text-right whitespace-nowrap [&_td]:px-1 [&_td]:py-(--row) [&_th]:px-1 [&_th]:py-(--row) [&_th]:font-normal";

/**
 * Quotes for a list, refreshed by one batched request that panels showing the same list share.
 * US stocks and funds also move with each trade, and while all of a list's symbols stream, the request comes less often.
 */
export function useQuotes(symbols: string[]) {
  const { trades, live } = useLive(symbols);
  const refresh = symbols.length > 0 && symbols.every((symbol) => live.has(symbol)) ? LIVE_REFRESH : REFRESH;
  const { data, error, isPlaceholderData, dataUpdatedAt } = useQuery({
    queryKey: ["quotes", symbols],
    queryFn: async () =>
      (await fetchApi<{ quotes: Quote[] }>(`/api/quote?symbols=${symbols.map(encodeURIComponent).join(",")}`)).quotes,
    enabled: symbols.length > 0,
    refetchInterval: refresh,
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: refresh,
    // Keeps the rows on screen while a changed list loads.
    placeholderData: keepPreviousData,
  });
  const quotes = useMemo(() => new Map(data?.map((q) => [q.symbol, withTrade(q, trades.get(q.symbol))])), [data, trades]);
  return {
    quotes,
    error,
    hasData: data !== undefined,
    loading: isPlaceholderData || (data === undefined && !error),
    updatedAt: dataUpdatedAt,
  };
}

/** Keeps the last prices on screen when a refresh fails. */
export function QuotesError({ error, hasData }: { error: Error | null; hasData: boolean }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-down">
      {hasData ? `Prices may be out of date. ${error.message}` : error.message}
    </p>
  );
}

interface QuoteCellsProps {
  quote?: Quote;
  loading: boolean;
  /** Shown as the last price when there's no quote. */
  missing?: string;
  /** Overrides the decimals that `priceDecimals` picks. */
  decimals?: number;
}

/** The Last, Change and % Change cells of a row. */
export function QuoteCells({ quote, loading, missing = "—", decimals }: QuoteCellsProps) {
  const change = quote?.change ?? 0;
  const tone = change > 0 ? "text-up" : change < 0 ? "text-down" : "text-muted";
  const places = decimals ?? priceDecimals(quote?.price ?? 0);
  return (
    <>
      <td>
        {quote ? (
          <LastPrice price={quote.price} decimals={places} />
        ) : (
          <span className="text-muted">{loading ? "…" : missing}</span>
        )}
      </td>
      <td className={tone}>
        {quote?.change === undefined
          ? "—"
          : `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${formatChange(change, places)}`}
      </td>
      <td className={tone}>{quote?.changePercent === undefined ? "—" : formatPercent(quote.changePercent)}</td>
    </>
  );
}

/** The Last, Change and Change % columns of a table of quotes. */
export function quoteColumns<Row>(quoteOf: (row: Row) => Quote | undefined, { loading, missing = "—", show }: { loading: boolean; missing?: string; show: { change: string } }): Column<Row>[] {
  return [
    {
      id: "last",
      title: "Last",
      value: (row) => quoteOf(row)?.price,
      cell: (row) => {
        const quote = quoteOf(row);
        return quote ? <LastPrice price={quote.price} decimals={priceDecimals(quote.price)} /> : <span className="text-muted">{loading ? "…" : missing}</span>;
      },
    },
    {
      id: "change",
      title: "Change",
      show: show.change,
      value: (row) => quoteOf(row)?.change,
      cell: (row) => {
        const { price = 0, change } = quoteOf(row) ?? {};
        if (change === undefined) return <span className="text-muted">—</span>;
        return (
          <span className={toneOf(change)}>
            {change > 0 ? "▲ " : change < 0 ? "▼ " : ""}
            {formatChange(change, priceDecimals(price))}
          </span>
        );
      },
    },
    {
      id: "percent",
      title: "Change %",
      value: (row) => quoteOf(row)?.changePercent,
      cell: (row) => {
        const { change = 0, changePercent } = quoteOf(row) ?? {};
        return changePercent === undefined ? <span className="text-muted">—</span> : <span className={toneOf(change)}>{formatPercent(changePercent)}</span>;
      },
    },
  ];
}

/** Flashes green or red when the price changes. */
function LastPrice({ price, decimals }: { price: number; decimals: number }) {
  const [seen, setSeen] = useState({ price, flash: "" });
  if (price !== seen.price) {
    setSeen({ price, flash: price > seen.price ? "animate-flash-up" : "animate-flash-down" });
  }
  // The key restarts the animation on every change.
  return (
    <span key={price} className={`rounded-sm px-0.5 ${seen.flash}`}>
      {formatPrice(price, decimals)}
    </span>
  );
}
