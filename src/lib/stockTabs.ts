import { DCA_TYPES } from "./dca";
import { STOCK, type Tab } from "./pages";

/** Traded in the US: Yahoo ends another exchange's symbols with it, as in VOLV-B.ST. */
const inUs = (symbol: string) => !symbol.includes(".");

/** What a symbol is, as Yahoo's type for it, or told by how it's written until its quote is in. */
export function kindOf(symbol: string, type?: string): string {
  if (type) return type;
  if (symbol.startsWith("^")) return "INDEX";
  if (symbol.endsWith("=X")) return "CURRENCY";
  if (symbol.endsWith("=F")) return "FUTURE";
  return symbol.endsWith("-USD") ? "CRYPTOCURRENCY" : "EQUITY";
}

/** Whether there's anything on a tab for a symbol. The SEC and the option chains cover what trades in the US. */
function shows(fn: string, symbol: string, kind: string): boolean {
  if (fn === "DCA") return DCA_TYPES.has(kind);
  if (fn === "FA" || fn === "DCF" || fn === "INS") return kind === "EQUITY" && inUs(symbol);
  if (fn === "CF" || fn === "OMON") return (kind === "EQUITY" || kind === "ETF") && inUs(symbol);
  return true;
}

/**
 * The tabs of a symbol's page: those with something to show, and the one that's `open`, which says why it's empty.
 * `type` is Yahoo's, undefined until its quote is in, and null when it has none: then only the first tab has anything.
 */
export const stockTabs = (symbol: string, type: string | null | undefined, open: Tab): Tab[] =>
  STOCK.tabs.filter((tab) => tab === open || (type === null ? tab === STOCK.tabs[0] : shows(tab.fn, symbol, kindOf(symbol, type))));
