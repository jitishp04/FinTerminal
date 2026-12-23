"use client";

import { useMemo } from "react";
import { formatDay } from "@/lib/format";
import { currencyOfRate, type Portfolio } from "@/lib/portfolio";
import { Returns } from "./Returns";
import { usePerformance } from "./usePortfolio";

/** How the portfolio has done since its first saved day, beside the markets. */
export function PortfolioReturn({ portfolio, label }: { portfolio: Portfolio; label: (symbol: string) => string }) {
  const { data, error } = usePerformance(portfolio);
  const lines = useMemo(() => (data ? [{ name: "Your portfolio", returns: data.portfolio }, ...data.markets] : []), [data]);
  if (error) {
    return (
      <p role="alert" className="text-warn">
        Couldn&apos;t work out the return: {error.message}
      </p>
    );
  }
  if (!data) {
    return (
      <p role="status" className="text-muted">
        Loading prices since your first day…
      </p>
    );
  }

  const { base, dates, leftOut, jumped, failed } = data;
  const last = dates.length - 1;
  const name = (symbol: string) => (currencyOfRate(symbol, base) ? `the ${currencyOfRate(symbol, base)} rate` : label(symbol));
  const unpriced = leftOut.filter((symbol) => !failed.includes(symbol));
  return (
    <div className="flex flex-col gap-2">
      {failed.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo didn&apos;t answer for {failed.map(name).join(", ")}, so this isn&apos;t the whole portfolio&apos;s return. Reload to try again.
        </p>
      )}
      {Object.entries(jumped).map(([symbol, date]) => (
        <p key={symbol} role="status" className="text-warn">
          Yahoo&apos;s price for {name(symbol)} jumps more than fivefold on {formatDay(date)}. That&apos;s probably a mistake in it, so it counts as no move.
        </p>
      ))}
      {last === 0 ? (
        <p className="text-muted">
          Your return starts on {formatDay(dates[0])}, the first day you saved. The line begins with the first full trading day after it.
        </p>
      ) : (
        <Returns dates={dates} lines={lines} base={base} className="h-48 @2xl:h-96" />
      )}
      <div className="flex flex-col gap-1 text-xs text-muted">
        <p>
          Buying, selling and moving cash don&apos;t count as gains or losses: each day&apos;s return is what you held the evening before did, dividends counted. Results from before {formatDay(dates[0])} need your
          transactions, which FinTerminal doesn&apos;t have.
        </p>
        {last > 0 && <p>The markets count dividends too. OMXS30 is the fund XACT OMXS30, as Yahoo has no history of the index with dividends.</p>}
        {unpriced.length > 0 && <p>Not counted on days without a price: {unpriced.map(name).join(", ")}.</p>}
      </div>
    </div>
  );
}
