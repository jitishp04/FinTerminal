"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatPercent, formatPrice, priceDecimals } from "@/lib/format";
import { withTrade } from "@/lib/live";
import type { Quote } from "@/lib/types";
import { LIVE_REFRESH, useLive } from "./useLive";

const QUOTE_REFRESH = 15_000;

/** Set on a stock's page, whose heading has the name and the price. */
export const NamedAbove = createContext(false);

/** A symbol's quote, polled, and live for a US stock or fund. Everything showing one symbol shares the request. Null: Yahoo has none. */
export function useQuote(symbol: string) {
  const queryClient = useQueryClient();
  const { trades, live } = useLive([symbol]);
  const refresh = live.has(symbol) ? LIVE_REFRESH : QUOTE_REFRESH;
  const { data, error } = useQuery({
    queryKey: ["quote", symbol],
    queryFn: async () =>
      (await fetchApi<{ quotes: Quote[] }>(`/api/quote?symbols=${encodeURIComponent(symbol)}`)).quotes[0] ?? null,
    refetchInterval: refresh,
    // Fresh until the next poll, so switching windows doesn't refetch it.
    staleTime: refresh,
    // The list it was opened from has its name and price already.
    placeholderData: () => queryClient.getQueriesData<Quote[]>({ queryKey: ["quotes"] }).flatMap(([, quotes]) => quotes ?? []).find((each) => each.symbol === symbol),
  });
  return { quote: data && withTrade(data, trades.get(symbol)), error };
}

/** Name, last price and the day's change, over a screen that has them nowhere else. */
export function QuoteLine({ symbol }: { symbol: string }) {
  return useContext(NamedAbove) ? null : <Line symbol={symbol} />;
}

function Line({ symbol }: { symbol: string }) {
  const { quote, error } = useQuote(symbol);
  if (!quote) {
    return <p className="truncate text-muted">{quote === null ? `No quote for ${symbol}` : (error?.message ?? symbol)}</p>;
  }
  return (
    <p className="flex items-baseline gap-2 whitespace-nowrap">
      <span className="min-w-0 truncate text-muted">{quote.name}</span>
      <Price quote={quote} error={error} className="ml-auto text-base" />
    </p>
  );
}

/** The price, the day's change and the currency, and whether that's out of date. */
export function Price({ quote, error, className }: { quote: Quote; error: Error | null; className: string }) {
  const decimals = priceDecimals(quote.price);
  const change = quote.change ?? 0;
  const tone = change > 0 ? "text-up" : change < 0 ? "text-down" : "text-muted";
  return (
    <>
      <span className={`font-semibold ${className}`}>{formatPrice(quote.price, decimals)}</span>
      {quote.change !== undefined && (
        <span className={tone}>
          {change > 0 ? "▲ " : change < 0 ? "▼ " : ""}
          {formatChange(change, decimals)}
          {quote.changePercent !== undefined && ` (${formatPercent(quote.changePercent)})`}
        </span>
      )}
      {quote.currency && <span className="text-xs text-muted">{quote.currency}</span>}
      {error && (
        <span title={error.message} className="text-xs text-down">
          out of date
        </span>
      )}
    </>
  );
}
