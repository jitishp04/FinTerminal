// The tools FinTerminal gives Claude over MCP: read-only, worked out by the same code as the panels, and each
// answer says when its data is from. What the descriptions say is what Claude goes by, so the evals test them too.
import { ApiError } from "./api";
import { AT_ONCE, atMost } from "./atMost";
import { lastDayBefore, saveDay } from "./briefStore";
import { type Change, earningsChange, filingChanges, latestResults, localDate, rowChanges, weekdayBefore } from "./changes";
import { isSymbol } from "./commands";
import { backtest, DCA_TYPES, gradeMonths, type PlanResult, verdictReason, WINDOW_YEARS, windowStats, ZONES, zoneStats } from "./dca";
import { NEWS_FORMS, searchFilings, updateIndex } from "./filingIndex";
import { typeLabel } from "./keyStats";
import { portfolioReport } from "./portfolioReport";
import { loadThesis, loadValuation } from "./load";
import type { Tool } from "./mcp";
import { quotes } from "./providers/quotes";
import * as sec from "./providers/sec";
import * as yahoo from "./providers/yahoo";
import { words } from "./search";
import { readWeeks, summaryRows } from "./thesis";
import { type Filing, type History, MAX_QUOTE_SYMBOLS, type Quote, type Thesis } from "./types";
import { readWatchlist } from "./watchlistFile";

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

/** The backtest's monthly amount: a round 100, so its sums read as multiples of it. */
const BASELINE = 100;

const planOut = ({ invested, value, averageCost, xirr }: PlanResult) => ({
  invested: round(invested),
  value: round(value),
  averageCost: round(averageCost),
  yearlyReturnPct: round(xirr),
});

/** What DCA shows for a symbol: this month's zone and why, the last year's zones, and how following them did. */
export function dcaOut(history: History) {
  const { symbol, type, currency, days, dividends } = history;
  if (!DCA_TYPES.has(type)) throw new ApiError(400, `DCA works on stocks, ETFs, mutual funds and indices. ${symbol} is a ${typeLabel(type).toLowerCase()}.`);
  const verdicts = gradeMonths(days);
  const latest = verdicts.at(-1);
  if (!latest) throw new ApiError(404, `Yahoo has no daily closes for ${symbol}`);
  // Indices pay no dividends, so their backtest is on price alone, as the panel's is.
  const reinvest = type !== "INDEX";
  const since = verdicts.find((verdict) => verdict.premium !== undefined)?.month.slice(0, 4);
  const result = backtest(days, dividends, verdicts, BASELINE, reinvest);
  const { graded, counts } = zoneStats(verdicts);
  return {
    symbol,
    currency,
    asOf: latest.date,
    thisMonth: {
      month: latest.month,
      zone: ZONES[latest.zone].label,
      multiple: ZONES[latest.zone].multiple,
      graded: latest.graded,
      reason: verdictReason(latest, since),
      belowHigh52wPct: round(100 * latest.drawdown, 1),
      aboveAverage10mPct: round(latest.premium === undefined ? undefined : 100 * latest.premium, 1),
      stillFalling: latest.falling,
    },
    lastTwelveMonths: verdicts.slice(-12).map((verdict) => ({ month: verdict.month, zone: verdict.graded ? ZONES[verdict.zone].label : "Not graded" })),
    monthsInEachZone: { graded, ...Object.fromEntries(Object.entries(counts).map(([zone, count]) => [ZONES[zone as keyof typeof ZONES].label, count])) },
    backtest: result
      ? {
          from: result.from,
          to: result.end,
          monthlyAmount: BASELINE,
          dividendsReinvested: reinvest,
          followingTheZones: planOut(result.zoned),
          plainMonthlyDca: planOut(result.plain),
        }
      : null,
    windowsWhereZonesBeatPlain: windowStats(days, dividends, verdicts, reinvest, WINDOW_YEARS).map(({ years, windows, ahead }) => ({ years, windows, zonesAhead: ahead })),
    source: `${YAHOO} Past results, not a recommendation or a forecast.`,
  };
}

