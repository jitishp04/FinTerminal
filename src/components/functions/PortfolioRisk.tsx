"use client";

import { type Command, tickerCommand } from "@/lib/commands";
import { formatDay, formatFraction, formatInteger } from "@/lib/format";
import { currencyOfRate, type ValuedPortfolio } from "@/lib/portfolio";
import { shortName } from "@/lib/shortName";
import { type Fall, heldIn, MARKET_FALL, type Risk, riskOf } from "@/lib/risk";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { Fact } from "./Totals";
import { usePriceWeeks } from "./usePortfolio";

/** The pairs shown: the most alike are the ones worth knowing about. */
const PAIRS = 12;

/** Whole percents: these are rough figures, and decimals would make them look exact. */
const rough = (fraction: number) => `${Math.round(100 * fraction)}%`;

interface RiskProps {
  valued: ValuedPortfolio;
  base: string;
  label: (symbol: string) => string;
  /** What each holding is called in full. */
  names: ReadonlyMap<string, string | undefined>;
  onOpen: (command: Command) => void;
}

/** How much the portfolio could fall, going by the past five years with today's weights. */
export function PortfolioRisk({ valued, base, label, names, onOpen }: RiskProps) {
  const { held, cash } = heldIn(valued, base);
  const { data, error } = usePriceWeeks(held, base);
  if (held.length === 0) return <p className="text-muted">Cash in {base} alone can&apos;t fall in {base}.</p>;
  if (error) {
    return (
      <p role="alert" className="text-down">
        Couldn&apos;t load five years of prices: {error.message}
      </p>
    );
  }
  if (!data) {
    return (
      <p role="status" className="text-muted">
        Loading five years of prices…
      </p>
    );
  }

  const isCash = (symbol: string) => currencyOfRate(symbol, base) !== undefined;
  const name = (symbol: string) => (isCash(symbol) ? `${currencyOfRate(symbol, base)} cash` : label(symbol));
  const risk = riskOf(held, cash, data);
  return (
    <div className="flex flex-col gap-4">
      {data.failed.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo didn&apos;t answer for {data.failed.map(name).join(", ")}, so {data.failed.length === 1 ? "it isn't" : "they aren't"} counted here.
        </p>
      )}
      {Object.entries(data.jumped).map(([symbol, date]) => (
        <p key={symbol} role="status" className="text-warn">
          Yahoo&apos;s price for {name(symbol)} jumps more than fivefold on {formatDay(date)}. That&apos;s probably a mistake in it, so it counts as no move.
        </p>
      ))}
      {risk ? <Figures risk={risk} failed={data.failed} total={valued.total} base={base} name={name} isCash={isCash} names={names} onOpen={onOpen} /> : <p className="text-muted">Nothing here has a year of prices yet, so there&apos;s nothing to measure.</p>}
    </div>
  );
}

interface FiguresProps extends Pick<RiskProps, "base" | "names" | "onOpen"> {
  risk: Risk;
  failed: string[];
  total: number;
  name: (symbol: string) => string;
  isCash: (symbol: string) => boolean;
}

