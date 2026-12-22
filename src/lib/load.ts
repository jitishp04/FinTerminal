// What several routes answer with, worked out here so FinTerminal's MCP tools answer from the same place.
import type { Grade } from "./allocate";
import { ApiError } from "./api";
import { AT_ONCE, atMost } from "./atMost";
import { rateSymbol, unitOf } from "./portfolio";
import { DCA_TYPES, gradeMonths } from "./dca";
import * as fred from "./providers/fred";
import { nasdaq100Members, sp500Members } from "./providers/indexMembers";
import * as yahoo from "./providers/yahoo";
import { afterJump, closesAt, weekEnds } from "./risk";
import { benchmarkFor } from "./thesis";
import type { IndexFailure, IndexValuation, Makeup, PriceWeeks, Thesis, Valuation } from "./types";
import { valueIndex } from "./valuation";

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

/** This month's DCA zone for each symbol, as its DCA panel shows it. One DCA can't grade isn't in `grades`; the ones Yahoo didn't answer for are in `failed`. */
export async function loadGrades(symbols: string[]): Promise<{ grades: (Grade & { symbol: string })[]; failed: string[] }> {
  const failed: string[] = [];
  const grades = await atMost(AT_ONCE, [...new Set(symbols)], async (symbol) => {
    try {
      const { type, days } = await yahoo.history(symbol);
      const latest = DCA_TYPES.has(type) ? gradeMonths(days).at(-1) : undefined;
      return latest && { symbol, zone: latest.zone, graded: latest.graded };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined;
      console.error(error);
      failed.push(symbol);
    }
  });
  return { grades: grades.filter((each) => each !== undefined), failed };
}

const SP500 = "^GSPC";

/** Five years of weekly prices in `base` for each symbol, and the S&P 500 to set them against. */
export async function loadPriceWeeks(symbols: string[], base: string, now = new Date()): Promise<PriceWeeks> {
  const weeks = weekEnds(now);
  const nothing = weeks.map(() => null);
  const failed: string[] = [];
  const jumped: Record<string, string> = {};
  const inBase = async (symbol: string) => {
    const { currency, days: all } = await yahoo.history(symbol);
    const { days, from } = afterJump(all);
    if (from && from > weeks[0]) jumped[symbol] = from;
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
