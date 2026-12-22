"use client";

import { useEffect } from "react";
import { tickerCommand } from "@/lib/commands";
import { pathOf } from "@/lib/pages";
import type { Portfolio } from "@/lib/portfolio";
import { firstStock } from "@/lib/stockList";
import { usePortfolio, useValued } from "./functions/usePortfolio";
import { useWatchlist } from "./functions/useWatchlist";
import { goInstead } from "./navigate";

const NOTHING: Portfolio = { base: "SEK", holdings: [], cash: [] };

/** The front page in List and detail, which goes on to your largest holding. With nothing owned or watched, that's the portfolio, to add some. */
export function FirstStock() {
  const { portfolio, error: portfolioError } = usePortfolio();
  const { symbols, error: watchlistError } = useWatchlist();
  const { valued, loading } = useValued(portfolio ?? NOTHING);
  const ready = (portfolio || portfolioError) && (symbols || watchlistError) && !loading;
  const symbol = firstStock(valued.holdings, symbols ?? []);

  useEffect(() => {
    if (ready) goInstead(symbol ? pathOf(tickerCommand(symbol)) : "/portfolio");
  }, [ready, symbol]);

  return (
    <p role="status" className="text-muted">
      Opening your largest holding…
    </p>
  );
}
