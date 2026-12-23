// What the demo says about each page. Each `clip` is shot by scripts/demo.mjs into demo/public/clips.
import type { Zoom } from "./parts";

export interface Feature {
  clip: string;
  /** The page and tab, shown as a badge. */
  code: string;
  title: string;
  line: string;
  /** Ends with the menu, and a stock's list, out of the window. */
  zoom: Zoom;
  /** Frames of the clip to skip, when what matters starts late in it. */
  trim?: number;
}

export interface Chapter {
  /** Shown on its own before the chapter. A word written *like this* is in the accent colour. */
  title: string;
  features: Feature[];
}

export const CHAPTERS: Chapter[] = [
  {
    title: "Start with what's *yours.*",
    features: [
      {
        clip: "home",
        code: "Home",
        title: "See what needs a look.",
        line: "Your portfolio today, and what changed: a trend, a buy zone, a report coming up.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.1 },
      },
      {
        clip: "port",
        code: "Portfolio",
        title: "Everything you own, live.",
        line: "Value, weight, gain and trend of each holding, in one currency. This one is made up.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.1 },
      },
      {
        clip: "risk",
        code: "Portfolio · Risk",
        title: "How far could it fall?",
        line: "Five years of prices at today's weights, and which holdings move together.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.15 },
      },
      {
        clip: "money",
        code: "Portfolio · New money",
        title: "Where should new money go?",
        line: "An amount split by the targets you set and each stock's buy zone.",
        zoom: { from: 1.1, to: 1.3, x: 0.6, y: 0.15 },
        // It opens as the amount is typed.
        trim: 26,
      },
    ],
  },
  {
    title: "Go deep on *any* *stock.*",
    features: [
      {
        clip: "stock",
        code: "Nvidia",
        title: "One stock, one page.",
        line: "Its chart, trend, buy zone, next report and news, with a tab for everything else.",
        zoom: { from: 1.05, to: 1.38, x: 1, y: 0.1 },
      },
      {
        clip: "ths",
        code: "Nvidia · Trend",
        title: "Check your thesis.",
        line: "Weekly trend, relative strength, RSI and buy signals in one view.",
        zoom: { from: 1.05, to: 1.38, x: 1, y: 0.1 },
      },
      {
        clip: "dca",
        code: "Nvidia · Buy zone",
        title: "Know when to buy more.",
        line: "Buy zones from 1X to 4X, backtested against plain monthly DCA.",
        zoom: { from: 1.1, to: 1.38, x: 1, y: 0.15 },
      },
      {
        clip: "dcf",
        code: "Apple · Valuation",
        title: "What's it really worth?",
        line: "10,000 discounted cash flow runs give a range of values per share.",
        zoom: { from: 1.15, to: 1.5, x: 0.83, y: 0.15 },
      },
      {
        clip: "fa",
        code: "Apple · Financials",
        title: "Straight from the filings.",
        line: "Income statement, balance sheet and cash flow from SEC EDGAR.",
        zoom: { from: 1.05, to: 1.38, x: 1, y: 0.35 },
      },
    ],
  },
  {
    title: "Then read the *whole* *market.*",
    features: [
      {
        clip: "markets",
        code: "Markets",
        title: "Today, in a sentence.",
        line: "Then the world's indices, the 11 US sectors and the biggest moves.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.1 },
      },
      {
        clip: "rot",
        code: "Markets · Rotation",
        title: "Catch the rotation.",
        line: "Which sectors are beating the market, fading or turning, on one map.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.3 },
      },
      {
        clip: "val",
        code: "Markets · Valuation",
        title: "Is the market expensive?",
        line: "Trailing and forward P/E for the S&P 500 and Nasdaq-100.",
        zoom: { from: 1.2, to: 1.5, x: 0.41, y: 0.1 },
      },
      {
        clip: "curv",
        code: "Economy · Yield curve",
        title: "Read the yield curve.",
        line: "Treasury yields by maturity, against a month and a year ago.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.3 },
      },
      {
        clip: "crypto",
        code: "Markets · Crypto",
        title: "Live, as it happens.",
        line: "Prices stream in from Coinbase and Finnhub.",
        zoom: { from: 1, to: 1.16, x: 1, y: 0.15 },
      },
    ],
  },
];

/** What a scene of the Claude chapter says. */
export interface Copy {
  code: string;
  title: string;
  line: string;
}

/** The chapter on Claude, in demo/ai.tsx. Its scores are the baselines in evals/BASELINES.md and the README. */
export const CLAUDE = {
  title: "Then let *Claude* *read* *it.*",
  mcp: {
    code: "MCP",
    title: "Claude calls in.",
    line: "FinTerminal is an MCP server: Claude Code uses its data as seven tools. The app never calls a model.",
  },
  brief: {
    clip: "brief",
    code: "News · Brief",
    title: "A brief every weekday.",
    line: "Claude writes what changed in your watchlist, quoting the SEC filings behind it.",
    zoom: { from: 1.05, to: 1.25, x: 0.68, y: 0.15 },
  } satisfies Feature,
  check: {
    code: "CHECKED",
    title: "Checked before you read it.",
    line: "Code checks every figure, date and quote against the data and the filings. A wrong one goes back to Claude.",
  },
  search: {
    code: "SEARCH_FILINGS",
    title: "Search the filings.",
    line: "Keyword search over a year of 10-Ks, 10-Qs and 8-Ks. In 52 of 60 test questions, the right passage is in the top 5.",
  },
  cloud: {
    code: "CLOUD",
    title: "Even with the PC off.",
    line: "A scheduled Claude Code session runs it all on a fresh cloud machine. You read the brief on your phone.",
  },
  evals: {
    code: "EVALS",
    title: "Measured, not guessed.",
    line: "Changes to the prompts and tools are graded on questions held out from tuning before they merge.",
  },
  scores: [
    { value: 61, of: 61, text: "held-out questions answered right, with the right tools" },
    { value: 27, of: 27, text: "briefs written right: nine cases, each three times" },
    { value: 52, of: 60, text: "filing questions with the right passage in the top 5" },
  ],
};

/** The rest, shown together as a wall of tiles. Each zooms about `x`, to the right of the menu, and of a stock's list. */
export const MORE: { clip: string; title: string; x: number }[] = [
  { clip: "ins", title: "Insider trades", x: 0.74 },
  { clip: "omon", title: "Options", x: 0.74 },
  { clip: "cf", title: "SEC filings", x: 0.74 },
  { clip: "eqs", title: "Stock screener", x: 0.36 },
  { clip: "most", title: "Top movers", x: 0.36 },
  { clip: "news", title: "News", x: 0.36 },
  { clip: "eco", title: "The economy", x: 0.36 },
  { clip: "sect", title: "Sectors", x: 0.36 },
  { clip: "w", title: "Watchlist", x: 0.36 },
];

/** The four looks, each a clip of Home. */
export const LOOKS: { clip: string; title: string }[] = [
  { clip: "look-dark", title: "Dark" },
  { clip: "look-light", title: "Light" },
  { clip: "look-blue", title: "White and blue" },
  { clip: "look-orange", title: "Black and orange" },
];
