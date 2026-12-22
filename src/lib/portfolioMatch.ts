// Finds the Yahoo symbol for each position in a broker's file. Server code only.
import { ApiError } from "./api";
import { atMost } from "./atMost";
import { isSymbol } from "./commands";
import { isCurrency, rateFor, unitOf } from "./portfolio";
import { doubt, type ImportRow, type Listing } from "./portfolioImport";
import { isinSymbols } from "./providers/yahoo";
import { quotes } from "./providers/quotes";
import { MAX_QUOTE_SYMBOLS, type Quote } from "./types";

/** What Yahoo adds to a ticker for each exchange, by the exchange's MIC. An exchange that isn't here is found by ISIN. */
const SUFFIXES: Record<string, string> = {
  XNAS: "", XNYS: "", XASE: "", ARCX: "", XSTO: ".ST", FNSE: ".ST", XHEL: ".HE", XCSE: ".CO", XOSL: ".OL", XETR: ".DE",
  XLON: ".L", XPAR: ".PA", XAMS: ".AS", XBRU: ".BR", XMIL: ".MI", XTSE: ".TO",
};

/** What matching a row takes: never how many shares, or what they cost. `symbol` is one already chosen for it. */
export type MatchRow = Pick<ImportRow, "isin" | "ticker" | "market" | "currency" | "price"> & { symbol?: string };

export interface Match {
  isin: string;
  /** The symbol chosen before, or the one whose currency and price fit the file's. */
  listing?: Listing;
  /** What else Yahoo has under the ISIN, when none fits. */
  others: Listing[];
}

/** The row's ticker as Yahoo writes it: "VOLV B" in Stockholm is VOLV-B.ST. */
function listedAs({ ticker, market }: MatchRow): string | undefined {
  const suffix = SUFFIXES[market];
  const symbol = ticker.trim().toUpperCase().replace(/[\s./]+/g, "-") + suffix;
  return suffix !== undefined && isSymbol(symbol) ? symbol : undefined;
}

function toListing({ symbol, name, exchange, currency, price }: Quote, rates: ReadonlyMap<string, Quote>, into: string): Listing[] {
  if (!currency) return [];
  const rate = rateFor(currency, into, rates);
  return [{ symbol, name, exchange, currency, ...(rate !== undefined && { price: price * rate }) }];
}

/** How many ISINs are looked up at once. */
const AT_ONCE = 4;

/**
 * A listing for each row, in their order. The ticker on its exchange comes first, then what Yahoo finds for the ISIN,
 * and either only counts if its currency and price fit the file's: Yahoo often answers an ISIN with another exchange's.
 */
export async function matchRows(rows: MatchRow[], currency: string): Promise<Match[]> {
  const guesses = rows.map((row) => row.symbol ?? listedAs(row));
  const pairs = [...new Set(rows.map((row) => unitOf(row.currency).currency))].filter((code) => code !== currency).map((code) => `${code}${currency}=X`);
  const first = [...new Set([...guesses.flatMap((symbol) => symbol ?? []), ...pairs])];
  const known = new Map((await quotes(first)).map((quote) => [quote.symbol, quote]));
  const listing = (symbol: string | undefined) => {
    const quote = symbol === undefined ? undefined : known.get(symbol);
    return quote ? toListing(quote, known, currency) : [];
  };

  return atMost(AT_ONCE, rows, async (row): Promise<Match> => {
    const { isin } = row;
    const [guess] = listing(guesses[rows.indexOf(row)]);
    // One the user chose stands, doubts and all: the panel shows them.
    if (guess && (row.symbol || !doubt(row, guess))) return { isin, listing: guess, others: [] };
    if (row.symbol) return { isin, others: [] };
    const symbols = await isinSymbols(isin);
    for (const quote of symbols.length > 0 ? await quotes(symbols) : []) known.set(quote.symbol, quote);
    const found = symbols.flatMap(listing);
    const fits = found.find((each) => !doubt(row, each));
    return fits ? { isin, listing: fits, others: [] } : { isin, others: [...(guess ? [guess] : []), ...found.filter((each) => each.symbol !== guess?.symbol)] };
  });
}

const isText = (value: unknown): value is string => typeof value === "string" && value.length <= 100;

/** The rows to match from a request's body, or a 400. */
export function checkMatch(body: unknown): { currency: string; rows: MatchRow[] } {
  const { currency, rows } = (typeof body === "object" && body !== null ? body : {}) as { currency?: unknown; rows?: unknown };
  if (typeof currency !== "string" || !isCurrency(currency) || !Array.isArray(rows) || rows.length === 0) throw new ApiError(400, 'Send the rows as { "currency": "SEK", "rows": [] }.');
  if (rows.length > MAX_QUOTE_SYMBOLS) throw new ApiError(400, `A portfolio holds at most ${MAX_QUOTE_SYMBOLS} symbols, and this file has ${rows.length}.`);
  return {
    currency,
    rows: rows.map((row): MatchRow => {
      const { isin, ticker, market, currency, price, symbol } = row ?? {};
      if (![isin, ticker, market, currency].every(isText) || typeof price !== "number") throw new ApiError(400, "Each row needs an isin, ticker, market, currency and price.");
      if (symbol !== undefined && !(isText(symbol) && isSymbol(symbol))) throw new ApiError(400, `Invalid symbol: ${symbol}`);
      return { isin, ticker, market, currency, price, ...(symbol !== undefined && { symbol }) };
    }),
  };
}