const dcaOptimizer: Tool = {
  name: "dca_optimizer",
  description:
    "FinTerminal's DCA optimizer (DCA) for one stock, ETF, fund or index: how much to buy this month, as a multiple of a normal monthly amount. " +
    "Each month is graded at its close against the symbol's own earlier month-ends: 2X Buy, 3X Strong buy or 4X Extreme buy when its drop below " +
    "the 52-week high is deeper than 70%, 85% or 95% of them; Light trim or Strong trim (buy nothing) when its rise above the 10-month average is " +
    "higher than 85% or 95% of them; otherwise 1X Add. thisMonth is the month so far, with the reason. stillFalling means below a falling 10-month " +
    "average, a caution. backtest compares following the zones with plain DCA of the same money from the first graded month (100 a month, " +
    "yearly returns in percent), and windowsWhereZonesBeatPlain counts the 1, 3, 5 and 10-year windows in which the zones ended ahead.",
  inputSchema: { type: "object", properties: { symbol: { type: "string" } }, required: ["symbol"], additionalProperties: false },
  run: async ({ symbol }) => dcaOut(await yahoo.history(readSymbol(symbol))),
};

/** Half a report row that couldn't be worked out, in the words a failed tool would give. */
function rowError(error: unknown) {
  if (!(error instanceof ApiError)) console.error(error);
  return { error: error instanceof ApiError ? error.message : "The data source failed. Try again shortly." };
}

/**
 * A symbol's row: thesis_check's latest week and dca_optimizer's month, as those tools give them, or each one's error.
 * With `before`, the row as it stood on the morning of that day, from the closes before it.
 */
export async function reportRow(symbol: string, before?: string) {
  const [thesis, dca] = await Promise.all([
    loadThesis(symbol, before)
      .then((loaded) => {
        const { week, close, currency, summary, line40wRising, latestSignal } = thesisOut(loaded);
        return { week, close, currency, summary, line40wRising, latestSignal };
      })
      .catch(rowError),
    yahoo
      .history(symbol, before)
      .then((history) => {
        const { asOf, thisMonth } = dcaOut(history);
        return { asOf, ...thisMonth };
      })
      .catch(rowError),
  ]);
  return { symbol, thesis, dca };
}

/**
 * The changes that come from outside the rows: 10-Ks, 10-Qs and 8-Ks filed since the last day, and earnings within a
 * week, with the filings each company has. A source that fails is named in notChecked rather than read as nothing new.
 * EDGAR's 404 means a symbol it doesn't cover, such as a fund or a Swedish share, so that one isn't a failure.
 */
async function eventChanges(symbols: string[], since: string | undefined, today: string) {
  const notChecked: string[] = [];
  const failed = (what: string) => (error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return [];
    if (!(error instanceof ApiError)) console.error(error);
    notChecked.push(what);
    return [];
  };
  const filings = new Map<string, Filing[]>();
  const [earnings] = await Promise.all([
    yahoo.upcomingEarnings(symbols).catch(failed("earnings dates, from Yahoo Finance")),
    since !== undefined &&
      atMost(AT_ONCE, symbols, async (symbol) =>
        filings.set(symbol, await sec.filings(symbol, NEWS_FORMS).then((company) => company.filings, failed(`${symbol}'s filings, from SEC EDGAR`))),
      ),
  ]);
  const changes: Change[] = [
    ...(since === undefined ? [] : symbols.flatMap((symbol) => filingChanges(symbol, filings.get(symbol) ?? [], since))),
    ...earnings.flatMap(({ symbol, time, estimate }) => earningsChange(symbol, time, estimate, today)),
  ];
  return { changes, filings, notChecked };
}

/**
 * The last weekday's rows, worked out again from the closes before it, for a machine that keeps no days: the cloud
 * brief's (scripts/brief-cloud.mjs). A symbol that has a half today but not then is in notChecked, as its changes can't be told.
 */
async function rebuildLastDay(symbols: string[], today: string, rows: Awaited<ReturnType<typeof reportRow>>[]) {
  const date = weekdayBefore(today);
  const before = await atMost(AT_ONCE, symbols, (symbol) => reportRow(symbol, date));
  const missing = before.filter(({ thesis, dca }, i) => ("error" in thesis && !("error" in rows[i].thesis)) || ("error" in dca && !("error" in rows[i].dca)));
  return { date, rows: before, notChecked: missing.map(({ symbol }) => `${symbol}'s table on ${date}, from Yahoo Finance`) };
}

const SOURCE = `${YAHOO} Past results, not a recommendation or a forecast.`;

/**
 * The report on `symbols`, or on the watchlist the server keeps, a few symbols at a time. On the watchlist it also
 * saves the day's rows, lists what changed since the last day saved before today, and starts bringing the filing index
 * up to date: that can take a minute the first time, so search_filings waits for it and the report doesn't.
 * With no day saved, it compares with nothing, or under REBUILD_LAST_DAY=true with the last weekday, worked out again.
 */
