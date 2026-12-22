"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import { formatFraction, formatInteger } from "@/lib/format";
import { currencyOfRate, type ValuedPortfolio } from "@/lib/portfolio";
import { type Fall, heldIn, MARKET_FALL, type Risk, riskOf } from "@/lib/risk";
import type { PriceWeeks } from "@/lib/types";
import { Figure } from "./PortfolioExposure";

/** The pairs shown: the most alike are the ones worth knowing about. */
const PAIRS = 12;

/** Whole percents: these are rough figures, and decimals would make them look exact. */
const rough = (fraction: number) => `${Math.round(100 * fraction)}%`;
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDay = (date: string) => day.format(new Date(date));

/** How much the portfolio could fall, going by the past five years with today's weights. */
export function PortfolioRisk({ valued, base, label }: { valued: ValuedPortfolio; base: string; label: (symbol: string) => string }) {
  const { held, cash } = heldIn(valued, base);
  const symbols = held.map(({ symbol }) => symbol).sort();
  const { data, error } = useQuery({
    queryKey: ["weeks", base, symbols],
    queryFn: () => fetchApi<PriceWeeks>(`/api/weeks?base=${base}&symbols=${symbols.map(encodeURIComponent).join(",")}`),
    enabled: symbols.length > 0,
    // Weekly prices, so a few hours old is as good as new.
    staleTime: 4 * 60 * 60_000,
  });
  if (symbols.length === 0) return <p className="text-muted">Cash in {base} alone can&apos;t fall in {base}.</p>;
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

  const name = (symbol: string) => (currencyOfRate(symbol, base) ? `${currencyOfRate(symbol, base)} cash` : label(symbol));
  const risk = riskOf(held, cash, data);
  return (
    <div className="flex flex-col gap-3">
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
      {risk ? <Figures risk={risk} failed={data.failed} total={valued.total} base={base} name={name} /> : <p className="text-muted">Nothing here has a year of prices yet, so there&apos;s nothing to measure.</p>}
    </div>
  );
}

function Figures({ risk, failed, total, base, name }: { risk: Risk; failed: string[]; total: number; base: string; name: (symbol: string) => string }) {
  const { covered, leftOut, from, to, volatility, worst, market, marketFall, holdings, pairs } = risk;
  const young = leftOut.filter(({ symbol }) => !failed.includes(symbol));
  // Two digits, as the estimate is no better than that.
  const lost = Number(Math.abs(marketFall * covered * total).toPrecision(2));
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <Figure name={`If the S&P 500 fell ${rough(MARKET_FALL)}`} value={`about ${rough(marketFall)}`} note={`${marketFall > 0 ? "a gain" : "a loss"} of about ${formatInteger(lost)} ${base}, an estimate`} />
        <Figure name={`Worst fall since ${formatDay(from)}`} value={worst ? rough(-worst.size) : "none"} note={worst && fallDates(worst)} />
        <Figure name="Typical swing in a year" value={`±${rough(volatility)}`} />
        {market.volatility !== undefined && <Figure name={`The S&P 500 in ${base}, over the same time`} value={`±${rough(market.volatility)}`} note={market.worst && `and a worst fall of ${rough(-market.worst.size)}`} />}
      </dl>
      {leftOut.length > 0 && (
        <p role="status" className="text-warn">
          {young.length > 0 && `Left out, with under a year of prices: ${young.map(({ symbol, weight }) => `${name(symbol)} (${formatFraction(weight)})`).join(", ")}. `}
          The figures are about the other {formatFraction(covered)} of the portfolio.
        </p>
      )}
      <div className="grid gap-x-6 gap-y-3 @3xl:grid-cols-2">
        <table className="w-full self-start">
          <thead className="text-xs text-muted">
            <tr className="border-b border-border text-right [&>th]:py-(--row) [&>th]:pl-2 [&>th]:font-normal">
              <th scope="col" className="!pl-0 text-left">
                Holding
              </th>
              <th scope="col">Weight</th>
              <th scope="col">Yearly swing</th>
              <th scope="col">If S&amp;P -{rough(MARKET_FALL)}</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map(({ symbol, weight, volatility: swing, beta, weeks }) => (
              <tr key={symbol} title={`Has moved ${beta.toFixed(2)}% for each 1% the S&P 500 did, over ${weeks} weeks`} className="text-right hover:bg-hover [&>td]:py-(--row) [&>td]:pl-2">
                <td className="max-w-32 truncate !pl-0 text-left @7xl:max-w-64">{name(symbol)}</td>
                <td>{formatFraction(weight)}</td>
                <td>±{rough(swing)}</td>
                <td>{rough(-MARKET_FALL * beta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {pairs.length > 0 && (
          <table className="w-full self-start">
            <thead className="text-xs text-muted">
              <tr className="border-b border-border text-right [&>th]:py-(--row) [&>th]:font-normal">
                <th scope="col" className="text-left">
                  {pairs.length > PAIRS ? `The ${PAIRS} most alike` : "Most alike first"}
                </th>
                <th scope="col">Move together</th>
              </tr>
            </thead>
            <tbody>
              {pairs.slice(0, PAIRS).map(({ a, b, correlation }) => (
                <tr key={`${a} ${b}`} className="text-right hover:bg-hover [&>td]:py-(--row)">
                  <td className="text-left">
                    {name(a)} and {name(b)}
                  </td>
                  <td>{correlation.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
