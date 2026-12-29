// What several routes answer with, worked out here so FinTerminal's MCP tools answer from the same place.
import { ApiError } from "./api";
import { AT_ONCE, atMost } from "./atMost";
import { localDate, weekdayBefore } from "./changes";
import { DCA_TYPES, gradeMonths } from "./dca";
import { type PastTrade, pastTrades, recordOf } from "./pastTrades";
import { MARKETS, type Performance, performanceOf, type SavedDay } from "./performance";
import { rateSymbol, unitOf } from "./portfolio";
import * as fred from "./providers/fred";
import { largeUsShares, nasdaq100Members, sp500Members, sp500Sectors, stockholmShares } from "./providers/indexMembers";
import { quotes } from "./providers/quotes";
import * as yahoo from "./providers/yahoo";
import { closesAt, steady, weekEnds } from "./risk";
import { readSignal, type SignalList, type Signals, type StockSignal } from "./ruleSignals";
import { companyOf, costOf, type Finds, fits, makesMoney, type MarketId, MARKETS as LOOK_IN, mightFit, tradesEnough, yours } from "./signalFinder";
import { closesOn, isOpen, type LoggedTrade, readMine } from "./signalTrades";
import { benchmarkFor } from "./thesis";
import type { History, IndexFailure, IndexMap, IndexValuation, Makeup, PriceWeeks, Thesis, Valuation } from "./types";
import { valueIndex } from "./valuation";
import { type Grades, readTrend, type Trends } from "./worthALook";

/** What each symbol is made of. The ones Yahoo didn't answer for are in `failed`; one it doesn't know has no parts. */
export async function loadMakeups(symbols: string[]): Promise<{ makeups: Makeup[]; failed: string[] }> {
  const failed: string[] = [];
  const makeups = await atMost(AT_ONCE, [...new Set(symbols)], (symbol) =>
    yahoo.makeup(symbol).catch((error: unknown): Makeup | undefined => {
      if (error instanceof ApiError && error.status === 404) return { symbol, fund: false, parts: {} };
      console.error(error);
      failed.push(symbol);
    }),
  );
  return { makeups: makeups.filter((each) => each !== undefined), failed };
}

/** This month's DCA zone for each symbol, as its DCA panel shows it, and the month before's where both are graded. One DCA can't grade isn't in `grades`; the ones Yahoo didn't answer for are in `failed`. */
export async function loadGrades(symbols: string[]): Promise<Grades> {
  const failed: string[] = [];
  const grades = await atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
    try {
      const { type, days } = await yahoo.history(symbol);
      const [before, latest] = DCA_TYPES.has(type) ? [undefined, ...gradeMonths(days)].slice(-2) : [];
      return latest && { symbol, zone: latest.zone, graded: latest.graded, ...(before?.graded && { before: before.zone }) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined;
      console.error(error);
      failed.push(symbol);
    }
  });
  return { grades: grades.filter((each) => each !== undefined), failed };
}

/** Each symbol's trend, and which changed in a week. */
export async function loadTrends(symbols: string[], now = new Date()): Promise<Trends> {
  const trends: Trends["trends"] = {};
  const failed: string[] = [];
  const short: string[] = [];
  const changes = await atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
    try {
      // The Trend tab reads these same daily bars, from further back.
      const { trend, changes } = readTrend(symbol, await yahoo.chart(symbol, "6M"), now);
      if (trend) trends[symbol] = trend;
      if (changes) return changes;
      short.push(symbol);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) short.push(symbol);
      else {
        console.error(error);
        failed.push(symbol);
      }
    }
    return [];
  });
  return { trends, changes: changes.flat(), failed, short };
}

/** Where the rule is on each of your stocks after its last close, those you follow and those you've logged and still own, by name where Yahoo gives one. */
export async function loadSignals(list: SignalList, trades: LoggedTrade[] = [], now = new Date()): Promise<Signals> {
  const open = new Map(trades.filter(isOpen).map((trade) => [trade.symbol, trade]));
  // What you own is always checked, followed or not.
  const symbols = yours(list, trades);
  if (symbols.length === 0) return { stocks: [], short: [], unknown: [], failed: [] };
  const short: string[] = [];
  const unknown: string[] = [];
  const failed: string[] = [];
  const past: PastTrade[] = [];
  // Without the names, the symbols do.
  const named = quotes(symbols).catch(() => []);
  const read = await atMost(AT_ONCE, symbols, async (symbol) => {
    const rule = { rule: list.rule, cost: costOf(list, symbol) };
    try {
      const { days: raw, splits } = await yahoo.history(symbol);
      const { days } = steady(raw);
      const signal = readSignal(symbol, days, rule, localDate(now));
      if (!signal) {
        short.push(symbol);
        return undefined;
      }
      past.push(...pastTrades(days, rule.rule, rule.cost));
      const mine = open.get(symbol);
      return { ...signal, ...(mine && { mine: readMine({ days, splits }, mine, rule) }) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) unknown.push(symbol);
      else {
        console.error(error);
        failed.push(symbol);
      }
    }
  });
  const names = new Map((await named).map(({ symbol, name }) => [symbol, name]));
  const stocks = read.flatMap((signal) => (signal ? [{ ...signal, ...(names.has(signal.symbol) && { name: names.get(signal.symbol) }) }] : []));
  return { stocks, record: recordOf(past), short, unknown, failed };
}

