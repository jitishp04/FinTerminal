import { useMemo, useState } from "react";
import type { Command } from "@/lib/commands";
import { formatDay } from "@/lib/format";
import { hasOwnReturn, OWN_RETURN_AFTER } from "@/lib/home";
import type { Performance } from "@/lib/performance";
import { currencyOfRate, type Portfolio, type ValuedPortfolio } from "@/lib/portfolio";
import { heldIn, recentReturns } from "@/lib/risk";
import { CommandLink } from "../PageLink";
import { Part } from "./Part";
import { SUMMARY } from "./portfolioLook";
import { Returns } from "./Returns";
import { SourceError } from "./SourceError";
import { usePerformance, usePriceWeeks } from "./usePortfolio";

const HEIGHT = "h-48";
const [YOURS, MARKET] = ["Your portfolio", "S&P 500"];

interface HomeChartProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  /** Some of what's held has no price yet. */
  loading: boolean;
  onOpen: (command: Command) => void;
}

/** Your return since the first saved day, beside the S&P 500. Until that's long enough to draw, how today's holdings did over three months. */
export function HomeChart({ portfolio, valued, loading, onOpen }: HomeChartProps) {
  const { data, error } = usePerformance(portfolio);
  if (error) {
    return (
      <Part title="Your return" command={YOURS}>
        <SourceError error={error} />
      </Part>
    );
  }
  if (data === undefined) return <Loading />;
  if (data && hasOwnReturn(data)) return <OwnReturn performance={data} onOpen={onOpen} />;
  // The weights take every price.
  return loading ? <Loading /> : <TodaysHoldings key={JSON.stringify(portfolio)} valued={valued} base={portfolio.base} days={data ? data.dates.length - 1 : 0} />;
}

const Loading = () => (
  <p role="status" className="min-h-72 text-muted">
    Loading the chart…
  </p>
);

function OwnReturn({ performance, onOpen }: { performance: Performance; onOpen: (command: Command) => void }) {
  const { base, dates, portfolio, markets, leftOut, failed } = performance;
  const lines = useMemo(() => [{ name: YOURS, returns: portfolio }, ...markets.filter(({ name }) => name === MARKET)], [portfolio, markets]);
  const missing = [...new Set([...failed, ...leftOut])];
  return (
    <Part title={`Your return since ${formatDay(dates[0])}`} command={YOURS}>
      <Returns dates={dates} lines={lines} base={base} className={HEIGHT} />
      <p className="text-xs text-muted">
        Buying, selling and moving cash don&apos;t count as gains.{missing.length > 0 && ` Not counted on days without a price: ${missing.join(", ")}.`}{" "}
        <CommandLink command={{ fn: "PORT", args: ["RETURN"] }} onOpen={onOpen} className="text-link hover:underline">
          More about it
        </CommandLink>
      </p>
    </Part>
  );
}

function TodaysHoldings({ valued, base, days }: { valued: ValuedPortfolio; base: string; days: number }) {
  // The weights as the page opened: with each new price they'd move a hair, and the chart would be drawn again.
  const [{ held, cash }] = useState(() => heldIn(valued, base));
  const { data, error } = usePriceWeeks(held, base);
  const recent = useMemo(() => data && recentReturns(held, cash, data), [data, held, cash]);
  const lines = useMemo(() => (recent ? [{ name: "What you hold now", returns: recent.portfolio }, { name: MARKET, returns: recent.market }] : []), [recent]);
  const left = OWN_RETURN_AFTER - days;
  if (held.length === 0) return null;
  if (error) {
    return (
      <Part title="Today&apos;s holdings, over three months" command={YOURS}>
        <SourceError error={error} />
      </Part>
    );
  }
  if (!data) return <Loading />;
  if (!recent) return null;
  const { dates, leftOut } = recent;
  const name = (symbol: string) => (currencyOfRate(symbol, base) ? `${currencyOfRate(symbol, base)} cash` : (valued.holdings.find((each) => each.symbol === symbol)?.own?.name ?? symbol));
  return (
    <Part title="Today&apos;s holdings, over three months" command={YOURS}>
      <Returns dates={dates} lines={lines} base={base} className={HEIGHT} />
      <details className="text-xs text-muted">
        <summary className={SUMMARY}>
          Not your own return, which takes its place in {left} {left === 1 ? "weekday" : "weekdays"}
        </summary>
        <p>
          It&apos;s how what you hold now did, week by week, even what you bought later. Dividends count for your holdings, but not in the index.
          {leftOut.length > 0 && ` Not in it, without prices from Yahoo: ${leftOut.map(name).join(", ")}.`}
        </p>
      </details>
    </Part>
  );
}
