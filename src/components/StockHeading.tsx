import type { Ref } from "react";
import type { Command } from "@/lib/commands";
import { typeLabel } from "@/lib/keyStats";
import type { Tab } from "@/lib/pages";
import { stockTabs } from "@/lib/stockTabs";
import { Price, useQuote } from "./functions/QuoteLine";
import { usePortfolio } from "./functions/usePortfolio";
import { PageTabs } from "./PageTabs";

interface StockHeadingProps {
  symbol: string;
  open: Tab;
  /** The heading itself, which takes the focus when a page opens. */
  ref: Ref<HTMLHeadingElement>;
  onOpen: (command: Command) => void;
}

/** The top of a stock's page, the same on each tab: its name, its price, and the tabs with something to show. */
export function StockHeading({ symbol, open, ref, onOpen }: StockHeadingProps) {
  const { quote, error } = useQuote(symbol);
  const own = usePortfolio().portfolio?.holdings.find((holding) => holding.symbol === symbol)?.own;
  const name = quote?.name ?? own?.name;
  const kind = quote && quote.type !== "EQUITY" ? typeLabel(quote.type) : undefined;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6">
        <div className="min-w-0">
          <p className="truncate text-xs text-muted">{[name && symbol, quote?.exchange, kind].filter(Boolean).join(" · ") || "\u00a0"}</p>
          <h1 ref={ref} tabIndex={-1} className="truncate text-xl font-semibold outline-none">
            {name ?? symbol}
          </h1>
        </div>
        <p className="flex items-baseline gap-2 whitespace-nowrap">
          {quote ? <Price quote={quote} error={error} className="text-xl" /> : <span className="text-muted">{quote === null ? "No price" : error?.message}</span>}
        </p>
      </div>
      <PageTabs label={name ?? symbol} tabs={stockTabs(symbol, quote === null ? null : quote?.type, open)} open={open} symbol={symbol} onOpen={onOpen} />
    </>
  );
}
