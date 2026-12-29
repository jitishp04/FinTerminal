import { isArg, isSymbol, type Command } from "./commands";

/** One screen of a page. A page's first tab is at the page's own address. */
export interface Tab {
  /** The end of its address: "risk" in /portfolio/risk. */
  slug: string;
  title: string;
  fn: string;
  /** Functions with no tab of their own, which this one shows too. */
  also?: string[];
  arg?: string;
  /** For search, where the function's own line is about another tab. */
  description?: string;
}

export interface Page {
  slug: string;
  title: string;
  tabs: Tab[];
}

/** Your portfolio and what needs you. It has an address besides "/", which some layouts give to something else. */
export const HOME: Page = { slug: "home", title: "Home", tabs: [{ slug: "", title: "Home", fn: "HOME" }] };

const PORTFOLIO: Page = {
  slug: "portfolio",
  title: "Portfolio",
  tabs: [
    { slug: "", title: "Holdings", fn: "PORT" },
    { slug: "exposure", title: "Exposure", fn: "PORT", arg: "EXPOSURE", description: "What you own by sector, currency and country" },
    { slug: "risk", title: "Risk", fn: "PORT", arg: "RISK", description: "How much it moves, its worst fall, and what moves together" },
    { slug: "targets", title: "Targets", fn: "PORT", arg: "TARGETS", description: "How far each holding is from the share you want it to be" },
    { slug: "new-money", title: "New money", fn: "PORT", arg: "MONEY", description: "This month's amount, split by your own targets and limits" },
    { slug: "return", title: "Return", fn: "PORT", arg: "RETURN", description: "How it has done beside the S&P 500 and OMXS30" },
  ],
};

export const PORTFOLIO_TABS = PORTFOLIO.tabs;

/** The pages in the menu, in its order. */
export const MENU: Page[] = [
  HOME,
  PORTFOLIO,
  {
    slug: "watchlist",
    title: "Watchlist",
    tabs: [
      { slug: "", title: "Watchlist", fn: "W" },
      { slug: "signals", title: "Signals", fn: "W", arg: "SIGNALS", description: "What to buy, sell or hold by your mean reversion rule, on the S&P 500, Stockholm and the stocks you follow, and a log of your trades" },
    ],
  },
  {
    slug: "markets",
    title: "Markets",
    tabs: [
      { slug: "", title: "Today", fn: "WEI" },
      { slug: "heatmap", title: "Heatmap", fn: "MAP" },
      { slug: "sectors", title: "Sectors", fn: "SECT" },
      { slug: "rotation", title: "Rotation", fn: "ROT" },
      { slug: "valuation", title: "Valuation", fn: "VAL" },
      { slug: "movers", title: "Movers", fn: "MOST" },
      { slug: "currencies", title: "Currencies", fn: "FX" },
      { slug: "commodities", title: "Commodities", fn: "CMDTY" },
      { slug: "crypto", title: "Crypto", fn: "CRYPTO" },
    ],
  },
  {
    slug: "economy",
    title: "Economy",
    tabs: [
      { slug: "", title: "Indicators", fn: "ECO" },
      { slug: "yield-curve", title: "Yield curve", fn: "CURV" },
    ],
  },
  { slug: "find-stocks", title: "Find stocks", tabs: [{ slug: "", title: "Find stocks", fn: "EQS" }] },
  {
    slug: "playground",
    title: "Playground",
    tabs: [
      { slug: "", title: "Result", fn: "LAB" },
      { slug: "luck", title: "Luck", fn: "LAB", arg: "LUCK", description: "Whether the algorithm beat luck, and how else it could have gone: two Monte Carlo tests" },
      { slug: "settings", title: "Other settings", fn: "LAB", arg: "SETTINGS", description: "What other settings made, on the older years and the newer" },
      { slug: "trades", title: "Trades", fn: "LAB", arg: "TRADES", description: "Every time the algorithm bought and sold" },
    ],
  },
  {
    slug: "news",
    title: "News",
    tabs: [
      { slug: "", title: "Headlines", fn: "N" },
      { slug: "brief", title: "Brief", fn: "BRIEF" },
    ],
  },
];

