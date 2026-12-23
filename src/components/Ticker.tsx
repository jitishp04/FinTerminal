import { type Command, tickerCommand } from "@/lib/commands";
import { formatPercent, formatPrice } from "@/lib/format";
import { homeMarkets } from "@/lib/home";
import { EMPTY_PORTFOLIO, rateSymbol } from "@/lib/portfolio";
import { toneOf } from "./functions/Move";
import { useQuotes } from "./functions/quotes";
import { usePortfolio } from "./functions/usePortfolio";
import { CommandLink } from "./PageLink";

/** Two indices and the dollar, or the euro for a portfolio in dollars, where the top bar has room for them. */
export function Ticker({ onOpen }: { onOpen: (command: Command) => void }) {
  const { base } = usePortfolio().portfolio ?? EMPTY_PORTFOLIO;
  const pair = base === "USD" ? { symbol: rateSymbol("EUR", "USD"), name: "EUR/USD" } : { symbol: rateSymbol("USD", base), name: `USD/${base}` };
  const indices = homeMarkets(base).filter(({ symbol }) => symbol === "^GSPC" || symbol === "^OMX");
  const { quotes } = useQuotes([...indices, pair].map(({ symbol }) => symbol));
  return (
    <ul aria-label="Markets now" className="flex shrink-0 gap-4 whitespace-nowrap max-xl:hidden">
      {[...indices, pair].map(({ symbol, name }) => {
        const { price, changePercent } = quotes.get(symbol) ?? {};
        if (price === undefined) return null;
        return (
          <li key={symbol} className={symbol === pair.symbol ? "max-2xl:hidden" : ""}>
            <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} className="rounded-sm text-muted hover:text-foreground focus-visible:outline focus-visible:outline-accent">
              {name} {symbol === pair.symbol ? formatPrice(price, 2) : changePercent !== undefined && <span className={toneOf(changePercent)}>{formatPercent(changePercent)}</span>}
            </CommandLink>
          </li>
        );
      })}
    </ul>
  );
}