/** The S&P 500 on the days you bought and sold the trades you've finished. Its dividends are left out, as they are of yours. */
export async function loadIndexCloses(trades: LoggedTrade[]): Promise<Record<string, number>> {
  const dates = trades.flatMap(({ bought, sold }) => (sold === undefined ? [] : [bought, sold]));
  return dates.length === 0 ? {} : closesOn(dates, (await yahoo.history(SP500)).days);
}

/** The symbols it looks through on a market. */
async function symbolsOn(market: MarketId): Promise<string[]> {
  if (market === "stockholm") return stockholmShares();
  const index = await sp500Members();
  if (market === "sp500") return index;
  const inIndex = new Set(index.map(companyOf));
  return (await largeUsShares()).filter((symbol) => !inIndex.has(companyOf(symbol)));
}

/** A market's stocks that trade enough, make money and fit the rule by their last close. One quote for all says which of them can, and only their prices are asked for. */
export async function loadFinds(list: SignalList, market: MarketId, now = new Date()): Promise<Finds> {
  const { least } = LOOK_IN.find(({ id }) => id === market)!;
  const symbols = await symbolsOn(market);
  const trends = await yahoo.memberTrends(symbols);
  // The index's all count. Elsewhere, one that Yahoo has no quote for isn't known to trade enough.
  const traded = least > 0 ? tradesEnough(trends, least) : trends;
  const members = least > 0 ? traded.length : symbols.length;
  const possible = traded.filter((member) => makesMoney(member) && mightFit(member, list.rule));
  let failed = members - traded.length;
  const read = await atMost(AT_ONCE, possible, async ({ symbol, name }): Promise<StockSignal[]> => {
    try {
      const { days } = steady((await yahoo.recentHistory(symbol)).days);
      const signal = readSignal(symbol, days, { rule: list.rule, cost: costOf(list, symbol) }, localDate(now));
      return signal && fits(signal) ? [{ ...signal, name }] : [];
    } catch (error) {
      console.error(error);
      failed += 1;
      return [];
    }
  });
  return { members, stocks: read.flat(), failed };
}

const SP500 = "^GSPC";
/** Days with a close in most weeks. */
const TRADING_WEEK = 5;

/** Five years of weekly prices in `base` for each symbol, and the S&P 500 to set them against. */
export async function loadPriceWeeks(symbols: string[], base: string, now = new Date()): Promise<PriceWeeks> {
  const weeks = weekEnds(now);
  const nothing = weeks.map(() => null);
  const failed: string[] = [];
  const jumped: Record<string, string> = {};
  const inBase = async (symbol: string) => {
    const { currency, days: all } = await yahoo.history(symbol);
    const { days, jumps } = steady(all);
    const last = jumps.at(-1);
    if (last && last > weeks[0]) jumped[symbol] = last;
    const closes = closesAt(weeks, days);
    if (!currency || currency === base) return closes;
    const unit = unitOf(currency);
    const rates = unit.currency === base ? weeks.map(() => 1) : closesAt(weeks, (await yahoo.history(rateSymbol(unit.currency, base))).days);
    return closes.map((close, i) => (close === null || rates[i] === null ? null : close * unit.size * rates[i]));
  };
  const [market, marketInBase, closes] = await Promise.all([
    yahoo.history(SP500).then(({ days }) => closesAt(weeks, days)),
    inBase(SP500),
    atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
      const found = await inBase(symbol).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return nothing;
        console.error(error);
        failed.push(symbol);
        return nothing;
      });
      return [symbol, found] as const;
    }),
  ]);
  return { weeks, closes: Object.fromEntries(closes), market, marketInBase, failed, jumped };
}

/** A close a week from each symbol's six-month chart, to the latest one. A symbol that fails has none. */
export async function loadLines(symbols: string[]): Promise<Record<string, number[]>> {
  const lines = await atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
    try {
      const { bars, from } = await yahoo.chart(symbol, "6M");
      const closes = bars.filter(({ time }) => time >= from).map(({ close }) => close);
      return [symbol, closes.filter((_, i) => (closes.length - 1 - i) % TRADING_WEEK === 0)] as const;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) console.error(error);
      return [symbol, []] as const;
    }
  });
  return Object.fromEntries(lines);
}