/** One symbol's page, at /stock/<symbol>. */
export const STOCK: Page = {
  slug: "stock",
  title: "Stock",
  tabs: [
    { slug: "", title: "Overview", fn: "GP", also: ["DES"], description: "Its price, trend and buy zone, what you own of it, and its news" },
    { slug: "trend", title: "Trend", fn: "THS" },
    { slug: "financials", title: "Financials", fn: "FA" },
    { slug: "buy-zone", title: "Buy zone", fn: "DCA" },
    { slug: "valuation", title: "Valuation", fn: "DCF" },
    { slug: "filings", title: "Filings", fn: "CF" },
    { slug: "insiders", title: "Insiders", fn: "INS" },
    { slug: "options", title: "Options", fn: "OMON" },
    { slug: "news", title: "News", fn: "N", description: "The latest headlines about it" },
  ],
};

export const HELP: Page = { slug: "help", title: "All functions", tabs: [{ slug: "", title: "All functions", fn: "HELP" }] };

export const SETTINGS: Page = { slug: "settings", title: "Settings", tabs: [{ slug: "", title: "Settings", fn: "SET" }] };

/** Every page but the stock's. */
export const PAGES = [...MENU, SETTINGS, HELP];

/** What "/" opens. */
const FRONT: Command = { fn: "HOME", args: [] };

/** Where the economy page's charts of one FRED series are: /economy/series/UNRATE. */
const SERIES = "series";

/** The page and tab a command is on. A FRED series is on the tab that lists them. */
export function placeOf({ fn, symbol, args }: Command): { page: Page; tab: Tab } {
  const places = (symbol === undefined ? PAGES : [STOCK]).flatMap((page) => page.tabs.map((tab) => ({ page, tab })));
  const place = places.find(({ tab }) => tab.fn === fn && tab.arg === args[0]) ?? places.find(({ tab }) => tab.fn === fn || tab.also?.includes(fn));
  if (!place) throw new Error(`No page for ${fn}`);
  return place;
}

/** A command's address: `KO DCA` → "/stock/KO/buy-zone". */
export function pathOf(command: Command): string {
  const { symbol, args } = command;
  const { page, tab } = placeOf(command);
  const series = args[0] !== undefined && tab.arg === undefined ? [SERIES, args[0]] : [];
  return `/${[page.slug, symbol && encodeURIComponent(symbol), tab.slug, ...series].filter(Boolean).join("/")}`;
}

/** What an address opens, or null when there's no such page. `path` is as the browser has it, encoded: "/stock/%5EGSPC". */
export function commandAt(path: string): Command | null {
  let parts: string[];
  try {
    parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (parts.length === 0) return FRONT;

  const [slug, ...rest] = parts;
  if (slug === STOCK.slug) {
    const symbol = rest.shift()?.toUpperCase();
    const tab = tabAt(STOCK, rest);
    return tab && symbol && isSymbol(symbol) ? { fn: tab.fn, symbol, args: [] } : null;
  }
  if (slug === "economy" && rest.length === 2 && rest[0] === SERIES) {
    const id = rest[1].toUpperCase();
    return isArg(id) ? { fn: "ECO", args: [id] } : null;
  }
  const page = PAGES.find((each) => each.slug === slug);
  const tab = page && tabAt(page, rest);
  return tab ? { fn: tab.fn, args: tab.arg ? [tab.arg] : [] } : null;
}

const tabAt = (page: Page, [slug = "", ...more]: string[]) => (more.length > 0 ? undefined : page.tabs.find((tab) => tab.slug === slug));

/** The page's name for its heading and the browser's tab: "KO · Buy zone", "Markets · Sectors", "Portfolio". */
export function pageTitle(command: Command): string {
  const { page, tab } = placeOf(command);
  const detail = command.args[0] !== undefined && tab.arg === undefined ? command.args[0] : tab.slug && tab.title;
  return [command.symbol ?? page.title, detail].filter(Boolean).join(" · ");
}