function Figures({ risk, failed, total, base, name, isCash, names, onOpen }: FiguresProps) {
  const { covered, leftOut, from, to, volatility, worst, market, marketFall, holdings, pairs } = risk;
  const young = leftOut.filter(({ symbol }) => !failed.includes(symbol));
  // Two digits, as the estimate is no better than that.
  const called = (symbol: string) => (isCash(symbol) ? name(symbol) : shortName(names.get(symbol) ?? name(symbol)));
  // By symbol where the names say the same, as two classes of one company's shares do.
  const pairName = ({ a, b }: Risk["pairs"][number]) => (called(a) === called(b) ? `${name(a)} and ${name(b)}` : `${called(a)} and ${called(b)}`);
  const lost = Number(Math.abs(marketFall * covered * total).toPrecision(2));
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <Fact name={`If the S&P 500 fell ${rough(MARKET_FALL)}`} value={`about ${rough(marketFall)}`} note={`${marketFall > 0 ? "a gain" : "a loss"} of about ${formatInteger(lost)} ${base}, an estimate`} />
        <Fact name={`Worst fall since ${formatDay(from)}`} value={worst ? rough(-worst.size) : "none"} note={worst && fallDates(worst)} />
        <Fact name="Typical swing in a year" value={`±${rough(volatility)}`} />
        {market.volatility !== undefined && <Fact name={`The S&P 500 in ${base}, over the same time`} value={`±${rough(market.volatility)}`} note={market.worst && `and a worst fall of ${rough(-market.worst.size)}`} />}
      </dl>
      {leftOut.length > 0 && (
        <p role="status" className="text-warn">
          {young.length > 0 && `Left out, with under a year of prices: ${young.map(({ symbol, weight }) => `${name(symbol)} (${formatFraction(weight)})`).join(", ")}. `}
          The figures are about the other {formatFraction(covered)} of the portfolio.
        </p>
      )}
      <div className="grid gap-x-10 gap-y-5 @4xl:grid-cols-[3fr_2fr] *:@container *:min-w-0">
        <div>
          <Table
            label="Each holding's risk"
            rows={holdings}
            id={({ symbol }) => symbol}
            open={({ symbol }) => (isCash(symbol) ? undefined : () => onOpen(tickerCommand(symbol)))}
            columns={[
              {
                id: "name",
                title: "Holding",
                left: true,
                className: NAME,
                value: ({ symbol }) => names.get(symbol) ?? name(symbol),
                cell: ({ symbol }) => (isCash(symbol) ? name(symbol) : <StockName symbol={symbol} name={names.get(symbol)} onOpen={onOpen} />),
              },
              { id: "weight", title: "Share", value: ({ weight }) => weight, cell: ({ weight }) => formatFraction(weight) },
              { id: "swing", title: "Yearly swing", value: ({ volatility: swing }) => swing, cell: ({ volatility: swing }) => `±${rough(swing)}` },
              {
                id: "market",
                title: `If S&P -${rough(MARKET_FALL)}`,
                about: "By how much it has moved for each 1% the S&P 500 did",
                value: ({ beta }) => -beta,
                cell: ({ beta, weeks }) => <span title={`Has moved ${beta.toFixed(2)}% for each 1% the S&P 500 did, over ${weeks} weeks`}>{rough(-MARKET_FALL * beta)}</span>,
              },
            ]}
          />
        </div>
        {pairs.length > 0 && (
          <div>
            <Table
              label="Holdings that move alike"
              rows={pairs.slice(0, PAIRS)}
              id={({ a, b }) => `${a} ${b}`}
              columns={[
                {
                  id: "pair",
                  title: pairs.length > PAIRS ? `The ${PAIRS} most alike` : "Most alike first",
                  left: true,
                  className: `${NAME} truncate`,
                  value: pairName,
                  cell: (pair) => <span title={`${name(pair.a)} and ${name(pair.b)}`}>{pairName(pair)}</span>,
                },
                { id: "together", title: "Move together", value: ({ correlation }) => correlation, cell: ({ correlation }) => correlation.toFixed(2) },
              ]}
            />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted">
        <p>
          Worked out as if you had held today&apos;s weights from {formatDay(from)} to {formatDay(to)}: weekly returns in {base}, dividends counted. In weeks before a holding was listed, the others stand in for it. It&apos;s what past prices did, not a forecast, and the next fall can be larger.
        </p>
        <p>The S&amp;P 500 estimate goes by how each holding has moved with it, on average, over those weeks, exchange rates included: so in {base}, a fund of the S&amp;P 500 itself needn&apos;t show -{rough(MARKET_FALL)}. In about two years of three, a year ends within the typical swing of an average one.</p>
        <p>Move together: 1 is always the same way, 0 is unrelated, -1 is always opposite ways. Two that move alike are closer to one larger holding.</p>
      </div>
    </>
  );
}

const fallDates = ({ from, to, back }: Fall) => `from ${formatDay(from)} to ${formatDay(to)}, ${back ? `made up by ${formatDay(back)}` : "not made up yet"}`;
