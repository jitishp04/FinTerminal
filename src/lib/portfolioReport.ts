// What PORT shows, for Claude: worked out by the same functions as the panel, on the same prices. In percentages, and
// with amounts of money only when asked for. Server code only.
import { splitMoney } from "./allocate";
import { ApiError } from "./api";
import { ZONES } from "./dca";
import { exposure, type Slice } from "./exposure";
import { loadGrades, loadMakeups, loadPerformance, loadPriceWeeks } from "./load";
import { type Portfolio, rateSymbols, type ValuedPortfolio, valuePortfolio } from "./portfolio";
import { readPortfolio, readSavedDays } from "./portfolioFile";
import { quotes } from "./providers/quotes";
import { type Fall, heldIn, MARKET_FALL, riskOf } from "./risk";
import { driftOf, type LimitRow, NO_RULES } from "./targets";
import type { Makeup, Quote } from "./types";

/** The pairs of holdings the Risk view lists. */
const PAIRS = 12;

const pct = (fraction: number) => Number((100 * fraction).toFixed(2));
/** Whole percents, as the Risk view gives them: its figures are rough. */
const rough = (fraction: number) => Math.round(100 * fraction);
const two = (value: number) => Number(value.toFixed(2));
const whole = (amount: number) => Math.round(amount);

export interface ReportOptions {
  /** Adds what everything is worth, the shares and the costs. */
  amounts?: boolean;
  /** Money to split by the user's rules, in the base currency. */
  newMoney?: number;
}

export async function portfolioReport({ amounts = false, newMoney }: ReportOptions = {}, now = new Date()) {
  const portfolio = await readPortfolio();
  const { base, holdings, rules = NO_RULES } = portfolio;
  if (holdings.length + portfolio.cash.length === 0) throw new ApiError(404, "The user hasn't entered a portfolio. They import or type it in FinTerminal's portfolio (PORT); no tool can.");

  const symbols = holdings.map(({ symbol }) => symbol);
  const bySymbol = async (asked: string[]): Promise<Map<string, Quote>> => new Map(asked.length ? (await quotes(asked)).map((quote) => [quote.symbol, quote]) : []);
  const prices = await bySymbol(symbols);
  const valued = valuePortfolio(portfolio, prices, await bySymbol(rateSymbols(portfolio, prices)), now);

  const [{ makeups, failed }, risk, performance, split] = await Promise.all([
    loadMakeups(symbols),
    riskOut(valued, base, amounts),
    returnOut(now),
    newMoney === undefined ? undefined : loadGrades(holdings.flatMap(({ symbol, target }) => (target === undefined ? [] : [symbol]))),
  ]);
  const parts = new Map(makeups.map((each) => [each.symbol, each]));
  const exposed = exposure(valued, parts);
  const drift = driftOf(valued, exposed, rules);
  const targets = new Map(drift.holdings.map((row) => [row.symbol, row]));
  const missing = [...valued.holdings.map(({ symbol, missing: what }) => ({ name: symbol, what })), ...valued.cash.map(({ currency, missing: what }) => ({ name: `${currency} cash`, what }))].filter(({ what }) => what);

  return {
    generatedAt: now.toISOString(),
    baseCurrency: base,
    ...(valued.todayPercent !== undefined && { todayPct: two(valued.todayPercent) }),
    ...(valued.gain && { gainPct: two(valued.gain.percent) }),
    ...(amounts && { amounts: totals(valued) }),
    holdings: valued.holdings
      .toSorted((a, b) => (b.weight ?? -1) - (a.weight ?? -1))
      .map((each) => {
        const row = targets.get(each.symbol);
        return {
          symbol: each.symbol,
          name: each.quote?.name ?? each.own?.name,
          ...(each.weight !== undefined && { weightPct: pct(each.weight) }),
          ...(each.value !== undefined && each.today !== undefined && each.value > each.today && { todayPct: pct(each.today / (each.value - each.today)) }),
          ...(each.gain && { gainPct: two(each.gain.percent) }),
          ...(each.target !== undefined && { targetPct: pct(each.target) }),
          ...(row?.gap !== undefined && { shortOfTargetPct: pct(row.gap) }),
          ...(row?.mark && { drifted: row.mark }),
          ...(!each.quote && each.own && { pricedByUserOn: each.own.date }),
          ...(amounts && holdingAmounts(each, row?.amount)),
        };
      }),
    cash: valued.cash.map(({ currency, weight, amount, value }) => ({ currency, ...(weight !== undefined && { weightPct: pct(weight) }), ...(amounts && { amount, ...(value !== undefined && { value: whole(value) }) }) })),
    ...(missing.length > 0 && { notInTotal: missing.map(({ name, what }) => `${name}: ${what}`) }),
    exposure: {
      ...(exposed.concentration && {
        largestPct: pct(exposed.concentration.largest.weight),
        fiveLargestPct: pct(exposed.concentration.five),
        asConcentratedAsEqualHoldings: Number(exposed.concentration.equal.toFixed(1)),
      }),
      sectorsPct: sliced(exposed.sectors),
      currenciesPct: sliced(exposed.currencies),
      countriesPct: sliced(exposed.countries),
      ...(failed.length > 0 && { notAnswered: failed }),
    },
    rules: {
      marginPct: pct(rules.margin),
      sectorLimits: drift.sectors.flatMap((row) => limitOut(row, amounts)),
      currencyLimits: drift.currencies.flatMap((row) => limitOut(row, amounts)),
    },
    risk,
    returnSinceStart: performance,
    ...(split && newMoney !== undefined && { newMoney: splitOut(newMoney, valued, parts, portfolio, split) }),
    source: "Yahoo Finance, prices may be delayed. What has drifted and how money is split follow from the user's own targets and limits, not advice.",
  };
}

