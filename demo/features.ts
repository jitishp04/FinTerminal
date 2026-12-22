// What the demo says about each function. Each `clip` is shot by scripts/demo.mjs into demo/public/clips.
import type { Zoom } from "./parts";

export interface Feature {
  clip: string;
  /** The command that opened it, shown as a badge. */
  code: string;
  title: string;
  line: string;
  zoom: Zoom;
  /** Frames of the clip to skip, when what matters starts late in it. */
  trim?: number;
}

export interface Chapter {
  /** Shown on its own before the chapter. A word written *like this* is amber. */
  title: string;
  features: Feature[];
}

export const CHAPTERS: Chapter[] = [
  {
    title: "Go deep on *any* *stock.*",
    features: [
      {
        clip: "gp",
        code: "NVDA GP",
        title: "Charts that keep up.",
        line: "Candles, moving averages and volume, from one day to five years.",
        zoom: { from: 1.05, to: 1.25, x: 0.5, y: 0.45 },
      },
      {
        clip: "ths",
        code: "NVDA THS",
        title: "Check your thesis.",
        line: "Weekly trend, relative strength, RSI and buy signals in one view.",
        // Toward the right, where the summary sits beside the chart.
        zoom: { from: 1.05, to: 1.25, x: 1, y: 0.35 },
      },
      {
        clip: "dca",
        code: "NVDA DCA",
        title: "Know when to buy more.",
        line: "Buy zones from 1X to 4X, backtested against plain monthly DCA.",
        zoom: { from: 1.7, to: 1.15, x: 0, y: 0.1 },
      },
      {
        clip: "dcf",
        code: "AAPL DCF",
        title: "What's it really worth?",
        line: "10,000 discounted cash flow runs give a range of values per share.",
        // The panel's content sits in its left half.
        zoom: { from: 1.5, to: 1.7, x: 0, y: 0.05 },
      },
      {
        clip: "fa",
        code: "AAPL FA",
        title: "Straight from the filings.",
        line: "Income statement, balance sheet and cash flow from SEC EDGAR.",
        zoom: { from: 1.15, to: 1.4, x: 0, y: 0.3 },
      },
      {
        clip: "ins",
        code: "NVDA INS",
        title: "Follow the insiders.",
        line: "What executives and directors bought and sold, from their Form 4s.",
        // Wide enough to keep the Sale column at the right.
        zoom: { from: 1.1, to: 1.2, x: 0, y: 0.12 },
      },
    ],
  },
  {
    title: "Then read the *whole* *market.*",
    features: [
      {
        clip: "val",
        code: "VAL",
        title: "Is the market expensive?",
        line: "Trailing and forward P/E for the S&P 500 and Nasdaq-100.",
        zoom: { from: 1.9, to: 1.75, x: 0, y: 0.08 },
      },
      {
        clip: "sect",
        code: "SECT",
        title: "Every sector at a glance.",
        line: "The 11 US sectors as a heatmap of the day's moves.",
        zoom: { from: 1.5, to: 1.7, x: 0, y: 0.05 },
      },
      {
        clip: "rot",
        code: "ROT",
        title: "Catch the rotation.",
        line: "Which sectors are beating the market, fading or turning, on one map.",
        // Toward the right, keeping the table beside the map.
        zoom: { from: 1.1, to: 1.25, x: 1, y: 0.1 },
      },
      {
        clip: "eco",
        code: "ECO",
        title: "The macro picture.",
        line: "Rates, inflation, jobs and growth from FRED, or chart any of its series.",
        // The clip opens a row's chart, so it stays wide, and starts as the pointer reaches the row.
        zoom: { from: 1, to: 1.1, x: 0.3, y: 0.3 },
        trim: 40,
      },
      {
        clip: "curv",
        code: "CURV",
        title: "Read the yield curve.",
        line: "Treasury yields by maturity, against a month and a year ago.",
        zoom: { from: 1.1, to: 1.2, x: 0.8, y: 0.4 },
      },
      {
        clip: "crypto",
        code: "CRYPTO",
        title: "Live, as it happens.",
        line: "Prices stream in from Coinbase and Finnhub.",
        zoom: { from: 1.4, to: 1.6, x: 0, y: 0.12 },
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
    code: "BRIEF",
    title: "A brief every weekday.",
    line: "Claude writes what changed in your watchlist, quoting the SEC filings behind it.",
    zoom: { from: 1.15, to: 1.35, x: 0, y: 0.15 },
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

/** The rest, shown together as a wall of tiles. */
export const MORE: { clip: string; code: string; title: string }[] = [
  { clip: "omon", code: "OMON", title: "Options chain" },
  { clip: "eqs", code: "EQS", title: "Stock screener" },
  { clip: "most", code: "MOST", title: "Top movers" },
  { clip: "news", code: "N", title: "News" },
  { clip: "wei", code: "WEI", title: "World indices" },
  { clip: "fx", code: "FX", title: "Currencies" },
  { clip: "cmdty", code: "CMDTY", title: "Commodities" },
  { clip: "cf", code: "CF", title: "SEC filings" },
  { clip: "w", code: "W", title: "Watchlist" },
];