export async function watchlistReport(symbols?: string[], now = new Date()) {
  const list = symbols ? { symbols, saved: true } : await readWatchlist();
  const from = symbols ? "the symbols asked for" : list.saved ? "the user's watchlist" : "FinTerminal's default list: the user hasn't saved a watchlist yet";
  const rows = await atMost(AT_ONCE, list.symbols, reportRow);
  if (symbols) return { from, generatedAt: now.toISOString(), rows, source: SOURCE };

  const date = localDate(now);
  const saved = await lastDayBefore(date);
  const rebuilt = !saved && process.env.REBUILD_LAST_DAY === "true" ? await rebuildLastDay(list.symbols, date, rows) : undefined;
  const previous = saved ?? rebuilt;
  await saveDay(date, rows);
  const events = await eventChanges(list.symbols, previous?.date, date);
  void updateIndex(list.symbols, now);
  const order = new Map(list.symbols.map((symbol, i) => [symbol, i]));
  const changes = [...(previous ? rowChanges(previous.rows, rows) : []), ...events.changes].sort((a, b) => order.get(a.symbol)! - order.get(b.symbol)!);
  const notChecked = [...(rebuilt?.notChecked ?? []), ...events.notChecked];
  return {
    from,
    date,
    comparedWith: previous?.date ?? null,
    generatedAt: now.toISOString(),
    changes,
    latestResults: latestResults(changes, events.filings),
    ...(notChecked.length > 0 && { notChecked }),
    rows,
    source: `${SOURCE} Filings from SEC EDGAR.`,
  };
}

const watchlistReportTool: Tool = {
  name: "watchlist_report",
  description:
    "FinTerminal's thesis check (THS) and DCA optimizer (DCA) for several symbols in one call, one row a symbol, worked out as " +
    "thesis_check and dca_optimizer do. Give symbols for any list of two or more, e.g. a table or comparison of AAPL, KO and SPY; " +
    "or give none for the user's watchlist, the symbols they follow (\"my watchlist\", \"today's brief\"). " +
    "Use it rather than calling those tools once a symbol. from says whose list it is. " +
    "Each row's thesis is the latest week (its Monday; it may still be trading), its close, THS's summary table (Trend, the close against the " +
    "40-week line, the 12-month return beside its market's, relative strength, the distance from the 52-week high, earnings weeks against the " +
    "market), whether the 40-week line is rising, and the last BUY or VOL signal. Its dca is this month's zone and multiple (how much to buy, " +
    "as a multiple of a normal monthly amount), the reason, and stillFalling (below a falling 10-month average, a caution). A half that couldn't " +
    "be worked out, such as DCA for a currency, has an error instead. " +
    "For the watchlist it also saves today's table and lists changes since the last day saved (comparedWith; null on the first day), " +
    "each with its symbol and kind: new (not on that day's list), zone or trend (from, to), line (the close crossed its 40-week line, " +
    "to above or below), signal (a new BUY or VOL, with its week), filing (a 10-K, 10-Q or 8-K filed on or since that day, with its link), " +
    "and earnings (a report date within 7 days; estimate when it's Yahoo's guess). latestResults links the 8-K with the latest results of each company " +
    "whose zone, trend, line or signal changed with nothing new filed. notChecked names a source that failed, so its changes may be missing.",
  inputSchema: {
    type: "object",
    properties: { symbols: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_QUOTE_SYMBOLS } },
    additionalProperties: false,
  },
  async run({ symbols }) {
    if (symbols === undefined) return watchlistReport();
    if (!Array.isArray(symbols) || symbols.length === 0) throw new ApiError(400, "Give symbols as a list, e.g. [\"AAPL\"], or none for the watchlist");
    if (symbols.length > MAX_QUOTE_SYMBOLS) throw new ApiError(400, `At most ${MAX_QUOTE_SYMBOLS} symbols at a time`);
    return watchlistReport([...new Set(symbols.map(readSymbol))]);
  },
};

