// The tools FinTerminal gives Claude over MCP: read-only, worked out by the same code as the panels, and each
// answer says when its data is from. What the descriptions say is what Claude goes by, so the evals test them too.
import { ApiError } from "./api";
import { isSymbol } from "./commands";
import { loadThesis, loadValuation } from "./load";
import type { Tool } from "./mcp";
import { quotes } from "./providers/quotes";
import { readWeeks, summaryRows } from "./thesis";
import { MAX_QUOTE_SYMBOLS, type Quote, type Thesis } from "./types";

const YAHOO = "Yahoo Finance (unofficial). Prices may be delayed.";

/** `value` to `places` decimals, or undefined. */
const round = (value: number | undefined, places = 2) => (value === undefined ? undefined : Number(value.toFixed(places)));

/** Epoch seconds as a date, e.g. "2026-12-07". */
const isoDate = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);

function readSymbol(value: unknown): string {
  const symbol = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!isSymbol(symbol)) throw new ApiError(400, `Invalid symbol: ${String(value)}`);
  return symbol;
}

function quoteOut({ symbol, name, type, currency, exchange, price, change, changePercent, previousClose, dayHigh, dayLow, volume, marketState, time }: Quote) {
  return {
    symbol,
    name,
    type,
    currency,
    exchange,
    price,
    change: round(change, 4),
    changePercent: round(changePercent),
    previousClose,
    dayLow,
    dayHigh,
    volume,
    marketState,
    time: time === undefined ? undefined : new Date(time * 1000).toISOString(),
  };
}

const quote: Tool = {
  name: "quote",
  description:
    "Latest price and today's change for stocks, ETFs, indices, currencies, futures and crypto, as Yahoo Finance writes them: " +
    "AAPL, SPY, ^GSPC (S&P 500), ^OMX (OMXS30), EURUSD=X, CL=F (crude oil), BTC-USD; Swedish shares end in .ST, e.g. VOLV-B.ST. " +
    "changePercent is in percent: -0.76 means -0.76%. Each quote has the time of its price. Symbols with no data are listed in notFound.",
  inputSchema: {
    type: "object",
    properties: { symbols: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_QUOTE_SYMBOLS } },
    required: ["symbols"],
    additionalProperties: false,
  },
  async run({ symbols }) {
    if (!Array.isArray(symbols) || symbols.length === 0) throw new ApiError(400, "Give symbols as a list, e.g. [\"AAPL\"]");
    if (symbols.length > MAX_QUOTE_SYMBOLS) throw new ApiError(400, `At most ${MAX_QUOTE_SYMBOLS} symbols at a time`);
    const asked = [...new Set(symbols.map(readSymbol))];
    const found = await quotes(asked);
    return {
      quotes: found.map(quoteOut),
      notFound: asked.filter((symbol) => !found.some((each) => each.symbol === symbol)),
      source: YAHOO,
    };
  },
};

/** What THS shows for the latest week, without Market mood. */
export function thesisOut(thesis: Thesis) {
  const read = readWeeks(thesis);
  const latest = read.at(-1);
  if (!latest) throw new ApiError(404, `No data for ${thesis.symbol}`);
  const rows = summaryRows(thesis, read, undefined).filter(({ label }) => label !== "Market mood");
  const signal = read.findLast(({ label }) => label !== undefined);
  const momentum = read.findLast(({ momentum }) => momentum);
  return {
    symbol: thesis.symbol,
    currency: thesis.currency,
    market: thesis.benchmark.name,
    week: isoDate(latest.bar.time),
    close: round(latest.bar.close, 4),
    summary: Object.fromEntries(rows.map(({ label, value }) => [label, value])),
    line40w: round(latest.trend),
    line40wRising: latest.rising,
    rsi14w: round(latest.rsi, 1),
    relativeStrength: round(latest.strength, 1),
    latestSignal: signal ? { label: signal.label, week: isoDate(signal.bar.time) } : null,
    latestMomentumWeek: momentum ? isoDate(momentum.bar.time) : null,
    source: YAHOO,
  };
}

const thesisCheck: Tool = {
  name: "thesis_check",
  description:
    "FinTerminal's thesis check (THS) for one symbol, on weekly candles, as of the latest week (its Monday; it may still be trading). " +
    "summary is the table THS shows: Trend (Uptrend: above a rising 40-week line; Downtrend: re-check: below a falling one; else Mixed), " +
    "the close against the 40-week line, the 12-month return beside its market's (the S&P 500, or OMXS30 for Swedish shares), " +
    "relative strength against that market, the distance from the 52-week high, and the stock's return less the market's in each earnings week. " +
    "latestSignal is the last BUY (a dip to the lower 20-week Bollinger band, or RSI 40 or below, in an uptrend) or VOL (heavy buying in an uptrend). " +
    "Percentages in summary are whole numbers.",
  inputSchema: { type: "object", properties: { symbol: { type: "string" } }, required: ["symbol"], additionalProperties: false },
  run: async ({ symbol }) => thesisOut(await loadThesis(readSymbol(symbol))),
};

const indexValuation: Tool = {
  name: "index_valuation",
  description:
    "FinTerminal's index valuation (VAL): the S&P 500's and Nasdaq-100's P/E and EPS, worked out from their members: " +
    "on trailing 12-month earnings, and on analysts' estimates for this fiscal year and next. level is the index's latest price, at levelTime. " +
    "EPS is in index points (the level over the P/E). " +
    "coverage is the share of the members' value that has that EPS, from 0 to 1. treasury10y is the 10-year Treasury yield in percent, from FRED, " +
    "with its date. An index that couldn't be worked out has an error instead.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  async run() {
    const { indices, treasury } = await loadValuation();
    const multiple = ({ pe, eps, coverage }: { pe?: number; eps?: number; coverage: number }) => ({ pe: round(pe), eps: round(eps), coverage: round(coverage, 3) });
    return {
      indices: indices.map((index) =>
        "error" in index
          ? index
          : {
              name: index.name,
              symbol: index.symbol,
              level: index.level,
              levelTime: index.time === undefined ? undefined : new Date(index.time * 1000).toISOString(),
              members: index.members,
              priced: index.priced,
              trailing: multiple(index.trailing),
              thisYear: multiple(index.thisYear),
              nextYear: multiple(index.nextYear),
              medianNextYearPe: round(index.medianNextYearPe),
            },
      ),
      treasury10y: treasury ? { percent: treasury.value, date: treasury.date } : null,
      source: "Members from Wikipedia and Nasdaq, prices and earnings from Yahoo Finance, the Treasury yield from FRED.",
    };
  },
};

export const TOOLS: Tool[] = [quote, thesisCheck, indexValuation];
