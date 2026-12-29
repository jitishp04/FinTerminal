// The stocks on a market, from the lists behind Nasdaq's own stock screeners: Stockholm's main market, and the large
// companies on the US exchanges. Pure.
import { yahooTicker } from "./valuation";

/** Large enough: worth so many dollars. */
const LARGE = 5e9;
/** Listed beside the stocks, but not a share of the company: a warrant, a preferred share, a loan, a partnership's unit, an empty company. */
const NOT_SHARES = /warrant|\bunits?\b|\brights?\b|preferred|depositary shares|% |notes due|debenture|acquisition corp|subordinated|fund\b|convertible/i;
/** A foreign company's own shares, as they're sold in the US. Their names say what each one stands for. */
const FOREIGN = /american depositary/i;

interface ListedRow {
  symbol?: unknown;
  name?: unknown;
  marketCap?: unknown;
}

/** The large US-listed companies' shares, by Yahoo's symbols, from Nasdaq's stock screener. */
export function parseLargeUs(body: unknown): string[] {
  const rows = (body as { data?: { rows?: ListedRow[] } } | null)?.data?.rows ?? [];
  return rows.flatMap(({ symbol, name, marketCap }) => {
    if (typeof symbol !== "string" || typeof name !== "string" || symbol.includes("^") || !(Number(marketCap) >= LARGE)) return [];
    return NOT_SHARES.test(name) && !FOREIGN.test(name) ? [] : [yahooTicker(symbol)];
  });
}

/** Stockholm's main market by Yahoo's symbols: "ATCO A" is ATCO-A.ST there. */
export function parseStockholm(body: unknown): string[] {
  const rows = (body as { data?: { instrumentListing?: { rows?: ListedRow[] } } } | null)?.data?.instrumentListing?.rows ?? [];
  return rows.flatMap(({ symbol }) => (typeof symbol === "string" ? [`${symbol.trim().replaceAll(" ", "-")}.ST`] : []));
}