const sliced = (slices: Slice[]) => Object.fromEntries(slices.map(({ name, weight }) => [name, pct(weight)]));

/** The totals over the panel. */
const totals = ({ total, today, gain }: ValuedPortfolio) => ({
  total: whole(total),
  today: whole(today),
  ...(gain && { gain: { total: whole(gain.total), fromSharePrices: whole(gain.price), fromExchangeRates: whole(gain.rate), notSplit: whole(gain.unsplit) } }),
});

const holdingAmounts = ({ shares, value, cost, paid, gain, quote }: ValuedPortfolio["holdings"][number], short?: number) => ({
  shares,
  ...(value !== undefined && { value: whole(value) }),
  ...(gain && { gain: whole(gain.total) }),
  ...(cost !== undefined && { averageCost: { amount: cost, currency: quote?.currency } }),
  ...(paid && { averagePaid: { amount: paid.cost, currency: paid.currency } }),
  ...(short !== undefined && { shortOfTarget: whole(short) }),
});

const limitOut = ({ name, weight, limit, over, amount }: LimitRow, amounts: boolean) =>
  limit === undefined ? [] : [{ name, weightPct: pct(weight), limitPct: pct(limit), ...(over !== undefined && { overPct: pct(over), ...(amounts && amount !== undefined && { over: whole(amount) }) }) }];

const fallOut = ({ size, from, to, back }: Fall) => ({ pct: rough(-size), from, to, madeUpBy: back ?? null });

async function riskOut(valued: ValuedPortfolio, base: string, amounts: boolean) {
  const { held, cash } = heldIn(valued, base);
  if (held.length === 0) return null;
  const weeks = await loadPriceWeeks(held.map(({ symbol }) => symbol), base);
  const risk = riskOf(held, cash, weeks);
  if (!risk) return null;
  return {
    from: risk.from,
    to: risk.to,
    yearlySwingPct: rough(risk.volatility),
    worstFall: risk.worst ? fallOut(risk.worst) : null,
    [`ifSp500Falls${rough(MARKET_FALL)}Pct`]: rough(risk.marketFall),
    ...(amounts && { [`ifSp500Falls${rough(MARKET_FALL)}Amount`]: Number((risk.marketFall * risk.covered * valued.total).toPrecision(2)) }),
    sp500InBaseCurrency: { ...(risk.market.volatility !== undefined && { yearlySwingPct: rough(risk.market.volatility) }), worstFall: risk.market.worst ? fallOut(risk.market.worst) : null },
    holdings: risk.holdings.map(({ symbol, volatility, beta }) => ({ symbol, yearlySwingPct: rough(volatility), [`ifSp500Falls${rough(MARKET_FALL)}Pct`]: rough(-MARKET_FALL * beta) })),
    mostAlike: risk.pairs.slice(0, PAIRS).map(({ a, b, correlation }) => ({ a, b, correlation: two(correlation) })),
    coversPct: pct(risk.covered),
    ...(risk.leftOut.length > 0 && { leftOut: risk.leftOut.map(({ symbol }) => symbol) }),
  };
}

/** The return since the first saved day. Null on that day itself, before there's one to give. */
async function returnOut(now: Date) {
  const performance = await loadPerformance(await readSavedDays(), now);
  if (!performance || performance.dates.length < 2) return null;
  const { base, dates, portfolio, markets, leftOut, failed } = performance;
  return {
    currency: base,
    from: dates[0],
    to: dates.at(-1),
    portfolioPct: pct(portfolio.at(-1)!),
    marketsPct: Object.fromEntries(markets.map(({ name, returns }) => [name, pct(returns.at(-1)!)])),
    ...(leftOut.length > 0 && { notCountedWithoutPrice: leftOut }),
    ...(failed.length > 0 && { notAnswered: failed }),
  };
}

function splitOut(money: number, valued: ValuedPortfolio, makeups: ReadonlyMap<string, Makeup>, { rules }: Portfolio, { grades, failed }: Awaited<ReturnType<typeof loadGrades>>) {
  const { lines, left } = splitMoney(money, valued, makeups, rules, new Map(grades.map((each) => [each.symbol, each])));
  return {
    money,
    split: lines.map(({ symbol, amount, shares, short, zone, graded, stop }) => ({
      symbol,
      amount,
      ...(amount > 0 && { shares: Number(shares.toPrecision(3)) }),
      dcaZone: graded ? ZONES[zone].label : "Not graded, counts as 1X",
      reason: short <= 0 ? "at or over its target" : stop?.by === "target" ? "filled to its target" : stop ? `stopped by the ${stop.name} limit` : ZONES[zone].multiple === 0 ? "a trim zone buys nothing" : "by its gap to target times its DCA multiple",
    })),
    leftAsCash: two(left),
    ...(lines.length === 0 && { note: "No holding has a target, so the rules split nothing. The user sets targets in PORT's Targets view." }),
    ...(failed.length > 0 && { notAnswered: failed }),
  };
}