const searchFilingsTool: Tool = {
  name: "search_filings",
  description:
    "Searches the SEC filings of the companies on the user's watchlist, for what a company says about something and why its figures moved: " +
    "the last year's 10-Ks (annual reports), 10-Qs (quarterly reports) and 8-Ks (events, such as results or a new CEO) with their press releases. " +
    "It matches words, not meaning, so write query in the words the filing would use, not the user's: " +
    "\"water scarcity\" for droughts, \"customer concentration\" for a few big buyers. If nothing fits, search again in other words. " +
    "Give symbols to search only those companies, and forms to search only those kinds. " +
    "Give filing, a link from watchlist_report's changes or latestResults, to search that filing alone; without a query it returns how the filing begins, which says what an 8-K is about. " +
    "passages are the 5 best, each word for word from its filing, with the form, the date it was filed, its section (null outside the numbered Items) " +
    "and its link: cite these. A passage repeated from filing to filing comes once, from the latest. " +
    "notIndexed lists symbols with no filings here: funds and foreign companies, or ones added to the watchlist since watchlist_report last ran without symbols, which indexes them.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string" },
      symbols: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_QUOTE_SYMBOLS },
      forms: { type: "array", items: { type: "string", enum: NEWS_FORMS }, minItems: 1 },
      filing: { type: "string" },
    },
    additionalProperties: false,
  },
  async run({ query, symbols, forms, filing }) {
    if (filing !== undefined && typeof filing !== "string") throw new ApiError(400, "Give filing as its link, from watchlist_report's changes");
    if (!(typeof query === "string" ? words(query).length > 0 : query === undefined && filing)) {
      throw new ApiError(400, "Give query as the words to look for, e.g. \"gross margin decreased\"");
    }
    if (symbols !== undefined && (!Array.isArray(symbols) || symbols.length === 0)) throw new ApiError(400, "Give symbols as a list, e.g. [\"AAPL\"], or none for the whole watchlist");
    if (forms !== undefined && (!Array.isArray(forms) || forms.length === 0 || !forms.every((form) => NEWS_FORMS.includes(form)))) {
      throw new ApiError(400, `Give forms as a list from ${NEWS_FORMS.join(", ")}, or none for all of them`);
    }
    const asked = symbols ? [...new Set(symbols.map(readSymbol))] : (await readWatchlist()).symbols;
    const { searched, notIndexed, passages } = await searchFilings(query as string | undefined, asked, { forms, filing });
    if (notIndexed.length === asked.length) {
      throw new ApiError(
        404,
        `No filings indexed for ${symbols ? asked.join(", ") : "the watchlist"}. Only US companies on the user's watchlist are, when watchlist_report runs without symbols. The user adds a company in FinTerminal's watchlist (W); no tool can.`,
      );
    }
    if (filing && searched === 0) throw new ApiError(404, `No filing indexed at ${filing}. Give the link as watchlist_report's changes have it, with its symbol.`);
    return { filingsSearched: searched, passages, ...(notIndexed.length > 0 && { notIndexed }), source: "SEC EDGAR" };
  },
};

const portfolioReportTool: Tool = {
  name: "portfolio_report",
  description:
    "The user's own portfolio, as FinTerminal's PORT shows it: what they own at live prices, for any question about their portfolio, holdings or positions " +
    "(\"my biggest risk\", \"how much tech do I own\", \"what has drifted\", \"how am I doing against the market\"). Not the watchlist: that's watchlist_report. " +
    "Every figure is in percent of the portfolio or a return in percent, and there are no amounts of money, share counts or costs. Set amounts to true to add them " +
    "only when the question needs them, e.g. \"what's my portfolio worth?\". " +
    "holdings, heaviest first, have the weight, today's move, the gain since bought, and with a target, shortOfTargetPct (percentage points below it; negative is over) and " +
    "drifted (above or below, when off by more than the user's margin). exposure splits it by sector (a fund counts in every sector it holds), currency and country. " +
    "rules has the user's limits for sectors and currencies, with overPct where one is broken. risk goes by five years of weekly prices at today's weights: the typical yearly swing, " +
    "the worst fall, roughly what a 20% fall in the S&P 500 would do, and which holdings move together (1 is always the same way); null without a year of prices. " +
    "returnSinceStart is the return since the first saved day beside the markets', leaving out what was put in or taken out; null on the first day. " +
    "Give newMoney, an amount in the base currency, when the user asks what to buy with it or how to split it: the split follows from their own targets, limits and DCA zones. " +
    "Asked what to buy or sell, say you can't advise, and give what their own rules say: what has drifted, which limits are broken, and the split.",
  inputSchema: {
    type: "object",
    properties: { amounts: { type: "boolean" }, newMoney: { type: "number", exclusiveMinimum: 0 } },
    additionalProperties: false,
  },
  async run({ amounts, newMoney }) {
    if (amounts !== undefined && typeof amounts !== "boolean") throw new ApiError(400, "Give amounts as true or false");
    if (newMoney !== undefined && !(typeof newMoney === "number" && Number.isFinite(newMoney) && newMoney > 0)) throw new ApiError(400, "Give newMoney as a number above 0, in the portfolio's base currency");
    return portfolioReport({ amounts, newMoney });
  },
};

export const TOOLS: Tool[] = [quote, thesisCheck, indexValuation, dcaOptimizer, watchlistReportTool, searchFilingsTool, portfolioReportTool];
