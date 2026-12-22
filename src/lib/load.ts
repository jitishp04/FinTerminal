// What the THS and VAL routes answer with, worked out here so FinTerminal's MCP tools answer from the same place.
import { ApiError } from "./api";
import { AT_ONCE, atMost } from "./atMost";
import * as fred from "./providers/fred";
import { nasdaq100Members, sp500Members } from "./providers/indexMembers";
import * as yahoo from "./providers/yahoo";
import { benchmarkFor } from "./thesis";
import type { IndexFailure, IndexValuation, Makeup, Thesis, Valuation } from "./types";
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
