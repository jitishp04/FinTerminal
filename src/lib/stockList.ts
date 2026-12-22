// The list of your stocks beside a stock's page: which one shows, and in what order. Pure.
import { createLocalStore } from "./localStore";
import { STOCK, type Tab } from "./pages";
import { stockTabs } from "./stockTabs";

export type ListId = "own" | "watched";
export type Sort = "size" | "move" | "name";

export interface StockRow {
  symbol: string;
  name: string;
  /** Yahoo's type for it: undefined until its quote is in, null when it has none. */
  type?: string | null;
  /** Its share of the portfolio. */
  weight?: number;
  price?: number;
  /** Today's, in percent. */
  move?: number;
}

/** The list and the order you chose last, saved in the browser. */
export const listStore = createLocalStore("finterminal.stocks.v1");

export function parseChoice(raw: string | null): { list: ListId; sort: Sort } {
  let saved: { list?: unknown; sort?: unknown } | null = null;
  try {
    saved = JSON.parse(raw ?? "null");
  } catch {
    // Not ours: the defaults.
  }
  return { list: saved?.list === "watched" ? "watched" : "own", sort: saved?.sort === "move" || saved?.sort === "name" ? saved.sort : "size" };
}

/** The list to start with: one that has the stock on screen, or else one with anything in it. Your last choice goes first. */
export function pickList(last: ListId, symbol: string | undefined, lists: Record<ListId, string[]>): ListId {
  const order: ListId[] = last === "own" ? ["own", "watched"] : ["watched", "own"];
  return order.find((id) => symbol !== undefined && lists[id].includes(symbol)) ?? order.find((id) => lists[id].length > 0) ?? last;
}

/** The stock to start on: your largest holding with a price on Yahoo, as another has no chart or trend, or else the first you watch. */
export function firstStock(holdings: { symbol: string; value?: number; quote?: unknown }[], watched: string[]): string | undefined {
  const priced = holdings.filter(({ quote }) => quote);
  const largest = (priced.length > 0 ? priced : holdings).toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  return largest?.symbol ?? watched[0];
}

/** Highest first, and those without one last, in the order they came. */
const byHighest = (of: (row: StockRow) => number | undefined) => (a: StockRow, b: StockRow) => {
  const [x, y] = [of(a) ?? -Infinity, of(b) ?? -Infinity];
  return x === y ? 0 : y - x;
};

const ORDERS: Record<Sort, (a: StockRow, b: StockRow) => number> = {
  // What you only watch has no size, and stays in the order you put it.
  size: byHighest(({ weight }) => weight),
  move: byHighest(({ move }) => move),
  name: (a, b) => a.name.localeCompare(b.name),
};

/** The rows in order, or as they stood in `held`, so prices moving don't shuffle the list you're going through. */
export function sortStocks(rows: StockRow[], sort: Sort, held?: string[]): StockRow[] {
  const sorted = rows.toSorted(ORDERS[sort]);
  if (!held) return sorted;
  const place = ({ symbol }: StockRow) => (held.includes(symbol) ? held.indexOf(symbol) : held.length);
  return sorted.sort((a, b) => place(a) - place(b));
}

/** The tab a stock opens on when you come from another one's `tab`: the same, where it has it. */
export const tabFor = ({ symbol, type }: StockRow, tab: Tab): Tab => (stockTabs(symbol, type, STOCK.tabs[0]).includes(tab) ? tab : STOCK.tabs[0]);
