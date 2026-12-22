// The companies search offers first: what you own and what you watch. Server code only.
import { readPortfolio } from "./portfolioFile";
import { quotes } from "./providers/quotes";
import { type Company, MAX_QUOTE_SYMBOLS } from "./types";
import { readWatchlist } from "./watchlistFile";

/** Your holdings, then your watchlist, by name. While Yahoo is down, by symbol alone. */
export async function myCompanies(): Promise<Company[]> {
  const [{ holdings }, { symbols: watched }] = await Promise.all([readPortfolio(), readWatchlist()]);
  // A holding Yahoo has no price for has no page either.
  const symbols = [...new Set([...holdings.filter(({ own }) => !own).map(({ symbol }) => symbol), ...watched])];
  const batches = Array.from({ length: Math.ceil(symbols.length / MAX_QUOTE_SYMBOLS) }, (_, i) => symbols.slice(i * MAX_QUOTE_SYMBOLS, (i + 1) * MAX_QUOTE_SYMBOLS));
  const answers = await Promise.all(batches.map((batch) => quotes(batch).catch(() => [])));
  const known = new Map(answers.flat().map((quote) => [quote.symbol, quote]));
  return symbols.map((symbol) => {
    const { name, exchange } = known.get(symbol) ?? {};
    return { symbol, ...(name && { name }), ...(exchange && { exchange }) };
  });
}