/** How the portfolio has done since the first of the `saved` days with something in it, to the last full weekday. Undefined before there is one. */
export async function loadPerformance(saved: SavedDay[], now = new Date()): Promise<Performance | undefined> {
  const first = saved.findIndex(({ portfolio }) => portfolio.holdings.length + portfolio.cash.length > 0);
  if (first < 0) return undefined;
  const days = saved.slice(first);
  const { base } = saved[saved.length - 1].portfolio;

  const histories = new Map<string, History>();
  const failed: string[] = [];
  const jumped: Record<string, string> = {};
  const load = (symbols: string[]) =>
    atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
      try {
        const history = await yahoo.history(symbol);
        const { days: closes, jumps } = steady(history.days);
        const jump = jumps.at(-1);
        if (jump && jump > days[0].date) jumped[symbol] = jump;
        histories.set(symbol, { ...history, days: closes });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return;
        console.error(error);
        failed.push(symbol);
      }
    });

  const holdings = days.flatMap(({ portfolio }) => portfolio.holdings);
  await load([...holdings.map(({ symbol }) => symbol), ...MARKETS.map(({ symbol }) => symbol)]);
  // What each trades in is known now, so which exchange rates are needed is too.
  const quoted = [...histories.values()].flatMap(({ currency }) => (currency ? [unitOf(currency).currency] : []));
  const currencies = [...quoted, ...holdings.flatMap(({ own }) => own?.currency ?? []), ...days.flatMap(({ portfolio }) => portfolio.cash.map(({ currency }) => currency))];
  await load(currencies.filter((currency) => currency !== base).map((currency) => rateSymbol(currency, base)));
  return { ...performanceOf(days, histories, weekdayBefore(localDate(now))), jumped, failed };
}

/** A symbol's weeks, its market's over the same years, and its report dates. With `before`, the weeks as they stood before that day. */
export async function loadThesis(symbol: string, before?: string): Promise<Thesis> {
  const stock = await yahoo.weekly(symbol, before);
  const benchmark = benchmarkFor(stock.currency);
  // The chart stands without the dates: their row in the table just says n/a.
  const [market, earnings] = await Promise.all([yahoo.weekly(benchmark.symbol, before), yahoo.earningsDates(symbol).catch(() => [])]);
  // The market's last close before the stock begins is kept, for a first week the market didn't trade.
  const first = market.weeks.findLastIndex(({ time }) => time <= stock.weeks[0]?.time);
  const weeks = market.weeks.slice(Math.max(first, 0)).map(({ time, close }) => ({ time, close }));
  return { ...stock, benchmark: { ...benchmark, weeks }, earnings };
}

const INDICES = [
  { name: "S&P 500", symbol: "^GSPC", members: sp500Members },
  { name: "Nasdaq-100", symbol: "^NDX", members: nasdaq100Members },
];

/**
 * Each index's P/E and EPS on trailing earnings and on this and next fiscal year's estimates, and the
 * 10-year Treasury yield. An index that can't be worked out comes with its error, and the other still shows.
 */
export async function loadValuation(): Promise<Valuation> {
  const [levels, treasury] = await Promise.all([
    yahoo.quote(INDICES.map(({ symbol }) => symbol)).catch(() => []),
    fred.latest("DGS10").catch(() => undefined),
  ]);
  const indices = await Promise.all(
    INDICES.map(async ({ name, symbol, members }): Promise<IndexValuation | IndexFailure> => {
      try {
        const list = await members();
        const quote = levels.find((each) => each.symbol === symbol);
        const valued = valueIndex({ name, symbol }, list, await yahoo.memberEarnings(list), quote?.price);
        return quote?.time === undefined ? valued : { ...valued, time: quote.time };
      } catch (error) {
        return { name, symbol, error: error instanceof ApiError ? error.message : "The data source failed. Try again shortly." };
      }
    }),
  );
  return { indices, ...(treasury && { treasury }) };
}

/** Every S&P 500 stock with its sector, its size and the day's move. */
export async function loadIndexMap(): Promise<IndexMap> {
  const members = await sp500Sectors();
  const quotes = await yahoo.memberQuotes(members.map(({ symbol }) => symbol));
  const sectors = new Map(members.map(({ symbol, sector }) => [symbol, sector]));
  return { members: members.length, stocks: quotes.map((quote) => ({ ...quote, sector: sectors.get(quote.symbol) })) };
}
